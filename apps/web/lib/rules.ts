/** The `policy` contract pays at most 25% of the price paid. */
export const CAP_PERCENT = 25;
/** How long a purchase is covered. */
export const WINDOW_DAYS = 30;
/** Between two checks. Each deployment has its own; this is the normal rule. */
export const NORMAL_GAP_HOURS = 24;

/** The most that DropBack can pay for a purchase at this price. */
export const capCents = (paidCents: number) =>
  Math.floor((paidCents * CAP_PERCENT) / 100);

/** What DropBack pays when the price falls from `paid` to `now`. */
export const payoutCents = (paidCents: number, nowCents: number) =>
  Math.max(0, Math.min(paidCents - nowCents, capCents(paidCents)));

/** 1 cent is 100,000 stroops, the smallest unit of USDC on Stellar. */
export const STROOPS_PER_CENT = 100_000n;
export const toStroops = (cents: number) => BigInt(cents) * STROOPS_PER_CENT;

/** The deepest fall that our drawings show, as a share of the price paid. */
export const MOST_FALL = 0.4;
