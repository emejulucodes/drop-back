// Runs the whole flow on testnet: protect a $120.00 purchase, prove a price of
// $95.00 twice, claim, and check that exactly 25 tUSDC arrived. Exits with an
// error if any check fails.
//
// SIMULATED: there is no shop or watcher service yet. This script signs the
// receipt with the store key and the prices with the development watcher keys.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";
import { Client as Attest } from "@dropback/bindings/attest";
import { Client as Claim } from "@dropback/bindings/claim";
import { Client as Policy, PolicyStatus } from "@dropback/bindings/policy";
import { Client as Pool } from "@dropback/bindings/pool";
import { centsToStroops } from "@dropback/shared";
import { signReading, signReceipt } from "@dropback/shared/signing";
import { Asset, Keypair, Operation, rpc } from "@stellar/stellar-sdk";
import { Client as TokenClient } from "@stellar/stellar-sdk/contract";
import { readDeployment, writeDeployment } from "./lib/deployment.ts";
import {
  clientOptions,
  ensureFunded,
  explorer,
  keyFromEnv,
  PASSPHRASE,
  send,
  sendOperations,
} from "./lib/network.ts";

const LISTING = "kb-7f3a";
const PAID_CENTS = 12_000n;
const LOW_CENTS = 9_500n;
const CAP_CENTS = 3_000n;
const PAYOUT_CENTS = PAID_CENTS - LOW_CENTS;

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

/** Asserts that a simulated call was refused with one contract error code. */
function assertRefused(
  call: { simulation?: rpc.Api.SimulateTransactionResponse },
  code: number,
) {
  assert(call.simulation && rpc.Api.isSimulationError(call.simulation));
  assert.match(
    call.simulation.error,
    new RegExp(`Error\\(Contract, #${code}\\)`),
  );
}

const store = keyFromEnv("STORE_SIGNING_SECRET");
const watchers = [1, 2].map((n) => keyFromEnv(`WATCHER_${n}_SECRET`));
const shopper = Keypair.random();
// A new account with no role in any contract submits readings and claims.
const anyone = Keypair.random();
await Promise.all([shopper, anyone].map((k) => ensureFunded(k.publicKey())));

// An ordinary account must accept the asset first. Passkey wallets need not.
await sendOperations(
  [
    Operation.changeTrust({
      asset: new Asset("tUSDC", deployment.token.issuer),
    }),
  ],
  [shopper],
);

const asAnyone = clientOptions(anyone);
const attest = new Attest({ ...asAnyone, contractId: contractId("attest") });
const claim = new Claim({ ...asAnyone, contractId: contractId("claim") });
const pool = new Pool({ ...asAnyone, contractId: contractId("pool") });
const policy = new Policy({
  ...clientOptions(shopper),
  contractId: contractId("policy"),
});
const token = await TokenClient.from<{
  balance(args: { id: string }): Promise<{ result: bigint }>;
}>({ ...asAnyone, contractId: deployment.token.contract });
const balance = async () =>
  (await token.balance({ id: shopper.publicKey() })).result;

// 1. Protect the purchase.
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
const creation = await create(PAID_CENTS);
const policy_id = creation.result.unwrap();
done(
  "protect $120.00",
  `policy ${policy_id}`,
  await send(creation),
  "sample_create_policy",
);
const created = (await policy.get_policy({ id: policy_id })).result.unwrap();
assert.equal(created.cap_cents, CAP_CENTS);
const reserved = (await pool.exposure()).result.unwrap().reserved;
assert.equal(reserved - before.reserved, centsToStroops(CAP_CENTS));

// 2. Prove the lower price twice, at least the minimum gap apart.
async function prove(
  which: "first" | "second",
  observedAt: bigint,
): Promise<bigint> {
  const message = { listingId: LISTING, priceCents: LOW_CENTS, observedAt };
  const domain = {
    networkPassphrase: PASSPHRASE,
    contractId: contractId("attest"),
  };
  const call = await attest.submit_watcher_reading({
    listing_id: message.listingId,
    price_cents: message.priceCents,
    observed_at: message.observedAt,
    signatures: watchers.map((watcher) => ({
      public_key: watcher.rawPublicKey(),
      signature: signReading(watcher, domain, message),
    })),
  });
  const id = call.result.unwrap();
  done(
    `${which} $95.00 reading`,
    `reading ${id}`,
    await send(call),
    `sample_${which}_reading`,
  );
  return id;
}
async function waitUntil(time: bigint) {
  while (unixNow() < time) await sleep(500);
}

await waitUntil(created.created_at + 1n);
const firstTime = unixNow();
const first_reading = await prove("first", firstTime);
assertRefused(
  await claim.claim({
    policy_id,
    first_reading,
    second_reading: first_reading,
  }),
  405,
);
done("claim with one reading used twice", "refused, gap too short");

const gap = BigInt(deployment.config.min_gap_secs);
console.log(`waiting for the ${gap}-second demo gap (product rule: 24 hours)`);
await waitUntil(firstTime + gap);
const second_reading = await prove("second", unixNow());

// 3. Claim.
assert.equal(await balance(), 0n);
const args = { policy_id, first_reading, second_reading };
const payment = await claim.claim(args);
assert.equal(payment.result.unwrap(), centsToStroops(PAYOUT_CENTS));
done("claim", "paid 25 tUSDC", await send(payment), "sample_claim_payout");
assert.equal(await balance(), centsToStroops(PAYOUT_CENTS));

const after = (await pool.exposure()).result.unwrap();
assert.equal(after.reserved, before.reserved);
assert.equal(before.balance - after.balance, centsToStroops(PAYOUT_CENTS));
const closed = (await policy.get_policy({ id: policy_id })).result.unwrap();
assert.equal(closed.status, PolicyStatus.Paid);

assertRefused(await claim.claim(args), 401);
done("second claim", "refused, policy already paid");

writeDeployment(deployment);
console.table(steps);
console.log("PASS: the shopper received exactly 25 tUSDC");
