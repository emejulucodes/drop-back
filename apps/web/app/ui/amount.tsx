import { formatUsd } from "../../lib/format.ts";
import styles from "./amount.module.css";

/** A price as on a shelf label: large dollars, small raised cents. */
export function Amount({ cents }: { cents: number }) {
  const [dollars = "", rest = ""] = formatUsd(cents).slice(1).split(".");
  return (
    <span className={styles.amount}>
      <span className="spoken">{formatUsd(cents)}</span>
      <span aria-hidden="true">
        <span className={styles.sign}>$</span>
        {dollars}
        <span className={styles.cents}>{rest}</span>
      </span>
    </span>
  );
}
