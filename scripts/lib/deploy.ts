// Deploys the four contracts to testnet, wires them and funds the pool.
//
// The token is tUSDC, our own test asset, unless `circle` is set: then it is
// Circle's testnet USDC, which only Circle's faucet gives out. Such a pool starts
// empty: see `pnpm fund:24h`.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client as Attest, Method } from "@dropback/bindings/attest";
import { Client as Claim } from "@dropback/bindings/claim";
import { Client as Policy } from "@dropback/bindings/policy";
import { Client as Pool } from "@dropback/bindings/pool";
import { Asset, type Keypair, Operation, StrKey } from "@stellar/stellar-sdk";
import { type Config, DEMO_CONFIG, type Deployment } from "./deployment.ts";
import {
  clientOptions,
  ensureFunded,
  explorer,
  isUploaded,
  PASSPHRASE,
  send,
  sendOperations,
} from "./network.ts";
import { zktlsSettings } from "./zktls.ts";

/** AGENTS.md section 3. */
export const CIRCLE_USDC = new Asset(
  "USDC",
  "GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5",
);
const POOL_FUNDING_TUSDC = "1000";
const STROOPS_PER_TOKEN = 10_000_000n;

interface DeploymentKeys {
  admin: Keypair;
  issuer: Keypair;
  store: Keypair;
  /**
   * The watchers' public keys (G...). Not needed for `ZkTls`. Only the public
   * half: whoever runs a watcher keeps its secret, and we never see it.
   */
  watchers?: string[];
}

/**
 * WATCHER_PUBLIC_KEYS: the three watchers' public keys, separated by commas.
 * Their secrets stay with the people who run them.
 */
export function watcherKeysFromEnv(): string[] {
  const keys = (process.env.WATCHER_PUBLIC_KEYS ?? "")
    .split(",")
    .map((key) => key.trim())
    .filter(Boolean);
  if (keys.length !== 3) {
    throw new Error("WATCHER_PUBLIC_KEYS must list three public keys (G...)");
  }
  return keys;
}

/** Puts a contract's code on the network. `tx` is unset if it was there. */
export async function uploadContract(
  name: string,
  payer: Keypair,
): Promise<{ hash: string; tx?: string }> {
  const wasm = readFileSync(
    new URL(`../../deploy/wasm/dropback_${name}.wasm`, import.meta.url),
  );
  const hash = createHash("sha256").update(wasm).digest("hex");
  if (await isUploaded(hash)) return { hash };
  const sent = await sendOperations(
    [Operation.uploadContractWasm({ wasm })],
    [payer],
    { soroban: true },
  );
  return { hash, tx: sent.hash };
}

export async function deploy(
  { admin, issuer, store, watchers = [] }: DeploymentKeys,
  note: string,
  {
    circle = false,
    config = DEMO_CONFIG,
    method = "Watchers",
  }: {
    circle?: boolean;
    config?: Config;
    /** A deployment enables one method, as AGENTS.md section 5.5 says. */
    method?: "Watchers" | "ZkTls";
  } = {},
): Promise<Deployment> {
  const transactions: Record<string, string> = {};
  function record(step: string, hash: string) {
    transactions[step] = hash;
    console.log(`${step}: ${explorer("tx", hash)}`);
  }

  async function upload(name: string): Promise<string> {
    const { hash, tx } = await uploadContract(name, admin);
    if (tx) record(`upload_${name}`, tx);
    else console.log(`upload_${name}: already on the network`);
    return hash;
  }

  for (const key of watchers) {
    if (!StrKey.isValidEd25519PublicKey(key)) {
      throw new Error(`${key} is not a watcher's public key`);
    }
  }
  if (new Set(watchers).size !== watchers.length) {
    throw new Error("a watcher's key is listed twice");
  }
  const options = clientOptions(admin);

  await Promise.all(
    [admin, issuer].map((key) => ensureFunded(key.publicKey())),
  );

  const asset = circle ? CIRCLE_USDC : new Asset("tUSDC", issuer.publicKey());
  const token = asset.contractId(PASSPHRASE);
  const trust = Operation.changeTrust({ asset, source: admin.publicKey() });
  if (circle) {
    record("trust_usdc", (await sendOperations([trust], [admin])).hash);
  } else {
    const { hash } = await sendOperations(
      [
        trust,
        Operation.payment({
          asset,
          amount: POOL_FUNDING_TUSDC,
          destination: admin.publicKey(),
          source: issuer.publicKey(),
        }),
      ],
      [admin, issuer],
    );
    record("mint_tusdc", hash);
    await deployToken();
  }

  async function deployToken() {
    try {
      const { hash } = await sendOperations(
        [Operation.createStellarAssetContract({ asset })],
        [admin],
        { soroban: true },
      );
      record("deploy_token_contract", hash);
    } catch (error) {
      // The asset has exactly one contract, so a second deployment reuses it.
      if (!String(error).includes("ExistingValue")) throw error;
      console.log(`token contract already deployed: ${token}`);
    }
  }

  const attestWasm = await upload("attest");
  const poolWasm = await upload("pool");
  const policyWasm = await upload("policy");
  const claimWasm = await upload("claim");

  // Two accounts can send at the same time; one account cannot.
  const [attest, { pool, policy }] = await Promise.all([
    (async () => {
      const attestDeploy = await Attest.deploy<Attest>(
        {
          watchers: watchers.map((key) => StrKey.decodeEd25519PublicKey(key)),
          methods: [Method[method]],
          max_reading_age_secs: BigInt(config.max_reading_age_secs),
          max_future_skew_secs: BigInt(config.max_future_skew_secs),
          zktls: method === "ZkTls" ? zktlsSettings() : null,
        },
        { ...clientOptions(issuer), wasmHash: attestWasm, format: "hex" },
      );
      record("deploy_attest", await send(attestDeploy));
      return attestDeploy.result;
    })(),
    (async () => {
      const poolDeploy = await Pool.deploy<Pool>(
        {
          admin: admin.publicKey(),
          token,
          max_exposure_bps: config.max_exposure_bps,
        },
        { ...options, wasmHash: poolWasm, format: "hex" },
      );
      const pool = poolDeploy.result;
      record("deploy_pool", await send(poolDeploy));

      const policyDeploy = await Policy.deploy<Policy>(
        {
          admin: admin.publicKey(),
          pool: pool.options.contractId,
          store_key: store.rawPublicKey(),
          window_secs: BigInt(config.window_secs),
          claim_grace_secs: BigInt(config.claim_grace_secs),
          cap_bps: config.cap_bps,
        },
        { ...options, wasmHash: policyWasm, format: "hex" },
      );
      const policy = policyDeploy.result;
      record("deploy_policy", await send(policyDeploy));
      return { pool, policy };
    })(),
  ]);
  const attestId = attest.options.contractId;
  const poolId = pool.options.contractId;
  const policyId = policy.options.contractId;
  const claimDeploy = await Claim.deploy<Claim>(
    {
      policy: policyId,
      attest: attestId,
      pool: poolId,
      min_gap_secs: BigInt(config.min_gap_secs),
    },
    { ...options, wasmHash: claimWasm, format: "hex" },
  );
  const claim = claimDeploy.result.options.contractId;
  record("deploy_claim", await send(claimDeploy));

  record("wire_pool", await send(await pool.wire({ policy: policyId, claim })));
  record("wire_policy", await send(await policy.wire({ claim })));
  if (!circle) {
    const amount = BigInt(POOL_FUNDING_TUSDC) * STROOPS_PER_TOKEN;
    const funding = await pool.contribute({ from: admin.publicKey(), amount });
    record("fund_pool", await send(funding));
  }

  return {
    network: "testnet",
    note,
    deployed_at: new Date().toISOString(),
    token: {
      label: asset.getCode(),
      issuer: asset.getIssuer() ?? "",
      contract: token,
    },
    store_public_key: store.publicKey(),
    watcher_public_keys: watchers,
    enabled_methods: [method],
    contracts: {
      attest: { id: attestId, wasm_hash: attestWasm },
      pool: { id: poolId, wasm_hash: poolWasm },
      policy: { id: policyId, wasm_hash: policyWasm },
      claim: { id: claim, wasm_hash: claimWasm },
    },
    config,
    transactions,
  };
}
