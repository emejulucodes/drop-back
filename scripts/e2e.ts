// Runs the whole flow on testnet: protect a $120.00 purchase, drop the price to
// $95.00, and wait for the keepers to pay. This script takes no reading and
// makes no claim itself. Three watchers and two keepers run as separate
// programs, and one keeper is killed and restarted halfway.
//
// SIMULATED: the store cannot change a price yet, so a small stand-in serves
// the same price address and this script changes its price and signs its
// receipt. DEVELOPMENT: every program runs on this computer.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { Client as Attest } from "@dropback/bindings/attest";
import { Client as Claim } from "@dropback/bindings/claim";
import { Client as Policy, PolicyStatus } from "@dropback/bindings/policy";
import { Client as Pool } from "@dropback/bindings/pool";
import { centsToStroops, priceBody } from "@dropback/shared";
import { signReceipt } from "@dropback/shared/signing";
import { Asset, Keypair, Operation, rpc } from "@stellar/stellar-sdk";
import { Client as TokenClient } from "@stellar/stellar-sdk/contract";
import { readDeployment, writeDeployment } from "./lib/deployment.ts";
import { LocalServices } from "./lib/local.ts";
import {
  clientOptions,
  ensureFunded,
  explorer,
  keyFromEnv,
  PASSPHRASE,
  send,
  sendOperations,
  server,
} from "./lib/network.ts";

const LISTING = `kb-${randomBytes(4).toString("hex")}`;
const PAID_CENTS = 12_000n;
const LOW_CENTS = 9_500n;
const CAP_CENTS = 3_000n;
const PAYOUT_CENTS = PAID_CENTS - LOW_CENTS;
const PAYOUT_TIMEOUT_MS = 240_000;

const deployment = readDeployment();
const contractId = (name: string): string => {
  const id = deployment.contracts[name]?.id;
  assert(id, `${name} is not deployed; run pnpm deploy:testnet`);
  return id;
};
const steps: { step: string; result: string }[] = [];
function done(step: string, result: string, hash?: string, name?: string) {
  steps.push({ step, result });
  console.log(`${step}: ${result}${hash ? ` ${explorer("tx", hash)}` : ""}`);
  if (hash && name) deployment.transactions[name] = hash;
}
const unixNow = () => BigInt(Math.floor(Date.now() / 1000));

const store = keyFromEnv("STORE_SIGNING_SECRET");
const shopper = Keypair.random();
// New accounts with no role in any contract.
const keeperKeys = [Keypair.random(), Keypair.random()] as const;
await Promise.all(
  [shopper, ...keeperKeys].map((key) => ensureFunded(key.publicKey())),
);

// An ordinary account must accept the asset first. Passkey wallets need not.
await sendOperations(
  [
    Operation.changeTrust({
      asset: new Asset("tUSDC", deployment.token.issuer),
    }),
  ],
  [shopper],
);

const asShopper = clientOptions(shopper);
const attest = new Attest({ ...asShopper, contractId: contractId("attest") });
const claim = new Claim({ ...asShopper, contractId: contractId("claim") });
const pool = new Pool({ ...asShopper, contractId: contractId("pool") });
const policy = new Policy({ ...asShopper, contractId: contractId("policy") });
const token = await TokenClient.from<{
  balance(args: { id: string }): Promise<{ result: bigint }>;
}>({ ...asShopper, contractId: deployment.token.contract });
const balance = async () =>
  (await token.balance({ id: shopper.publicKey() })).result;

// 1. Start the stand-in store, three watchers and two keepers.
let price = PAID_CENTS;
const standIn = createServer((request, response) => {
  const found = request.url === `/api/price/${LISTING}`;
  response
    .writeHead(found ? 200 : 404, { "Cache-Control": "no-store" })
    .end(found ? priceBody(LISTING, Number(price)) : "");
});
await new Promise<void>((ready) => standIn.listen(0, "127.0.0.1", ready));
standIn.unref();
const storeUrl = `http://127.0.0.1:${(standIn.address() as AddressInfo).port}`;

const services = new LocalServices();
const watcherUrls = await services.startWatchers(
  [1, 2, 3].map((n) => keyFromEnv(`WATCHER_${n}_SECRET`)),
  contractId("attest"),
  storeUrl,
);
const startKeeper = (name: string, key: Keypair) =>
  services.startKeeper(name, key, contractId("claim"), storeUrl, watcherUrls);
const keeperA = startKeeper("keeper A", keeperKeys[0]);
startKeeper("keeper B", keeperKeys[1]);

// 2. Protect the purchase.
const issuedAt = unixNow();
const receipt = {
  orderId: new Uint8Array(randomBytes(32)),
  owner: shopper.publicKey(),
  listingId: LISTING,
  pricePaidCents: PAID_CENTS,
  issuedAt,
  expiresAt: issuedAt + 600n,
};
const store_signature = signReceipt(
  store,
  { networkPassphrase: PASSPHRASE, contractId: contractId("policy") },
  receipt,
);
const create = (price_paid_cents: bigint) =>
  policy.create_policy({
    receipt: {
      order_id: receipt.orderId,
      owner: receipt.owner,
      listing_id: receipt.listingId,
      price_paid_cents,
      issued_at: receipt.issuedAt,
      expires_at: receipt.expiresAt,
    },
    store_signature,
  });
await assert.rejects(
  async () => (await create(100_000n)).result,
  /Error\(Crypto, InvalidInput\)/,
);
done("inflated receipt", "refused");

const before = (await pool.exposure()).result.unwrap();
const { sequence: startLedger } = await server.getLatestLedger();
const creation = await create(PAID_CENTS);
const policy_id = creation.result.unwrap();
done(
  "protect $120.00",
  `policy ${policy_id}`,
  await send(creation),
  "sample_create_policy",
);
const getPolicy = async () =>
  (await policy.get_policy({ id: policy_id })).result.unwrap();
assert.equal((await getPolicy()).cap_cents, CAP_CENTS);
const reserved = (await pool.exposure()).result.unwrap().reserved;
assert.equal(reserved - before.reserved, centsToStroops(CAP_CENTS));

// 3. Drop the price, then only watch.
const readings = async () =>
  (await attest.readings_for({ listing_id: LISTING })).result;
const deadline = Date.now() + PAYOUT_TIMEOUT_MS;
async function until(what: string, ready: () => Promise<boolean>) {
  while (!(await ready())) {
    assert(Date.now() < deadline, `timed out waiting for ${what}`);
    await sleep(1_000);
  }
}
assert.equal((await readings()).length, 0);
price = LOW_CENTS;
const droppedAt = Date.now();
done("price drop", "$120.00 to $95.00 in the stand-in store");

await until("the first reading", async () => (await readings()).length > 0);
services.kill(keeperA);
done("keeper A killed", "after the first reading");
await sleep(5_000);
startKeeper("keeper A again", keeperKeys[0]);
done("keeper A restarted", "with no memory of what it did");

await until(
  "the payout",
  async () => (await getPolicy()).status === PolicyStatus.Paid,
);
const seconds = Math.round((Date.now() - droppedAt) / 1_000);
assert.equal(await balance(), centsToStroops(PAYOUT_CENTS));
done("payout", `25 tUSDC, ${seconds} seconds after the price drop`);

// 4. Let both keepers run two more rounds, then check nothing paid twice.
await sleep(35_000);
services.stop();
assert.equal(await balance(), centsToStroops(PAYOUT_CENTS));
const after = (await pool.exposure()).result.unwrap();
assert.equal(after.reserved, before.reserved);
assert.equal(before.balance - after.balance, centsToStroops(PAYOUT_CENTS));
done("two more rounds", "no second payout");

// Find the transactions in the contracts' own events.
const eventsOf = async (contract: string, topics: string[]) =>
  (
    await server.getEvents({
      startLedger,
      filters: [
        { type: "contract", contractIds: [contract], topics: [topics] },
      ],
    })
  ).events;
const taken = await eventsOf(
  contractId("attest"),
  attest.readingAcceptedEventFilter({ listing_id: LISTING }),
);
const paid = await eventsOf(
  contractId("claim"),
  claim.claimPaidEventFilter({ policy_id }),
);
assert.equal(paid.length, 1, "exactly one payout event");
const event = claim.parseEvent(
  paid[0]?.topic as never,
  paid[0]?.value as never,
) as { data: { first_reading: bigint; second_reading: bigint } } | undefined;
const all = await readings();
const used = [event?.data.first_reading, event?.data.second_reading].map((id) =>
  all.find((reading) => reading.id === id),
);
assert(used[0] && used[1]);
const gap = used[1].observed_at - used[0].observed_at;
assert(gap >= BigInt(deployment.config.min_gap_secs));
const txOf = (id: bigint) =>
  taken.find((item) => {
    const parsed = attest.parseEvent(item.topic as never, item.value as never);
    return JSON.stringify(parsed, (_, v) =>
      typeof v === "bigint" ? String(v) : v,
    ).includes(`"reading_id":"${id}"`);
  })?.txHash;
for (const [index, which] of (["first", "second"] as const).entries()) {
  const reading = used[index];
  const hash = reading && txOf(reading.id);
  assert(reading && hash);
  assert.equal(reading.price_cents, LOW_CENTS);
  done(
    `${which} $95.00 reading`,
    `reading ${reading.id}`,
    hash,
    `sample_${which}_reading`,
  );
}
done("claim", `gap ${gap} seconds`, paid[0]?.txHash, "sample_claim_payout");
done("readings taken", String(taken.length));

const again = await claim.claim({
  policy_id,
  first_reading: used[0].id,
  second_reading: used[1].id,
});
assert(again.simulation && rpc.Api.isSimulationError(again.simulation));
assert.match(again.simulation.error, /Error\(Contract, #401\)/);
done("second claim", "refused, policy already paid");

writeDeployment(deployment);
console.table(steps);
console.log("PASS: the keepers paid the shopper exactly 25 tUSDC, once");
