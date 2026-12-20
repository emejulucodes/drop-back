import {
  explorer,
  formatMoment,
  formatUsd,
  formatUsdc,
} from "../../lib/format.ts";
import { readEvents } from "../../lib/protection-view.ts";
import { productName } from "../../lib/shop/catalogue.ts";
import styles from "./dropback.module.css";

/** The newest payouts on the network. They are public, and name nobody. */
export async function RecentPayouts() {
  const payouts = await read();
  if (!payouts) return <p>We cannot reach the Stellar network right now.</p>;
  if (payouts.length === 0) {
    return <p>There is no payout to show yet. Yours could be the first.</p>;
  }
  return (
    <ul className={styles.recent}>
      {payouts.map(({ listingId, payout, policyId, pricePaidCents }) => (
        <li key={String(policyId)}>
          <strong>${formatUsdc(payout.stroops)}</strong>
          <span>
            {productName(listingId.slice(0, listingId.lastIndexOf("-")))},
            bought for {formatUsd(pricePaidCents)}
          </span>
          <span>{formatMoment(payout.paidAt)}</span>
          <a href={explorer("tx", payout.tx)} rel="noreferrer" target="_blank">
            Open record
            <span className="spoken"> of protection {String(policyId)}</span>
          </a>
        </li>
      ))}
    </ul>
  );
}

async function read() {
  try {
    const { events, isFresh } = await readEvents();
    const payouts = events.payouts(5);
    return isFresh || payouts.length > 0 ? payouts : undefined;
  } catch (error) {
    console.error("the network did not answer:", error);
    return undefined;
  }
}
