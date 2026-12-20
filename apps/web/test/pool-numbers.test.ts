import assert from "node:assert/strict";
import { test } from "node:test";
import type { Protection } from "../lib/network/timeline.ts";
import { howMany, room, tally } from "../lib/pool-numbers.ts";

const base: Protection = {
  policyId: 1n,
  listingId: "mug-1",
  pricePaidCents: 800,
  capCents: 200,
  createdAt: 1_000,
  expiresAt: 2_000,
  tx: "created",
};
const payout = {
  firstReading: 1n,
  secondReading: 2n,
  stroops: 15_000_000n,
  paidAt: 1_500,
  tx: "claim",
};

test("protections are counted by how they stand", () => {
  const counts = tally(
    [
      base,
      { ...base, policyId: 2n, payout },
      { ...base, policyId: 3n, payout: { ...payout, stroops: 5_000_000n } },
      { ...base, policyId: 4n, expiredTx: "end" },
      { ...base, policyId: 5n, expiresAt: 1_000 },
    ],
    2_100,
    120,
  );
  assert.deepEqual(counts, {
    total: 5,
    watched: 1, // ended at 2,000, but a claim may come until 2,120
    paid: 2,
    ended: 2,
    paidStroops: 20_000_000n,
  });
  assert.equal(tally([base], 2_121, 120).ended, 1);
  assert.deepEqual(tally([], 0, 0), {
    total: 0,
    watched: 0,
    paid: 0,
    ended: 0,
    paidStroops: 0n,
  });
});

test("the room left stops at the exposure limit and never goes below zero", () => {
  const pool = { balance: 1_000n, reserved: 300n, maxExposureBps: 8_000 };
  assert.equal(room(pool), 500n);
  assert.equal(room({ ...pool, reserved: 800n }), 0n);
  assert.equal(room({ ...pool, reserved: 900n }), 0n);
  assert.equal(howMany(500n, 200n), 2);
  assert.equal(howMany(500n, 0n), 0);
});
