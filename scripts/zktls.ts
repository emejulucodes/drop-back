// Shows on testnet that `attest` accepts our real Reclaim proofs and refuses a
// changed price, a reused proof and a genuine proof about another website.
//
// TRIAL: it deploys its own `attest` contract that accepts readings up to 30
// days old, because the saved proofs are older than the real limit of 15
// minutes. Nothing else uses that contract. No Reclaim quota is spent.
import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import { Client as Attest, Method } from "@dropback/bindings/attest";
import {
  type ReclaimProof,
  readReclaimProof,
  zktlsSubmission,
} from "@dropback/shared/zktls";
import {
  Address,
  Keypair,
  rpc,
  scValToNative,
  xdr,
} from "@stellar/stellar-sdk";
import { uploadContract } from "./lib/deploy.ts";
import { DEMO_CONFIG } from "./lib/deployment.ts";
import {
  clientOptions,
  ensureFunded,
  explorer,
  send,
  sendExpectingFailure,
} from "./lib/network.ts";
import { zktlsSettings } from "./lib/zktls.ts";

const THIRTY_DAYS = 2_592_000n;
const read = (path: string) =>
  JSON.parse(readFileSync(new URL(`../${path}`, import.meta.url), "utf8"));

// A new account with no role anywhere: the proof is all that matters.
const payer = Keypair.random();
await ensureFunded(payer.publicKey());
const transactions: Record<string, string> = {};
function record(step: string, hash: string) {
  transactions[step] = hash;
  console.log(`${step}: ${explorer("tx", hash)}`);
}

const wasm = await uploadContract("attest", payer);
if (wasm.tx) record("upload_attest", wasm.tx);
const deployment = await Attest.deploy<Attest>(
  {
    watchers: [],
    methods: [Method.ZkTls],
    max_reading_age_secs: THIRTY_DAYS,
    max_future_skew_secs: BigInt(DEMO_CONFIG.max_future_skew_secs),
    zktls: zktlsSettings(),
  },
  { ...clientOptions(payer), wasmHash: wasm.hash, format: "hex" },
);
const attest = deployment.result;
record("deploy_attest", await send(deployment));

const proofs: ReclaimProof[] = [1, 2, 3].map((n) =>
  read(`fixtures/reclaim/price-${n}.json`),
);
const [first, second] = proofs.map((proof) =>
  zktlsSubmission(readReclaimProof(proof, "kb-7f3a")),
);
assert(first && second);
const call = await attest.submit_zktls_reading(first);
/** The digests that the contract rebuilt and showed to Reclaim's verifier. */
const digestsIn = (events: xdr.DiagnosticEvent[]): Buffer[] =>
  events.flatMap(({ event }) => {
    const { topics, data } = event.body.value;
    const [name, , called] = topics.map(scValToNative);
    return name === "fn_call" && called === "verify_proof"
      ? [Buffer.from(scValToNative(data)[0])]
      : [];
  });
/** Where the contract looks up whether it has used a digest. */
const usedDigestKey = (digest: Buffer) =>
  xdr.LedgerKey.contractData(
    new xdr.LedgerKeyContractData({
      contract: new Address(attest.options.contractId).toScAddress(),
      key: xdr.ScVal.scvVec([
        xdr.ScVal.scvSymbol("UsedDigest"),
        xdr.ScVal.scvBytes(digest),
      ]),
      durability: xdr.ContractDataDurability.persistent,
    }),
  );
const refuse = async (
  step: string,
  genuine: typeof call,
  forged: typeof first,
  code: number,
) => {
  const refused = await attest.submit_zktls_reading(forged);
  assert(refused.result.isErr(), `${step} was not refused`);
  const { simulation } = refused;
  assert(simulation && rpc.Api.isSimulationError(simulation));
  assert.ok(simulation.error.includes(`Error(Contract, #${code})`));
  record(
    `${step}_FAILED_${code}`,
    await sendExpectingFailure(
      payer,
      genuine,
      attest.spec.funcArgsToScVals("submit_zktls_reading", forged),
      `contract ${code}`,
      digestsIn(simulation.events).map(usedDigestKey),
    ),
  );
};

const id = call.result.unwrap();
record("real_proof", await send(call));
const reading = (await attest.get_reading({ id })).result.unwrap();
assert.equal(reading.price_cents, first.price_cents);
assert.equal(reading.observed_at, first.observed_at);
assert.equal(reading.method, Method.ZkTls);

const next = await attest.submit_zktls_reading(second);
await refuse("reused_proof", call, first, 306);
await refuse("changed_price", next, { ...second, price_cents: 9_500n }, 313);

const other = read("fixtures/reclaim/other-website.json");
const signature = Buffer.from(other.signature.slice(2), "hex");
const foreign = {
  ...second,
  proof: {
    ...second.proof,
    owner: Buffer.from(other.owner.slice(2), "hex"),
    signature: signature.subarray(0, 64),
    recovery_id: (signature[64] as number) - 27,
  },
};
await refuse("other_website", next, foreign, 313);

assert.equal(
  (await attest.readings_for({ listing_id: first.listing_id })).result.length,
  1,
);
writeFileSync(
  new URL("../deploy/zktls-trial.json", import.meta.url),
  `${JSON.stringify(
    {
      note: "TRIAL contract for saved proofs: it accepts readings up to 30 days old. The store and its pool do not use it.",
      deployed_at: new Date().toISOString(),
      contract: attest.options.contractId,
      wasm_hash: wasm.hash,
      transactions,
    },
    null,
    2,
  )}\n`,
);
console.log("one real proof accepted, three attacks refused");
