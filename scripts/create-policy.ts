// Creates one $120.00 policy on testnet, after checking that the contract
// refuses an inflated receipt. Exits with an error if any check fails.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { Client as Policy } from "@dropback/bindings/policy";
import { Client as Pool } from "@dropback/bindings/pool";
import { centsToStroops } from "@dropback/shared";
import { signReceipt } from "@dropback/shared/signing";
import { Keypair } from "@stellar/stellar-sdk";
import { readDeployment, writeDeployment } from "./lib/deployment.ts";
import {
  clientOptions,
  ensureFunded,
  explorer,
  keyFromEnv,
  PASSPHRASE,
  send,
} from "./lib/network.ts";

const PRICE_CENTS = 12_000n;
const CAP_CENTS = 3_000n;

const deployment = readDeployment();
const contractId = deployment.contracts.policy?.id;
const poolId = deployment.contracts.pool?.id;
assert(contractId && poolId, "run pnpm deploy:testnet first");

const store = keyFromEnv("STORE_SIGNING_SECRET");
const shopper = Keypair.random();
await ensureFunded(shopper.publicKey());

const options = clientOptions(shopper);
const policy = new Policy({ ...options, contractId });
const pool = new Pool({ ...options, contractId: poolId });

const now = BigInt(Math.floor(Date.now() / 1000));
const receipt = {
  orderId: new Uint8Array(randomBytes(32)),
  owner: shopper.publicKey(),
  listingId: "kb-7f3a",
  pricePaidCents: PRICE_CENTS,
  issuedAt: now,
  expiresAt: now + 600n,
};
const store_signature = signReceipt(
  store,
  { networkPassphrase: PASSPHRASE, contractId },
  receipt,
);
const asArgument = (pricePaidCents: bigint) => ({
  order_id: receipt.orderId,
  owner: receipt.owner,
  listing_id: receipt.listingId,
  price_paid_cents: pricePaidCents,
  issued_at: receipt.issuedAt,
  expires_at: receipt.expiresAt,
});

// The network rejects this during simulation, so it has no transaction hash.
await assert.rejects(
  async () => {
    const forged = await policy.create_policy({
      receipt: asArgument(100_000n),
      store_signature,
    });
    return forged.result;
  },
  /Error\(Crypto, InvalidInput\)/,
  "an inflated receipt must fail the signature check",
);
console.log("inflated receipt: rejected by the signature check");

const before = (await pool.exposure()).result.unwrap();
const call = await policy.create_policy({
  receipt: asArgument(PRICE_CENTS),
  store_signature,
});
const id = call.result.unwrap();
const hash = await send(call);
console.log(`policy ${id} created: ${explorer("tx", hash)}`);

const stored = (await policy.get_policy({ id })).result.unwrap();
assert.equal(stored.owner, shopper.publicKey());
assert.equal(stored.price_paid_cents, PRICE_CENTS);
assert.equal(stored.cap_cents, CAP_CENTS);
const after = (await pool.exposure()).result.unwrap();
assert.equal(after.reserved - before.reserved, centsToStroops(CAP_CENTS));
console.log(
  `pool reserved rose by ${after.reserved - before.reserved} stroops`,
);

deployment.transactions.sample_create_policy = hash;
writeDeployment(deployment);
