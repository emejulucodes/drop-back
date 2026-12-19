// Runs the whole flow on testnet: protect a $120.00 purchase, drop the price to
// $95.00, and wait for the keepers to pay. This script takes no reading and
// makes no claim itself. Three watchers and two keepers run as separate
// programs, and one keeper is killed and restarted halfway.
//
// SIMULATED: checkout takes no payment, and this script presses the demo
// store's "Drop price" button. DEVELOPMENT: every program runs on this computer.
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { Client as Attest } from "@dropback/bindings/attest";
import { Client as Claim } from "@dropback/bindings/claim";
import { Client as Policy, PolicyStatus } from "@dropback/bindings/policy";
import { Client as Pool } from "@dropback/bindings/pool";
import { centsToStroops } from "@dropback/shared";
import { Asset, Keypair, Operation, rpc } from "@stellar/stellar-sdk";
import { Client as TokenClient } from "@stellar/stellar-sdk/contract";
import { readDeployment, writeDeployment } from "./lib/deployment.ts";
import { LocalServices } from "./lib/local.ts";
import {
  clientOptions,
  ensureFunded,
  explorer,
  keyFromEnv,
  send,
  sendOperations,
  server,
} from "./lib/network.ts";
import { StoreVisitor } from "./lib/visitor.ts";

const PRODUCT = "keyboard"; // $120.00, drops to $95.00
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

// 1. Start the store, three watchers and two keepers.
const services = new LocalServices();
const storeUrl = await services.startStore(
  keyFromEnv("STORE_SIGNING_SECRET"),
  contractId("policy"),
);
const watcherUrls = await services.startWatchers(
  [1, 2, 3].map((n) => keyFromEnv(`WATCHER_${n}_SECRET`)),
  contractId("attest"),
  storeUrl,
);
const startKeeper = (name: string, key: Keypair) =>
  services.startKeeper(name, key, contractId("claim"), storeUrl, watcherUrls);
const keeperA = startKeeper("keeper A", keeperKeys[0]);
startKeeper("keeper B", keeperKeys[1]);

// 2. Buy as a browser would, then protect the purchase.
const visitor = new StoreVisitor(storeUrl);
const order = await visitor.buy(PRODUCT);
done("buy", `${PRODUCT} for $120.00, simulated checkout`);

const signed = await visitor.receipt(order, shopper.publicKey());
const { listing_id: LISTING, price_paid_cents: paidCents } = signed.receipt;
assert.equal(paidCents, PAID_CENTS);
const create = (price_paid_cents: bigint) =>
  policy.create_policy({
    ...signed,
    receipt: { ...signed.receipt, price_paid_cents },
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
await visitor.dropPrice(PRODUCT);
const droppedAt = Date.now();
done("price drop", "$120.00 to $95.00");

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
const dashboard = await visitor.page("/protections");
const stranger = await new StoreVisitor(storeUrl).page("/protections");
const poolPage = await visitor.page("/pool");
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

// The dashboard must show this run, and only to this visitor.
const { sample_create_policy, sample_first_reading, sample_second_reading } =
  deployment.transactions;
for (const hash of [
  sample_create_policy,
  sample_first_reading,
  sample_second_reading,
  paid[0]?.txHash,
]) {
  assert(hash && dashboard.includes(hash), `the dashboard lacks ${hash}`);
  assert(!stranger.includes(hash), "another visitor sees this protection");
}
assert.match(dashboard, /25\.00 tUSDC paid/);
const figure = (name: string) =>
  new RegExp(`<h2>${name}</h2><p class="price">([\\d,.]+) tUSDC`)
    .exec(poolPage)?.[1]
    ?.replaceAll(",", "");
assert.equal(Number(figure("Balance")) * 1e7, Number(after.balance));
assert.equal(Number(figure("Reserved")) * 1e7, Number(after.reserved));
done("dashboard", "shows the run to this visitor only");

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
