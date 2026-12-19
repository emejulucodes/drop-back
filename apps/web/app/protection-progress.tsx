import { formatTime, formatUsd } from "../lib/format.ts";
import {
  type Protection,
  type Reading,
  type Step,
  timeline,
} from "../lib/timeline.ts";
import { Countdown } from "./countdown.tsx";
import { ExplorerLink } from "./explorer-link.tsx";

const TITLES: Record<Step["name"], string> = {
  protected: "Protected",
  dropped: "Price dropped",
  first: "First lower price proven",
  waiting: "Waiting period",
  second: "Second lower price proven",
  paid: "Paid",
};
const NOW: Partial<Record<Step["name"], string>> = {
  dropped: "Watching the price; it has not dropped.",
  first: "Proving the new price.",
  second: "Reading the price again.",
  paid: "Sending the payout.",
};

/** What has happened to one protected purchase, and what comes next. */
export function ProtectionProgress({
  droppedAt,
  minGapSecs,
  protection,
  readings,
}: {
  /** By the store's clock. Nothing on the ledger depends on it. */
  droppedAt?: number;
  minGapSecs: number;
  protection: Protection;
  readings: Reading[];
}) {
  const { expiredTx } = protection;
  return (
    <>
      <ol className="timeline">
        {timeline(protection, readings, minGapSecs, droppedAt).map((step) => (
          <li className={step.state} key={step.name}>
            <strong>{TITLES[step.name]}</strong>{" "}
            <StepDetail ended={Boolean(expiredTx)} step={step} />
          </li>
        ))}
      </ol>
      {expiredTx && (
        <p>
          The protection period is over. <ExplorerLink id={expiredTx} />
        </p>
      )}
    </>
  );
}

function StepDetail({ ended, step }: { ended: boolean; step: Step }) {
  const { at, name, priceCents, state, tx } = step;
  if (state === "skipped") return <>did not happen</>;
  if (name === "waiting") {
    if (state === "next" || at === undefined) return null;
    if (state === "done" || ended) return <>{`ended ${formatTime(at)}`}</>;
    return <Countdown seconds={at - Math.floor(Date.now() / 1_000)} />;
  }
  if (state === "current") return <>{NOW[name]}</>;
  if (at === undefined) return null;
  return (
    <>
      {priceCents !== undefined && `${formatUsd(priceCents)}, `}
      {formatTime(at)} {tx ? <ExplorerLink id={tx} /> : "(store's own record)"}
    </>
  );
}
