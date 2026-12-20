import type { Metadata } from "next";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatMoment } from "../../../lib/format.ts";
import type { State } from "../../../lib/health.ts";
import { getHealth } from "../../../lib/server.ts";
import { AutoRefresh } from "../../auto-refresh.tsx";
import styles from "../dropback.module.css";

export const metadata: Metadata = {
  title: { absolute: "Status | DropBack" },
  description: "Whether the shop, the pool and the payouts work right now.",
};

const HEADLINES = {
  ok: "Everything works.",
  low: "Everything works, for now.",
  broken: "Something is not working.",
};
const WORDS: Record<State, string> = {
  ok: "Works",
  low: "Low",
  broken: "Not working",
  unknown: "Not known",
};

export default async function StatusPage() {
  await connection();
  return (
    <div className={styles.page}>
      <Suspense fallback={<Loading />}>
        <Checks />
      </Suspense>
    </div>
  );
}

async function Checks() {
  const { checkedAt, checks, state } = await getHealth();
  return (
    <>
      <AutoRefresh seconds={30} />
      <h1>{HEADLINES[state]}</h1>
      <p className={styles.lead}>
        Checked {formatMoment(checkedAt)}. This page looks again by itself.
      </p>
      <ul className={styles.status}>
        {checks.map((check) => (
          <li data-state={check.state} key={check.name}>
            <strong>{check.name}</strong>
            <span>{WORDS[check.state]}</span>
            <p>{check.text}</p>
          </li>
        ))}
      </ul>
      <p className={styles.small}>
        Your protections are on the Stellar test network, not on this site. If a
        part of ours stops, a payout can be late. If the price goes up again
        before we have checked it twice, there is no payout.
      </p>
    </>
  );
}

const Loading = () => (
  <>
    <h1>Looking…</h1>
    <p className={styles.lead} role="status">
      We are asking each part how it is.
    </p>
  </>
);
