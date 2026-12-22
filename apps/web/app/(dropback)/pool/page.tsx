import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import {
  explorer,
  formatDuration,
  formatMoment,
  formatUsd,
  formatUsdc,
} from "../../../lib/format.ts";
import type { Rules } from "../../../lib/network/chain.ts";
import { howMany, room, tally } from "../../../lib/pool-numbers.ts";
import { readEvents } from "../../../lib/protection-view.ts";
import { getRepository, getStore } from "../../../lib/server.ts";
import { COMMISSION_PERCENT } from "../../../lib/shop/rules.ts";
import { gapNote } from "../../../lib/version.ts";
import { Icon } from "../../ui/icons.tsx";
import styles from "../dropback.module.css";
import { PoolFigures, PoolLoading, readPool } from "../pool-figures.tsx";

export const metadata: Metadata = {
  title: { absolute: "The pool | DropBack" },
  description: "How much test money DropBack holds, and what is promised.",
};

const PROOFS: Record<string, string> = {
  Watchers:
    "Two of three independent keys must agree on the price. Each watcher reads the shop's public price itself, on its own server: ours next to the shop, the other two with two members of our team, on Oracle Cloud and Microsoft Azure. Nobody holds two keys. Our watcher also has an AI agent, an open model (Qwen) on our own server, open the item's page and say what it costs. If the two differ, it signs nothing. The agent never sets the price and never holds the key. A real launch would have the watchers run by people outside our team.",
  ZkTls:
    "zkTLS proves what the store's server returned; we trust Reclaim's attestor signature for that.",
};
const JOBS: Record<string, string> = {
  pool: "Holds the money",
  policy: "Records each protection",
  attest: "Accepts proven prices",
  claim: "Decides and pays",
};

export default async function PoolPage() {
  await connection();
  return (
    <div className={styles.page}>
      <h1>The pool</h1>
      <p className={styles.lead}>
        Every payout comes from here. When you protect something, its largest
        possible payout is set aside until your cover ends.
      </p>
      <Suspense fallback={<PoolLoading />}>
        <PoolFigures />
      </Suspense>
      <Suspense fallback={null}>
        <Details />
      </Suspense>
    </div>
  );
}

async function Commissions() {
  const { count, stroops } = await (await getRepository()).commissionTotals();
  return (
    <p>
      The shop sends {COMMISSION_PERCENT}% of every payment to the pool, whether
      or not the purchase is protected. So far that is ${formatUsdc(stroops)}{" "}
      from {count} {count === 1 ? "payment" : "payments"}. We put in the rest
      ourselves, to start with.
    </p>
  );
}

const STEPS = [
  {
    icon: "bag",
    title: "You pay the shop",
    text: "Your test money goes to the shop's own account.",
  },
  {
    icon: "layers",
    title: `${COMMISSION_PERCENT}% comes here`,
    text: "From every payment, protected or not, on its own.",
  },
  {
    icon: "shield",
    title: "Set aside for you",
    text: "Protect a purchase and its largest payout is held for it.",
  },
  {
    icon: "wallet",
    title: "Paid if the price falls",
    text: "Two checks agree, then the claim contract pays your wallet.",
  },
] as const;

const ICONS: Record<string, "layers" | "page" | "eye" | "check"> = {
  pool: "layers",
  policy: "page",
  attest: "eye",
  claim: "check",
};

const short = (id: string) => `${id.slice(0, 6)}…${id.slice(-6)}`;

const DAY_SECS = 86_400;

/** 2,592,000 becomes "30 days"; 120 becomes "2 minutes". */
function span(seconds: number): string {
  const units = [
    [DAY_SECS, "day"],
    [3_600, "hour"],
    [60, "minute"],
    [1, "second"],
  ] as const;
  const [size, name] =
    units.find(([unit]) => seconds % unit === 0 && seconds >= unit) ?? units[3];
  const count = seconds / size;
  return `${count.toLocaleString("en-US")} ${name}${count === 1 ? "" : "s"}`;
}

const STROOPS_PER_CENT = 100_000n;

async function Details() {
  const read = await readPool();
  if (!read) return null;
  const { chain, pool } = read;
  const { events, isFresh } = await readEvents();
  const { coverUpToCents } = await getStore();
  const now = Math.floor(Date.now() / 1_000);
  const { rules } = chain;
  const counts = tally(events.all(), now, rules.claimGraceSecs);
  const free = room(pool);
  const largestCents = Number.isFinite(coverUpToCents)
    ? Math.floor((coverUpToCents * rules.capBps) / 10_000)
    : undefined;
  const recent = events.all().slice(0, 8);
  return (
    <>
      <section className={styles.room}>
        <div>
          <h2>Room for new protections</h2>
          <p className={styles.roomFigure}>
            {formatUsdc(free)} <small>{chain.token}</small>
          </p>
        </div>
        <p>
          {largestCents !== undefined && coverUpToCents !== undefined && (
            <>
              Enough for about{" "}
              <strong>
                {howMany(
                  free,
                  BigInt(largestCents) * STROOPS_PER_CENT,
                ).toLocaleString("en-US")}{" "}
                more
              </strong>{" "}
              purchases of {formatUsd(coverUpToCents)}, the dearest we protect,
              at the most we pay on each ({formatUsd(largestCents)}).{" "}
            </>
          )}
          New protections stop when promises reach {pool.maxExposureBps / 100}%
          of the pool.
        </p>
        <p className={styles.readAt}>
          Read from the Stellar test network at {formatMoment(now)}.
        </p>
      </section>
      <section className={styles.numbers}>
        <h2>By the numbers</h2>
        {!isFresh && (
          <p role="status">
            The network did not answer just now, so these may be a little
            behind.
          </p>
        )}
        <dl>
          <div>
            <dt>Protections so far</dt>
            <dd>{counts.total}</dd>
          </div>
          <div>
            <dt>Being watched</dt>
            <dd>{counts.watched}</dd>
          </div>
          <div>
            <dt>Paid out</dt>
            <dd>{counts.paid}</dd>
          </div>
          <div>
            <dt>Ended without a drop</dt>
            <dd>{counts.ended}</dd>
          </div>
          <div data-good={counts.paidStroops > 0n ? "" : undefined}>
            <dt>Paid in total</dt>
            <dd>
              {formatUsdc(counts.paidStroops)} <small>{chain.token}</small>
            </dd>
          </div>
        </dl>
      </section>
      {recent.length > 0 && (
        <section className={styles.recentTable}>
          <h2>The latest protections</h2>
          <p>Anyone's, without who made them. Each links to its transaction.</p>
          <div>
            <table>
              <thead>
                <tr>
                  <th scope="col">Protected</th>
                  <th scope="col">Price paid</th>
                  <th scope="col">Most we pay</th>
                  <th scope="col">Now</th>
                  <th scope="col">
                    <span className="spoken">Transaction</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {recent.map((item) => {
                  const ended =
                    item.expiredTx ||
                    now > item.expiresAt + rules.claimGraceSecs;
                  return (
                    <tr key={String(item.policyId)}>
                      <td>{formatMoment(item.createdAt)}</td>
                      <td>{formatUsd(item.pricePaidCents)}</td>
                      <td>{formatUsd(item.capCents)}</td>
                      <td>
                        <span
                          className={styles.tableState}
                          data-state={
                            item.payout ? "paid" : ended ? "ended" : "watched"
                          }
                        >
                          {item.payout
                            ? `${formatUsdc(item.payout.stroops)} ${chain.token} paid`
                            : ended
                              ? "Ended"
                              : "Watching"}
                        </span>
                      </td>
                      <td>
                        <a
                          href={explorer("tx", item.payout?.tx ?? item.tx)}
                          rel="noreferrer"
                          target="_blank"
                        >
                          View<span className="spoken"> the transaction</span>
                        </a>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      <section className={styles.flow}>
        <h2>How the money moves</h2>
        <ol>
          {STEPS.map(({ icon, text, title }) => (
            <li key={title}>
              <span>
                <Icon name={icon} />
              </span>
              <strong>{title}</strong>
              <p>{text}</p>
            </li>
          ))}
        </ol>
      </section>
      <RuleCards
        coverUpToCents={coverUpToCents}
        maxExposureBps={pool.maxExposureBps}
        minGapSecs={chain.minGapSecs}
        rules={rules}
      />
      <div className={styles.poolCards}>
        <section className={styles.poolCard}>
          <h2>How a price is proven here</h2>
          {chain.methods.map((method) => (
            <p key={method}>{PROOFS[method] ?? method}</p>
          ))}
          <p className={styles.gapLine}>
            <Icon name="clock" size={18} />
            {gapNote(chain.minGapSecs)}
          </p>
        </section>
        <div className={styles.poolStack}>
          <section className={styles.poolCard}>
            <h2>Where the money comes from</h2>
            <Suspense fallback={null}>
              <Commissions />
            </Suspense>
          </section>
          <section className={`${styles.poolCard} ${styles.simulated}`}>
            <h2>
              What is simulated <span>Test network</span>
            </h2>
            <p>
              The products are not real and nothing is delivered. The payments
              and the contracts are real transactions, but on the Stellar test
              network, so the money has no value. New visitors get a little of
              it from us.
              {chain.token === "tUSDC" &&
                " The pool holds tUSDC, our own test asset, instead of Circle's USDC."}
            </p>
          </section>
        </div>
      </div>
      <section className={styles.contractGrid}>
        <h2>The four contracts</h2>
        <ul>
          {Object.entries(chain.contracts).map(([name, id]) => (
            <li key={name}>
              <span>
                <Icon name={ICONS[name] ?? "page"} />
              </span>
              <strong>{JOBS[name] ?? name}</strong>
              <code title={id}>{short(id)}</code>
              <a
                href={explorer("contract", id)}
                rel="noreferrer"
                target="_blank"
              >
                Open the {name} contract
                <Icon name="external" size={16} />
              </a>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function RuleCards({
  coverUpToCents,
  maxExposureBps,
  minGapSecs,
  rules,
}: {
  coverUpToCents: number;
  maxExposureBps: number;
  minGapSecs: number;
  rules: Rules;
}) {
  const cards = [
    [
      "Most we pay",
      `${rules.capBps / 100}% of the price`,
      Number.isFinite(coverUpToCents)
        ? `Of the price paid, on purchases up to ${formatUsd(coverUpToCents)}.`
        : "Of the price paid, on any purchase.",
    ],
    [
      "Watched for",
      span(rules.windowSecs),
      "From the moment you protect a purchase.",
    ],
    ["Two checks apart", formatDuration(minGapSecs), gapNote(minGapSecs)],
    [
      "Time to claim",
      span(rules.claimGraceSecs),
      "A payout can still be made this long after the cover ends.",
    ],
    [
      "A check stays good for",
      span(rules.maxReadingAgeSecs),
      "Older price checks are turned away.",
    ],
    [
      "Pool limit",
      `${maxExposureBps / 100}%`,
      "Promises can never take more than this share of the pool.",
    ],
  ] as const;
  return (
    <section className={styles.ruleCards}>
      <h2>The rules, as the contracts hold them</h2>
      <p>Read from the contracts with each visit, not written by hand.</p>
      <dl>
        {cards.map(([name, value, note]) => (
          <div key={name}>
            <dt>{name}</dt>
            <dd>{value}</dd>
            <dd>{note}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
