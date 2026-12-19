import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  isZkTlsReading,
  type ReclaimProof,
  readReclaimProof,
  zktlsSubmission,
} from "@dropback/shared/zktls";

const LISTING = "kb-7f3a";
const saved = (): ReclaimProof =>
  JSON.parse(
    readFileSync(
      new URL("../../../fixtures/reclaim/price-1.json", import.meta.url),
      "utf8",
    ),
  );

test("a real Reclaim proof becomes the contract's arguments", () => {
  const reading = readReclaimProof(saved(), LISTING);
  assert.equal(reading.price_cents, 12_000);
  assert.equal(reading.observed_at, 1_797_694_574);
  const { proof, ...rest } = zktlsSubmission(reading);
  assert.deepEqual(rest, {
    listing_id: LISTING,
    price_cents: 12_000n,
    observed_at: 1_797_694_574n,
  });
  assert.equal(proof.owner.length, 20);
  assert.equal(
    proof.session_id.toString("hex"),
    "8ab7e4e447234f81ba3d720102f5ef36",
  );
  assert.equal(proof.signature.length, 64);
  assert.equal(proof.recovery_id, 1);
});

test("an answer without a price, signature or session is not a proof", () => {
  const spoil: ((proof: ReclaimProof) => void)[] = [
    (p) => {
      p.claimData.context = "{}";
    },
    (p) => {
      p.claimData.context = p.claimData.context.replace("12000", "free");
    },
    (p) => {
      p.signatures = [];
    },
    (p) => {
      p.signatures = [`${p.signatures[0]}00`];
    },
    (p) => {
      p.claimData.owner = "0x12";
    },
  ];
  for (const change of spoil) {
    const proof = saved();
    change(proof);
    assert.throws(() => readReclaimProof(proof, LISTING), /not a price proof/);
  }
});

test("a reading about another listing is not accepted", () => {
  const reading = readReclaimProof(saved(), LISTING);
  assert(isZkTlsReading(reading, LISTING));
  assert(!isZkTlsReading(reading, "kb-0000"));
  assert(!isZkTlsReading(undefined, LISTING));
});
