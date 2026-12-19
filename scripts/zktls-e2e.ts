// Runs the zkTLS flow on testnet with fresh Reclaim proofs and the real
// 15-minute limit: protect a $6.00 purchase, lower the price, and wait for two
// keepers and the prover to pay.
//
// USES QUOTA: two Reclaim proofs. The prover stops at three a day, also across
// repeated runs on this computer.
//
// The price is read from the live store, because the contract accepts no other
// website. The contracts are a separate, temporary deployment. SIMULATED:
// checkout takes no payment, and this script presses "Drop price".
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { writeFileSync } from "node:fs";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Client as Attest, Method } from "@dropback/bindings/attest";
import { Client as Claim } from "@dropback/bindings/claim";
import { Client as Policy, PolicyStatus } from "@dropback/bindings/policy";
import { centsToStroops } from "@dropback/shared";
import { signReceipt } from "@dropback/shared/signing";
import { Asset, Keypair, Operation } from "@stellar/stellar-sdk";
import { Client as TokenClient } from "@stellar/stellar-sdk/contract";
import { deploy } from "./lib/deploy.ts";
import { LocalServices } from "./lib/local.ts";
import {
  clientOptions,
  ensureFunded,
  explorer,
  PASSPHRASE,
  send,
  sendOperations,
  server,
} from "./lib/network.ts";
import { StoreVisitor } from "./lib/visitor.ts";

const STORE_URL = "https://drop-back.app";
const PRODUCT = "notebook"; // $6.00
const PAID_CENTS = 600;
const CAP_CENTS = 150;
const PROOFS_PER_DAY = 3;
/** Reclaim's clock is about 105 seconds behind, so the first proof must wait. */
const PAYOUT_TIMEOUT_MS = 360_000;
const file = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const token = process.env.RECLAIM_ORG_TOKEN;
assert(token, "RECLAIM_ORG_TOKEN is not set");
const services = new LocalServices();
const proverUrl = await services.startProver(
  token,
  PROOFS_PER_DAY,
  file("../.proof-usage.json"),
);
const proofsLeft = async (): Promise<number> =>
  (await (await fetch(`${proverUrl}/health`)).json()).proofs_left_today;
const leftBefore = await proofsLeft();
assert(leftBefore >= 2, `only ${leftBefore} proofs left today`);

// 1. Temporary accounts and contracts that accept only zkTLS readings.
const [admin, issuer, storeKey, shopper, keeperA, keeperB] = Array.from(
  { length: 6 },
  () => Keypair.random(),
) as [Keypair, Keypair, Keypair, Keypair, Keypair, Keypair];
const [deployment] = await Promise.all([
  deploy(
    { admin, issuer, store: storeKey },
    "TEST deployment that accepts only zkTLS readings. The live site does not use it.",
    "ZkTls",
  ),
  ...[shopper, keeperA, keeperB].map((key) => ensureFunded(key.publicKey())),
]);
const { transactions } = deployment;
function record(step: string, hash: string) {
  transactions[step] = hash;
  console.log(`${step}: ${explorer("tx", hash)}`);
}
await sendOperations(
  [Operation.changeTrust({ asset: new Asset("tUSDC", issuer.publicKey()) })],
  [shopper],
);
const id = (name: string) => {
  const contract = deployment.contracts[name];
  assert(contract);
  return contract.id;
};
const asShopper = clientOptions(shopper);
const attest = new Attest({ ...asShopper, contractId: id("attest") });
const claim = new Claim({ ...asShopper, contractId: id("claim") });
const policy = new Policy({ ...asShopper, contractId: id("policy") });
assert.deepEqual((await attest.config()).result.methods, [Method.ZkTls]);

// 2. Our own copy of a product in the live store. Only a receipt shows its
// listing ID. That receipt is for the live contracts and is never used.
const visitor = new StoreVisitor(STORE_URL);
const order = await visitor.buy(PRODUCT);
const { listing_id } = (await visitor.receipt(order, shopper.publicKey()))
  .receipt;
console.log(`listing ${listing_id} in the live store`);

// The same purchase with a receipt for the temporary contracts.
const now = BigInt(Math.floor(Date.now() / 1_000));
const order_id = randomBytes(32);
const store_signature = signReceipt(
  storeKey,
  { networkPassphrase: PASSPHRASE, contractId: id("policy") },
  {
    orderId: order_id,
    owner: shopper.publicKey(),
    listingId: listing_id,
    pricePaidCents: BigInt(PAID_CENTS),
    issuedAt: now,
    expiresAt: now + 600n,
  },
);
const creation = await policy.create_policy({
  receipt: {
    order_id,
    owner: shopper.publicKey(),
    listing_id,
    price_paid_cents: BigInt(PAID_CENTS),
    issued_at: now,
    expires_at: now + 600n,
  },
  store_signature: Buffer.from(store_signature),
});
const policy_id = creation.result.unwrap();
record("protect", await send(creation));

// 3. Two keepers share the prover. From here on this script only watches.
const { sequence: startLedger } = await server.getLatestLedger();
for (const [name, key] of [
  ["keeper A", keeperA],
  ["keeper B", keeperB],
] as const) {
  services.startKeeper(name, key, id("claim"), STORE_URL, { proverUrl });
}
await visitor.dropPrice(PRODUCT);
const droppedAt = Date.now();
console.log("price lowered in the live store");
const status = async () =>
  (await policy.get_policy({ id: policy_id })).result.unwrap().status;
while ((await status()) !== PolicyStatus.Paid) {
  assert(Date.now() - droppedAt < PAYOUT_TIMEOUT_MS, "no payout in time");
  await sleep(1_000);
}
const seconds = Math.round((Date.now() - droppedAt) / 1_000);
await sleep(20_000); // one more round: nothing may happen twice
const used = leftBefore - (await proofsLeft());
services.stop();

// 4. Check the ledger, not our programs.
const readings = (await attest.readings_for({ listing_id })).result;
assert.equal(readings.length, 2);
const [second, first] = readings;
assert(first && second);
for (const reading of readings) assert.equal(reading.method, Method.ZkTls);
const gap = Number(second.observed_at - first.observed_at);
assert(gap >= deployment.config.min_gap_secs, `gap ${gap}`);
const highest = Math.max(Number(first.price_cents), Number(second.price_cents));
const payout = Math.min(PAID_CENTS - highest, CAP_CENTS);
assert(payout > 0);
const { balance } = await TokenClient.from<{
  balance(args: { id: string }): Promise<{ result: bigint }>;
}>({ ...asShopper, contractId: deployment.token.contract }).then(
  async (client) => ({
    balance: (await client.balance({ id: shopper.publicKey() })).result,
  }),
);
assert.equal(balance, centsToStroops(BigInt(payout)));
assert.equal(used, 2, "proofs used");

const eventsOf = async (contract: string) =>
  (
    await server.getEvents({
      startLedger,
      filters: [{ type: "contract", contractIds: [contract] }],
    })
  ).events;
const [taken, paid] = await Promise.all([
  eventsOf(attest.options.contractId),
  eventsOf(claim.options.contractId),
]);
assert.equal(taken.length, 2);
assert.equal(paid.length, 1);
record("first_reading", taken[0]?.txHash ?? "");
record("second_reading", taken[1]?.txHash ?? "");
record("claim_payout", paid[0]?.txHash ?? "");
writeFileSync(
  file("../deploy/zktls-e2e.json"),
  `${JSON.stringify({ ...deployment, watcher_public_keys: [], pinned: "deploy/zktls.json" }, null, 2)}\n`,
);
console.log(
  `PASS: ${payout} cents paid ${seconds} seconds after the price drop, gap ${gap} seconds, ${used} proofs used`,
);
