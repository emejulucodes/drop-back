import type { ReactNode } from "react";
import { formatUsd } from "../../lib/format.ts";
import { capCents, MOST_FALL } from "../../lib/shop/rules.ts";
import styles from "./curve.module.css";

/** `open`: could still come. `unproven`: seen, not proven twice. */
export type Gap = "open" | "unproven" | "paid";

/** In percent of the drawing: where the price paid is, and the deepest fall. */
const PAID_AT = 20;
const DEPTH = 62;

/**
 * DropBack's signature: the price as one smooth line. What opens between the
 * price paid and the line is the shopper's money: pale until it is proven,
 * solid once it is paid.
 */
export function Curve({
  amount,
  ended = false,
  gap,
  nowCents,
  paidCents,
  words,
}: {
  /** The money in the gap. */
  amount: ReactNode;
  ended?: boolean;
  gap: Gap;
  nowCents: number;
  paidCents: number;
  /** What that money is. */
  words: ReactNode;
}) {
  const depth = (cents: number) =>
    PAID_AT + (Math.min(cents / paidCents, MOST_FALL) / MOST_FALL) * DEPTH;
  const fall = Math.max(0, paidCents - nowCents);
  const now = depth(fall);
  const limit = depth(capCents(paidCents));
  // Before a fall, the gap shows how much could come.
  const edge = gap === "open" ? limit : now;
  const middle = (PAID_AT + Math.min(edge, limit)) / 2;
  return (
    <div
      className={`${styles.curve} ${styles[gap]} ${ended ? styles.ended : ""}`}
      data-gap={gap}
    >
      <svg aria-hidden="true" preserveAspectRatio="none" viewBox="0 0 100 100">
        <defs>
          <linearGradient id="under" x1="0" x2="0" y1="0" y2="1">
            <stop className={styles.glow} offset="0" />
            <stop className={styles.clear} offset="1" />
          </linearGradient>
          <linearGradient id="money" x1="0" x2="1" y1="0" y2="0">
            <stop className={styles.deep} offset="0.35" />
            <stop className={styles.bright} offset="1" />
          </linearGradient>
          <clipPath id="limit">
            <rect height={limit - PAID_AT} width="100" y={PAID_AT} />
          </clipPath>
        </defs>
        <path
          className={styles.under}
          d={`${line(now)} V100 H0 Z`}
          fill="url(#under)"
        />
        <path className={styles.over} d={space(edge)} />
        <path className={styles.gap} clipPath="url(#limit)" d={space(edge)} />
        <path className={styles.level} d={`M34 ${PAID_AT} H100`} />
        <path className={styles.line} d={line(now)} />
      </svg>
      <p className={styles.bought} style={{ top: `${PAID_AT}%` }}>
        You paid <strong>{formatUsd(paidCents)}</strong>
      </p>
      {edge > PAID_AT && (
        <p className={styles.money} style={{ top: `${middle}%` }}>
          <strong>{amount}</strong>
          <span>{words}</span>
        </p>
      )}
      {fall > 0 && (
        <p className={styles.now} style={{ top: `${now}%` }}>
          Price now <strong>{formatUsd(nowCents)}</strong>
        </p>
      )}
    </div>
  );
}

const drop = (to: number) =>
  `C48 ${PAID_AT} 46 ${to} 60 ${to} C74 ${to} 88 ${to} 100 ${to}`;

/** Small moves before the purchase, then level, then down to `to`. */
const line = (to: number) =>
  `M0 ${PAID_AT + 5} C5 ${PAID_AT + 5} 7 ${PAID_AT - 6} 13 ${PAID_AT - 5} C19 ${PAID_AT - 4} 20 ${PAID_AT + 4} 25 ${PAID_AT + 3} C29 ${PAID_AT + 2} 30 ${PAID_AT} 34 ${PAID_AT} ${drop(to)}`;

/** Between the price paid and the line. */
const space = (to: number) => `M34 ${PAID_AT} ${drop(to)} V${PAID_AT} Z`;
