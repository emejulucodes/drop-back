import assert from "node:assert/strict";
import { test } from "node:test";
import { centsToStroops, isListingId, priceBody } from "../src/index.ts";

test("cents convert to stroops exactly, including the largest u64", () => {
  assert.equal(centsToStroops(0n), 0n);
  assert.equal(centsToStroops(1n), 100_000n);
  assert.equal(centsToStroops(2_500n), 250_000_000n);
  assert.equal(
    centsToStroops(18_446_744_073_709_551_615n),
    1_844_674_407_370_955_161_500_000n,
  );
});

test("cents outside u64 are refused", () => {
  assert.throws(() => centsToStroops(-1n), RangeError);
  assert.throws(() => centsToStroops(2n ** 64n), RangeError);
});

test("listing IDs allow only lowercase letters, digits and hyphens", () => {
  for (const ok of ["kb-7f3a", "a", "a".repeat(40)]) {
    assert.equal(isListingId(ok), true, ok);
  }
  for (const bad of ["", "a".repeat(41), "KB-1", "a/b", "a b", "a\n", "é"]) {
    assert.equal(isListingId(bad), false, JSON.stringify(bad));
  }
});

test("price body matches the pinned bytes", () => {
  assert.equal(
    priceBody("kb-7f3a", 9500),
    '{"listing_id":"kb-7f3a","currency":"USD","price_cents":9500}',
  );
});

test("price body refuses bad input", () => {
  assert.throws(() => priceBody('x"', 9500), RangeError);
  for (const bad of [0, -1, 1.5, Number.NaN, 2 ** 53]) {
    assert.throws(() => priceBody("kb-7f3a", bad), RangeError);
  }
});
