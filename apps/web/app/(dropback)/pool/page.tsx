import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { explorer, formatUsdc } from "../../../lib/format.ts";
import { getRepository } from "../../../lib/server.ts";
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
    "Two of three independent keys must agree on the price. Each watcher reads the shop's public price itself. On the live site an AI agent, an open model (Qwen) that runs on our own server, also opens the item's page and says what it costs. If the two differ, the watcher signs nothing. The agent never sets the price and never holds the key. In this demonstration our own team runs the watchers on the same computer as the shop, so they are not independent yet. The product needs three operators on separate servers.",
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

async function Details() {
  const chain = (await readPool())?.chain;
  if (!chain) return null;
  return (
    <>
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
