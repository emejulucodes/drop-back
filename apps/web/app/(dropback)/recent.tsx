import { productName } from "../../lib/catalogue.ts";
import {
  explorer,
  formatMoment,
  formatUsd,
  formatUsdc,
} from "../../lib/format.ts";
import { getChain } from "../../lib/server.ts";
import styles from "./dropback.module.css";

/** The newest payouts on the network. They are public, and name nobody. */
export async function RecentPayouts() {
  const payouts = await read();
  if (!payouts) return <p>We cannot reach the Stellar network right now.</p>;
  if (payouts.length === 0) {
    return <p>There was no payout in the last 7 days. Yours could be next.</p>;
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
    const { events } = await getChain();
    await events.refresh();
    return events.payouts(5);
  } catch (error) {
    console.error("the network did not answer:", error);
    return undefined;
  }
}
