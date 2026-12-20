import type { Metadata } from "next";
import Link from "next/link";
import { connection } from "next/server";
import { formatUsd } from "../../../lib/format.ts";
import { parseCoverLimit } from "../../../lib/server.ts";
import {
  CAP_PERCENT,
  capCents,
  NORMAL_GAP_HOURS,
  payoutCents,
  WINDOW_DAYS,
} from "../../../lib/shop/rules.ts";
import { PRODUCT_GAP_SECS, readVersion } from "../../../lib/version.ts";
import styles from "../dropback.module.css";

export const metadata: Metadata = {
  title: { absolute: "Rules and limits | DropBack" },
  description: "When DropBack pays, how much, and when it does not.",
};

const PAID = 12_000;
const EXAMPLES = [
  [9_500, 9_500],
  [9_500, 10_000],
  [6_000, 6_000],
  [9_500, PAID],
] as const;

export default async function RulesPage() {
  await connection();
  const { gapSecs } = readVersion(process.env);
  const coverLimit = parseCoverLimit(process.env);
  return (
    <div className={styles.page}>
      <h1>Rules and limits</h1>
      <p className={styles.lead}>
        The contracts follow these rules. Nobody can make an exception, for you
        or against you.
      </p>
      <dl className={styles.rules}>
        <div className={styles.month}>
          <dt>{WINDOW_DAYS} days</dt>
          <dd>
            Your cover starts when you protect a purchase and lasts this long. A
            price that falls later does not count.
          </dd>
        </div>
        <div className={styles.limit}>
          <dt>{CAP_PERCENT}%</dt>
          <dd>
            The most we pay is this share of what you paid. On a{" "}
            {formatUsd(PAID)} purchase, that is {formatUsd(capCents(PAID))}.
          </dd>
        </div>
        <div className={styles.twice}>
          <dt>Two checks</dt>
          <dd>
            Both must find a lower price, at least {NORMAL_GAP_HOURS} hours
            apart.
            {gapSecs < PRODUCT_GAP_SECS &&
              ` In this demonstration the gap is ${gapSecs} seconds.`}{" "}
            If they differ, we use the higher price.
          </dd>
        </div>
        <div className={styles.once}>
          <dt>Once</dt>
          <dd>
            Each purchase is paid once. After that its cover is finished, even
            if the price falls again.
          </dd>
        </div>
      </dl>
      <section className={styles.block}>
        <h2>What you would get back on {formatUsd(PAID)}</h2>
        <div className={styles.scroll}>
          <table>
            <thead>
              <tr>
                <th>First check</th>
                <th>Second check</th>
                <th>We send</th>
              </tr>
            </thead>
            <tbody>
              {EXAMPLES.map(([first, second]) => {
                const payout = payoutCents(PAID, Math.max(first, second));
                return (
                  <tr key={`${first}-${second}`}>
                    <td>{formatUsd(first)}</td>
                    <td>{formatUsd(second)}</td>
                    <td>
                      <strong>
                        {payout > 0 ? formatUsd(payout) : "Nothing"}
                      </strong>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      <div className={styles.columns}>
        <section>
          <h2>When we do not pay</h2>
          <ul>
            <li>The price had already fallen before you protected it.</li>
            <li>Another shop is cheaper. Only this shop's price counts.</li>
            <li>The lower price lasted too short a time for two checks.</li>
            <li>You have already been paid for the same purchase.</li>
          </ul>
        </section>
        <section>
          <h2>Extra limits of this test</h2>
          <ul>
            <li>Each visitor can protect 3 purchases.</li>
            <li>
              A wallet gets test money once a day at most, and only a limited
              number of wallets get it each day.
            </li>
            <li>
              {Number.isFinite(coverLimit)
                ? `Purchases up to ${formatUsd(coverLimit)} can be protected, and there is a limit on what we promise in one day.`
                : "There is a limit on what we promise in one day."}
            </li>
            <li>All money is test money on Stellar and has no value.</li>
            <li>
              Stellar clears its test network from time to time. Protections
              disappear with it.
            </li>
          </ul>
        </section>
      </div>
      <p>
        Something unclear? <Link href="/help">Read the help page</Link>.
      </p>
    </div>
  );
}
