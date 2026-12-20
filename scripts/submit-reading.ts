// Starts the demo store and three watchers, has them read and sign the store's
// price, then sends one forged and one genuine reading to testnet.
//
// DEVELOPMENT: all three watchers run on this computer. On the live site, three
// people run them on separate hosts.
import assert from "node:assert/strict";
import { Client as Attest } from "@dropback/bindings/attest";
import { rpc } from "@stellar/stellar-sdk";
import { readDeployment, writeDeployment } from "./lib/deployment.ts";
import {
  LocalServices,
  observe,
  type SignedPrice,
  storeKeysFromEnv,
} from "./lib/local.ts";
import {
  clientOptions,
  explorer,
  keyFromEnv,
  send,
  sendExpectingFailure,
} from "./lib/network.ts";

const LISTING = "kb-7f3a";
const FORGED_CENTS = 100n;

const deployment = readDeployment();
const contractId = deployment.contracts.attest?.id;
assert(contractId, "run pnpm deploy:testnet first");
const policyId = deployment.contracts.policy?.id;
assert(policyId);
const payer = keyFromEnv("ADMIN_SECRET");
const attest = new Attest({ ...clientOptions(payer), contractId });

const services = new LocalServices();
const watcherUrls = await services.startWatchers(
  [1, 2, 3].map((n) => keyFromEnv(`WATCHER_${n}_SECRET`)),
  contractId,
  await services.startStore(storeKeysFromEnv(), policyId),
);
const observedAt = Math.floor(Date.now() / 1000);
const [first, second, third] = (await Promise.all(
  watcherUrls.map((url) => observe(url, LISTING, observedAt)),
)) as [SignedPrice, SignedPrice, SignedPrice];
services.stop();
assert.equal(second.price_cents, first.price_cents);
assert.equal(third.price_cents, first.price_cents);

const genuineCents = BigInt(first.price_cents);
const dollars = (cents: bigint) => `$${(Number(cents) / 100).toFixed(2)}`;
console.log(`three watchers each read ${dollars(genuineCents)} from the store`);

const bytes = (hex: string) => Buffer.from(hex, "hex");
const submission = (price_cents: bigint, signed: SignedPrice[]) => ({
  listing_id: LISTING,
  price_cents,
  observed_at: BigInt(observedAt),
  signatures: signed.map(({ public_key, signature }) => ({
    public_key: bytes(public_key),
    signature: bytes(signature),
  })),
});

const before = (await attest.readings_for({ listing_id: LISTING })).result
  .length;

// The watchers' real signatures, with the price changed afterwards.
await assert.rejects(
  async () =>
    (
      await attest.submit_watcher_reading(
        submission(FORGED_CENTS, [first, second]),
      )
    ).result,
  /Error\(Crypto, InvalidInput\)/,
);
const forgedHash = await sendExpectingFailure(
  payer,
  await attest.submit_watcher_reading(
    submission(genuineCents, [first, second]),
  ),
  attest.spec.funcArgsToScVals(
    "submit_watcher_reading",
    submission(FORGED_CENTS, [first, second]),
  ),
  "sceCrypto scecInvalidInput",
);
console.log(
  `forged ${dollars(FORGED_CENTS)} reading: FAILED ${explorer("tx", forgedHash)}`,
);

const call = await attest.submit_watcher_reading(
  submission(genuineCents, [first, second]),
);
const id = call.result.unwrap();
const genuineHash = await send(call);
console.log(
  `genuine ${dollars(genuineCents)} reading ${id}: accepted ${explorer("tx", genuineHash)}`,
);

// The same observation signed by a different pair must not count again. The
// client returns typed contract errors instead of throwing them.
const reuse = await attest.submit_watcher_reading(
  submission(genuineCents, [first, third]),
);
assert(reuse.result.isErr(), "a reused observation must be refused");
assert(reuse.simulation && rpc.Api.isSimulationError(reuse.simulation));
assert.match(reuse.simulation.error, /Error\(Contract, #306\)/);
console.log("same observation, different watchers: rejected as already used");

const readings = (await attest.readings_for({ listing_id: LISTING })).result;
assert.equal(readings.length, Math.min(before + 1, 20));
assert.equal(readings[0]?.id, id);
assert.equal(readings[0]?.price_cents, genuineCents);

deployment.transactions.sample_forged_reading_failed = forgedHash;
deployment.transactions.sample_genuine_reading = genuineHash;
writeDeployment(deployment);
