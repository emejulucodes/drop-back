export const STROOPS_PER_CENT = 100_000n;

const U64_MAX = 2n ** 64n - 1n;

/** Mirrors `cents_to_stroops` in contracts/shared/src/money.rs. */
export function centsToStroops(cents: bigint): bigint {
  if (cents < 0n || cents > U64_MAX) {
    throw new RangeError(`cents out of u64 range: ${cents}`);
  }
  return cents * STROOPS_PER_CENT;
}
