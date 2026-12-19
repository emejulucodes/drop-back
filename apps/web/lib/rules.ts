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
