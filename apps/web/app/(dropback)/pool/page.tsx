import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { explorer, formatUsdc } from "../../../lib/format.ts";
import { getRepository } from "../../../lib/server.ts";
import { COMMISSION_PERCENT } from "../../../lib/shop/rules.ts";
import { gapNote } from "../../../lib/version.ts";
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

async function Details() {
  const chain = (await readPool())?.chain;
  if (!chain) return null;
  return (
    <div className={styles.columns}>
      <section>
        <h2>How a price is proven here</h2>
        {chain.methods.map((method) => (
          <p key={method}>{PROOFS[method] ?? method}</p>
        ))}
        <p>{gapNote(chain.minGapSecs)}</p>
        <h2>Where the money comes from</h2>
        <Suspense fallback={null}>
          <Commissions />
        </Suspense>
        <h2>What is simulated</h2>
        <p>
          The products are not real and nothing is delivered. The payments and
          the contracts are real transactions, but on the Stellar test network,
          so the money has no value. New visitors get a little of it from us.
          {chain.token === "tUSDC" &&
            " The pool holds tUSDC, our own test asset, instead of Circle's USDC."}
        </p>
      </section>
      <section>
        <h2>The four contracts</h2>
        <ul className={styles.contracts}>
          {Object.entries(chain.contracts).map(([name, id]) => (
            <li key={name}>
              <strong>{JOBS[name] ?? name}</strong>
              <code>{id}</code>
              <a
                href={explorer("contract", id)}
                rel="noreferrer"
                target="_blank"
              >
                Open the {name} contract
              </a>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
