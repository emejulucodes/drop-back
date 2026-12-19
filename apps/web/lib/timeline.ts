/** A price that the `attest` contract accepted. */
export interface Reading {
  id: bigint;
  listingId: string;
  priceCents: number;
  observedAt: number;
  method: string;
  tx: string;
}

/** A protected purchase, as the contracts' own events describe it. */
export interface Protection {
  policyId: bigint;
  listingId: string;
  pricePaidCents: number;
  capCents: number;
  createdAt: number;
  expiresAt: number;
  tx: string;
  payout?: Payout;
  /** The transaction that closed it without a payout. */
  expiredTx?: string;
}

export interface Payout {
  firstReading: bigint;
  secondReading: bigint;
  stroops: bigint;
  paidAt: number;
  tx: string;
}

export interface Step {
  name: "protected" | "dropped" | "first" | "waiting" | "second" | "paid";
  /** `skipped`: the protection ended before this step. */
  state: "done" | "current" | "next" | "skipped";
  /** When it happened or, for `waiting`, when the wait ends. */
  at?: number;
  tx?: string;
  priceCents?: number;
}

/**
 * The steps of AGENTS.md section 7, with the price drop before them. `droppedAt`
 * is the store's own word; everything else is on the ledger.
 */
export function timeline(
  protection: Protection,
  readings: Reading[],
  minGapSecs: number,
  droppedAt?: number,
): Step[] {
  const { createdAt, expiredTx, payout, tx } = protection;
  const [first, second] = payout
    ? [payout.firstReading, payout.secondReading].map((id) =>
        readings.find((reading) => reading.id === id),
      )
    : pair(protection, readings, minGapSecs);
  const done = {
    protected: true,
    dropped: Boolean(droppedAt || first || payout),
    first: Boolean(first || payout),
    waiting: Boolean(second || payout),
    second: Boolean(second || payout),
    paid: Boolean(payout),
  };
  const proof = (reading?: Reading) =>
    reading && {
      at: reading.observedAt,
      tx: reading.tx,
      priceCents: reading.priceCents,
    };
  const details = {
    protected: { at: createdAt, tx },
    dropped: droppedAt ? { at: droppedAt } : undefined,
    first: proof(first),
    waiting: first && { at: first.observedAt + minGapSecs },
    second: proof(second),
    paid: payout && { at: payout.paidAt, tx: payout.tx },
  };
  const names = [
    "protected",
    "dropped",
    "first",
    "waiting",
    "second",
    "paid",
  ] as const;
  const current = names.find((name) => !done[name]);
  return names.map((name) => {
    let state: Step["state"] = "next";
    if (done[name]) state = "done";
    else if (expiredTx) state = "skipped";
    else if (name === current) state = "current";
    return { name, state, ...details[name] };
  });
}

/** The earliest two readings that the `claim` contract would accept. */
function pair(
  { createdAt, expiresAt, pricePaidCents }: Protection,
  readings: Reading[],
  minGapSecs: number,
): [Reading?, Reading?] {
  const [first, ...later] = readings
    .filter(
      ({ observedAt, priceCents }) =>
        observedAt > createdAt &&
        observedAt <= expiresAt &&
        priceCents < pricePaidCents,
    )
    .sort((a, b) => a.observedAt - b.observedAt);
  const second = later.find(
    ({ observedAt }) => first && observedAt >= first.observedAt + minGapSecs,
  );
  return [first, second];
}
