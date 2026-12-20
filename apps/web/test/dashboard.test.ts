import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatDuration,
  formatElapsed,
  formatMoment,
  formatUsdc,
} from "../lib/format.ts";
import { type DropBackEvent, EventIndex } from "../lib/network/event-index.ts";
import {
  type Protection,
  type Reading,
  timeline,
} from "../lib/network/timeline.ts";

const GAP = 60;
const protection: Protection = {
  policyId: 7n,
  listingId: "mug-1",
  pricePaidCents: 12_000,
  capCents: 3_000,
  createdAt: 1_000,
  expiresAt: 5_000,
  tx: "created",
};
const reading = (id: number, observedAt: number, priceCents = 9_500) =>
  ({
    id: BigInt(id),
    listingId: "mug-1",
    priceCents,
    observedAt,
    method: "Watchers",
    tx: `reading-${id}`,
  }) satisfies Reading;
const states = (p: Protection, readings: Reading[], droppedAt?: number) =>
  timeline(p, readings, GAP, droppedAt)
    .map(({ state }) => state)
    .join(" ");
const step = (p: Protection, readings: Reading[], name: string) =>
  timeline(p, readings, GAP).find((item) => item.name === name);

test("the timeline follows the readings", () => {
  assert.equal(states(protection, []), "done current next next next next");
  const first = reading(1, 1_100);
  assert.equal(states(protection, [first]), "done done done current next next");
  assert.deepEqual(step(protection, [first], "waiting"), {
    name: "waiting",
    state: "current",
    at: 1_160,
  });
  assert.equal(
    states(protection, [reading(2, 1_159), first]),
    "done done done current next next",
  );
  const both = [reading(3, 1_160), reading(2, 1_159), first];
  assert.equal(states(protection, both), "done done done done done current");
  assert.equal(step(protection, both, "first")?.tx, "reading-1");
  assert.equal(step(protection, both, "second")?.tx, "reading-3");
  assert.equal(step(protection, both, "second")?.priceCents, 9_500);
});

test("the store's word moves the timeline only as far as the drop", () => {
  assert.equal(
    states(protection, [], 1_050),
    "done done current next next next",
  );
  assert.deepEqual(timeline(protection, [], GAP, 1_050)[1], {
    name: "dropped",
    state: "done",
    at: 1_050,
  });
});

test("the timeline ignores readings that the contract would refuse", () => {
  for (const bad of [
    reading(1, 1_000), // not after the purchase
    reading(1, 5_001), // after the end
    reading(1, 1_100, 12_000), // not lower
  ]) {
    assert.equal(states(protection, [bad]), "done current next next next next");
  }
  assert.equal(
    states(protection, [reading(1, 5_000, 11_999)]),
    "done done done current next next",
  );
});

test("a paid protection shows the readings that were used", () => {
  const paid: Protection = {
    ...protection,
    payout: {
      firstReading: 2n,
      secondReading: 3n,
      stroops: 250_000_000n,
      paidAt: 1_300,
      tx: "claim",
    },
  };
  const all = [reading(1, 1_050), reading(2, 1_100), reading(3, 1_200)];
  assert.equal(states(paid, all), "done done done done done done");
  assert.equal(step(paid, all, "first")?.tx, "reading-2");
  assert.equal(step(paid, all, "second")?.tx, "reading-3");
  assert.equal(step(paid, all, "paid")?.tx, "claim");
  assert.equal(states(paid, []), "done done done done done done");
});

test("an expired protection waits for nothing", () => {
  const expired = { ...protection, expiredTx: "expire" };
  assert.equal(
    states(expired, []),
    "done skipped skipped skipped skipped skipped",
  );
});

const created: DropBackEvent = {
  name: "PolicyCreated",
  tx: "created",
  at: 1_000,
  orderId: "order",
  protection: {
    policyId: 7n,
    listingId: "mug-1",
    pricePaidCents: 12_000,
    capCents: 3_000,
    expiresAt: 5_000,
  },
};
const accepted = (id: number, at: number): DropBackEvent => {
  const { tx, ...rest } = reading(id, at);
  return { name: "ReadingAccepted", tx, at, reading: rest };
};
const payout = { firstReading: 1n, secondReading: 2n, stroops: 5n };

test("the index reads every page once, then only what is new", async () => {
  const pages: DropBackEvent[][] = [
    [created],
    [],
    [accepted(1, 1_100), accepted(2, 1_200)],
    [{ name: "ClaimPaid", tx: "claim", at: 1_300, policyId: 7n, payout }],
  ];
  const asked: (string | undefined)[] = [];
  const index = new EventIndex(async (cursor) => {
    asked.push(cursor);
    const page = Number(cursor ?? 0);
    return {
      events: pages[page] ?? [],
      cursor: String(page + 1),
      upToDate: page >= 2,
    };
  });
  await Promise.all([index.refresh(0), index.refresh(0)]);
  assert.deepEqual(asked, [undefined, "1", "2"]);
  assert.deepEqual(index.protection("order"), protection);
  assert.deepEqual(index.all(), [protection]);
  assert.deepEqual(
    index.readings("mug-1").map(({ id }) => id),
    [2n, 1n],
  );
  assert.equal(index.protection("other"), undefined);
  assert.deepEqual(index.readings("other"), []);

  await index.refresh(1_999);
  assert.equal(asked.length, 3, "too soon to ask again");
  await index.refresh(2_000);
  assert.deepEqual(asked.slice(3), ["3"]);
  assert.deepEqual(index.protection("order")?.payout, {
    ...payout,
    paidAt: 1_300,
    tx: "claim",
  });
});

test("the index survives a failure and repeated or unknown events", async () => {
  let fail = true;
  const expired = { name: "PolicyExpired", tx: "end", at: 9_000 } as const;
  const index = new EventIndex(async () => {
    if (fail) throw new Error("network");
    return {
      events: [
        created,
        accepted(1, 1_100),
        accepted(1, 1_100),
        { ...expired, policyId: 7n },
        { ...expired, policyId: 8n },
      ],
      cursor: "1",
      upToDate: true,
    };
  });
  await assert.rejects(index.refresh(0), /network/);
  fail = false;
  await assert.rejects(index.refresh(9_999), /network/); // it waits a little
  await index.refresh(10_000);
  assert.equal(index.protection("order")?.expiredTx, "end");
  assert.equal(index.readings("mug-1").length, 1);
});

test("amounts and durations are exact", () => {
  assert.equal(formatUsdc(250_000_000n), "25.00");
  assert.equal(formatUsdc(10_000_000_000n), "1,000.00");
  assert.equal(formatUsdc(9_999_999n), "0.9999999");
  assert.equal(formatUsdc(1n), "0.0000001");
  assert.equal(formatUsdc(15_000_000n), "1.50");
  assert.equal(formatUsdc(0n), "0.00");
  assert.equal(
    formatUsdc(12_345_678_901_234_567_890n),
    "1,234,567,890,123.456789",
  );
  assert.equal(formatDuration(60), "60 seconds");
  assert.equal(formatDuration(86_400), "24 hours");
  assert.equal(formatElapsed(59), "59 s");
  assert.equal(formatElapsed(82), "1 min 22 s");
  assert.equal(formatMoment(1_766_177_661), "19 December, 20:54:21 UTC");
  assert.equal(formatMoment(1_766_177_661, true), "19 December 2025");
});
