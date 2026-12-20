import type { Protection } from "./network/timeline.ts";

export interface Tally {
  total: number;
  /** Open: no payout yet, and a claim may still come. */
  watched: number;
  paid: number;
  /** Closed without a payout. */
  ended: number;
  paidStroops: bigint;
}

/** Counts protections by how they stand at `now` (Unix seconds). */
export function tally(
  protections: Protection[],
  now: number,
  claimGraceSecs: number,
): Tally {
  const counts: Tally = {
    total: protections.length,
    watched: 0,
    paid: 0,
    ended: 0,
    paidStroops: 0n,
  };
  for (const { payout, expiredTx, expiresAt } of protections) {
    if (payout) {
      counts.paid += 1;
      counts.paidStroops += payout.stroops;
    } else if (expiredTx || now > expiresAt + claimGraceSecs) {
      counts.ended += 1;
    } else {
      counts.watched += 1;
    }
  }
  return counts;
}

/** What the pool can still promise before it reaches its exposure limit. */
export function room(pool: {
  balance: bigint;
  reserved: bigint;
  maxExposureBps: number;
}): bigint {
  const limit = (pool.balance * BigInt(pool.maxExposureBps)) / 10_000n;
  return limit > pool.reserved ? limit - pool.reserved : 0n;
}

/** How many more of the largest possible protections fit in `free`. */
export const howMany = (free: bigint, largest: bigint): number =>
  largest > 0n ? Number(free / largest) : 0;
