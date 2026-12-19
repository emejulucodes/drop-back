import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import {
  readingDigest,
  receiptDigest,
  signReading,
  signReceipt,
} from "../src/signing.ts";

// contracts/shared/src/signing.rs checks the same file.
const vectors = JSON.parse(
  readFileSync(
    new URL("../../../fixtures/signing/v1.json", import.meta.url),
    "utf8",
  ),
);
const bytes = (hex: string) => Uint8Array.from(Buffer.from(hex, "hex"));
const hex = (value: Uint8Array) => Buffer.from(value).toString("hex");
const domain = {
  networkPassphrase: vectors.network_passphrase,
  contractId: vectors.contract_id,
};
const key = Keypair.fromRawEd25519Seed(bytes(vectors.signer_seed));

test("receipt digests and signatures match the shared vectors", () => {
  assert.equal(vectors.receipts.length, 2);
  for (const v of vectors.receipts) {
    const receipt = {
      orderId: bytes(v.order_id),
      owner: v.owner,
      listingId: v.listing_id,
      pricePaidCents: BigInt(v.price_paid_cents),
      issuedAt: BigInt(v.issued_at),
      expiresAt: BigInt(v.expires_at),
    };
    assert.equal(hex(receiptDigest(domain, receipt)), v.digest);
    assert.equal(hex(signReceipt(key, domain, receipt)), v.signature);
  }
});

test("reading digests and signatures match the shared vectors", () => {
  assert.equal(vectors.readings.length, 1);
  for (const v of vectors.readings) {
    const message = {
      listingId: v.listing_id,
      priceCents: BigInt(v.price_cents),
      observedAt: BigInt(v.observed_at),
    };
    assert.equal(hex(readingDigest(domain, message)), v.digest);
    assert.equal(hex(signReading(key, domain, message)), v.signature);
  }
});

test("an order ID of the wrong length is refused", () => {
  const { owner, listing_id } = vectors.receipts[0];
  assert.throws(
    () =>
      receiptDigest(domain, {
        orderId: new Uint8Array(31),
        owner,
        listingId: listing_id,
        pricePaidCents: 1n,
        issuedAt: 1n,
        expiresAt: 1n,
      }),
    RangeError,
  );
});
