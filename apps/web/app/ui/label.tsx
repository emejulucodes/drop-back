import { formatUsd } from "../../lib/format.ts";
import { Amount } from "./amount.tsx";
import { Flip } from "./flip.tsx";
import styles from "./label.module.css";

/** One of the two checks: the price it proved, or what it is waiting for. */
export interface Check {
  priceCents?: number;
  note: React.ReactNode;
}

/**
 * The shelf label of DESIGN.md. The large price is always one that is proven:
 * the price paid, or a lower price on which both checks agree.
 */
export function Label({
  checks,
  ended = false,
  name,
  newPriceCents,
  paidCents,
  payout,
  play = false,
}: {
  checks?: [Check, Check];
  ended?: boolean;
  name: string;
  newPriceCents?: number;
  paidCents: number;
  /** What has reached the shopper. */
  payout?: string;
  /** Turns the price over when the page opens, not only when it changes. */
  play?: boolean;
}) {
  const changed = newPriceCents !== undefined;
  return (
    <div className={`${styles.hanger} ${ended ? styles.ended : ""}`}>
      <div className={styles.label}>
        <div className={styles.top}>
          <span>{name}</span>
          {changed && (
            <s className={`${styles.old} ${styles.appear}`}>
              <span className="spoken">You paid </span>
              {formatUsd(paidCents)}
            </s>
          )}
        </div>
        <Flip
          after={
            changed && (
              <Face caption="New price" cents={newPriceCents} key="new" />
            )
          }
          before={<Face caption="You paid" cents={paidCents} key="old" />}
          play={play}
        />
        {checks && (
          <ol className={styles.checks}>
            {checks.map(({ note, priceCents }, index) => (
              <li
                className={priceCents === undefined ? styles.open : ""}
                key={index === 0 ? "first" : "second"}
              >
                <span>{index === 0 ? "1st check" : "2nd check"}</span>
                <strong>
                  {priceCents === undefined ? "–" : formatUsd(priceCents)}
                </strong>
                <span>{note}</span>
              </li>
            ))}
          </ol>
        )}
      </div>
      {payout && (
        <p className={`${styles.paid} ${play ? styles.slide : ""}`}>
          <strong>{payout}</strong> sent to you
        </p>
      )}
    </div>
  );
}

function Face({ caption, cents }: { caption: string; cents: number }) {
  return (
    <div className={styles.face}>
      <span className={styles.caption}>{caption}</span>
      <Amount cents={cents} />
    </div>
  );
}
