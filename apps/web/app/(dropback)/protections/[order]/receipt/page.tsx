import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  formatMoment,
  formatUsd,
  formatUsdc,
} from "../../../../../lib/format.ts";
import { loadProtection } from "../../../../../lib/protection-view.ts";
import { Amount } from "../../../../ui/amount.tsx";
import { Label } from "../../../../ui/label.tsx";
import styles from "../../../dropback.module.css";
import { ProgressLine } from "../../../progress.tsx";
import { Proof } from "../../../proof.tsx";

export const metadata: Metadata = {
  title: { absolute: "Your payout | DropBack" },
};

const STROOPS_PER_CENT = 100_000n;

export default async function ReceiptPage({
  params,
}: {
  params: Promise<{ order: string }>;
}) {
  const view = await loadProtection((await params).order);
  const payout = view?.protection.payout;
  if (!view || !payout) notFound();
  const { droppedAt, order, product, protection, provenCents, token } = view;
  const { capCents, pricePaidCents } = protection;
  const paid = `$${formatUsdc(payout.stroops)}`;
  const name = product?.name ?? "purchase";
  const seconds =
    droppedAt === undefined ? undefined : payout.paidAt - droppedAt;
  return (
    <>
      <div className={styles.payout}>
        <h1>
          <span className={styles.sent}>We have sent you</span>
          <span className={styles.huge}>
            {/* Payouts are whole cents: the contract converts from cents. */}
            <Amount cents={Number(payout.stroops / STROOPS_PER_CENT)} />
          </span>
        </h1>
        <div className={styles.beside}>
          <Label
            name={name}
            newPriceCents={provenCents}
            paidCents={pricePaidCents}
            play
          />
        </div>
        <p className={styles.lead}>
          {provenCents !== undefined &&
            `The price of your ${name} fell to ${formatUsd(provenCents)}. `}
          {seconds !== undefined &&
            seconds >= 0 &&
            `The money reached your wallet ${duration(seconds)} after the price fell. `}
          You did not have to ask.
        </p>
      </div>
      <section aria-label="Every step" className={styles.steps}>
        <ProgressLine minGapSecs={view.minGapSecs} steps={view.steps} />
      </section>
      <div className={styles.columns}>
        <section>
          <h2>How we worked it out</h2>
          <dl className={styles.ledger}>
            <div>
              <dt>You paid</dt>
              <dd>{formatUsd(pricePaidCents)}</dd>
            </div>
            {provenCents !== undefined && (
              <>
                <div>
                  <dt>Lower price, checked twice</dt>
                  <dd>− {formatUsd(provenCents)}</dd>
                </div>
                <div>
                  <dt>Difference</dt>
                  <dd>{formatUsd(pricePaidCents - provenCents)}</dd>
                </div>
              </>
            )}
            <div>
              <dt>The most we could pay</dt>
              <dd>{formatUsd(capCents)}</dd>
            </div>
            <div className={styles.total}>
              <dt>Sent to you</dt>
              <dd>{paid}</dd>
            </div>
          </dl>
        </section>
        <section>
          <h2>About this money</h2>
          <p>
            It arrived on {formatMoment(payout.paidAt)} as{" "}
            {formatUsdc(payout.stroops)} {token}, in the wallet that your
            passkey opens. {token} is test money and has no value outside this
            demo.
          </p>
          <p>This purchase has now been paid, so its cover is finished.</p>
          <p>
            <Link href={`/protections/${order.id}`}>See how it went</Link>
          </p>
        </section>
      </div>
      <Proof view={view} />
    </>
  );
}

/** "1 minute 21 seconds". */
function duration(seconds: number): string {
  const part = (count: number, unit: string) =>
    count > 0 ? `${count} ${unit}${count === 1 ? "" : "s"}` : "";
  const hours = Math.floor(seconds / 3_600);
  const minutes = Math.floor((seconds % 3_600) / 60);
  return (
    [
      part(hours, "hour"),
      part(minutes, "minute"),
      hours === 0 ? part(seconds % 60, "second") : "",
    ]
      .filter(Boolean)
      .join(" ") || "less than a second"
  );
}
