// Deploys attest, pool and policy to testnet, wires them and funds the pool.
//
// SIMULATED: the token is tUSDC, our own test asset, not Circle's USDC.
// PLACEHOLDER: `claim` is an empty contract until day 4. `wire` can be called
// only once, so the finished `claim` needs a new deployment of the whole set.
import { createHash, randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import { Client as Attest, Method } from "@dropback/bindings/attest";
import { Client as Policy } from "@dropback/bindings/policy";
import { Client as Pool } from "@dropback/bindings/pool";
import { Address, Asset, type Keypair, Operation } from "@stellar/stellar-sdk";
import { DEMO_CONFIG, writeDeployment } from "./lib/deployment.ts";
import {
  clientOptions,
  ensureFunded,
  explorer,
  isUploaded,
  keyFromEnv,
  PASSPHRASE,
  send,
  sendOperations,
} from "./lib/network.ts";

const POOL_FUNDING_TUSDC = "1000";
const STROOPS_PER_TOKEN = 10_000_000n;

const transactions: Record<string, string> = {};
function record(step: string, hash: string) {
  transactions[step] = hash;
  console.log(`${step}: ${explorer("tx", hash)}`);
}

async function upload(name: string, payer: Keypair): Promise<string> {
  const wasm = readFileSync(
    new URL(`../deploy/wasm/dropback_${name}.wasm`, import.meta.url),
  );
  const wasmHash = createHash("sha256").update(wasm).digest("hex");
  if (await isUploaded(wasmHash)) {
    console.log(`upload_${name}: already on the network`);
    return wasmHash;
  }
  const { hash } = await sendOperations(
    [Operation.uploadContractWasm({ wasm })],
    [payer],
    { soroban: true },
  );
  record(`upload_${name}`, hash);
  return wasmHash;
}

const admin = keyFromEnv("ADMIN_SECRET");
const issuer = keyFromEnv("TOKEN_ISSUER_SECRET");
const store = keyFromEnv("STORE_SIGNING_SECRET");
const watchers = [1, 2, 3].map((n) => keyFromEnv(`WATCHER_${n}_SECRET`));
const options = clientOptions(admin);

await ensureFunded(admin.publicKey());
await ensureFunded(issuer.publicKey());

const asset = new Asset("tUSDC", issuer.publicKey());
const token = asset.contractId(PASSPHRASE);
const { hash: mintHash } = await sendOperations(
  [
    Operation.changeTrust({ asset, source: admin.publicKey() }),
    Operation.payment({
      asset,
      amount: POOL_FUNDING_TUSDC,
      destination: admin.publicKey(),
      source: issuer.publicKey(),
    }),
  ],
  [admin, issuer],
);
record("mint_tusdc", mintHash);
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

const attestWasm = await upload("attest", admin);
const poolWasm = await upload("pool", admin);
const policyWasm = await upload("policy", admin);
const claimWasm = await upload("claim", admin);

const attestDeploy = await Attest.deploy<Attest>(
  {
    watchers: watchers.map((key) => key.rawPublicKey()),
    methods: [Method.Watchers],
    max_reading_age_secs: BigInt(DEMO_CONFIG.max_reading_age_secs),
    max_future_skew_secs: BigInt(DEMO_CONFIG.max_future_skew_secs),
  },
  { ...options, wasmHash: attestWasm, format: "hex" },
);
const attest = attestDeploy.result;
record("deploy_attest", await send(attestDeploy));

const poolDeploy = await Pool.deploy<Pool>(
  {
    admin: admin.publicKey(),
    token,
    max_exposure_bps: DEMO_CONFIG.max_exposure_bps,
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
    window_secs: BigInt(DEMO_CONFIG.window_secs),
    claim_grace_secs: BigInt(DEMO_CONFIG.claim_grace_secs),
    cap_bps: DEMO_CONFIG.cap_bps,
  },
  { ...options, wasmHash: policyWasm, format: "hex" },
);
const policy = policyDeploy.result;
record("deploy_policy", await send(policyDeploy));

// The empty contract has no interface, so the typed client cannot deploy it.
const claimDeploy = await sendOperations(
  [
    Operation.createCustomContract({
      address: new Address(admin.publicKey()),
      wasmHash: Uint8Array.from(Buffer.from(claimWasm, "hex")),
      salt: new Uint8Array(randomBytes(32)),
    }),
  ],
  [admin],
  { soroban: true },
);
if (!claimDeploy.result.returnValue) throw new Error("no contract address");
const claim = Address.fromScVal(claimDeploy.result.returnValue).toString();
record("deploy_claim_placeholder", claimDeploy.hash);

const policyId = policy.options.contractId;
record("wire_pool", await send(await pool.wire({ policy: policyId, claim })));
record("wire_policy", await send(await policy.wire({ claim })));
record(
  "fund_pool",
  await send(
    await pool.contribute({
      from: admin.publicKey(),
      amount: BigInt(POOL_FUNDING_TUSDC) * STROOPS_PER_TOKEN,
    }),
  ),
);

writeDeployment({
  network: "testnet",
  note: "Partial deployment: claim is an empty placeholder. All three watcher keys are held by one developer. The token is tUSDC, a test asset, not Circle USDC.",
  deployed_at: new Date().toISOString(),
  token: { label: "tUSDC", issuer: issuer.publicKey(), contract: token },
  store_public_key: store.publicKey(),
  watcher_public_keys: watchers.map((key) => key.publicKey()),
  enabled_methods: ["Watchers"],
  contracts: {
    attest: { id: attest.options.contractId, wasm_hash: attestWasm },
    pool: { id: pool.options.contractId, wasm_hash: poolWasm },
    policy: { id: policyId, wasm_hash: policyWasm },
    claim_placeholder: { id: claim, wasm_hash: claimWasm },
  },
  config: DEMO_CONFIG,
  transactions,
});
console.log("wrote deploy/testnet.json");
