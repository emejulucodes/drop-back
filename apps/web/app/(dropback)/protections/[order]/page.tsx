import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { formatMoment, formatUsd, formatUsdc } from "../../../../lib/format.ts";
import {
  loadProtection,
  type ProtectionView,
} from "../../../../lib/protection-view.ts";
import { payoutCents, STROOPS_PER_CENT } from "../../../../lib/rules.ts";
import { gapNote } from "../../../../lib/version.ts";
import { AutoRefresh } from "../../../auto-refresh.tsx";
import { Curve, type Gap } from "../../../ui/curve.tsx";
import { Countdown } from "../../countdown.tsx";
import styles from "../../dropback.module.css";
import { OldNews } from "../../old-news.tsx";
import { ProgressLine } from "../../progress.tsx";
import { Proof } from "../../proof.tsx";

export const metadata: Metadata = {
  title: { absolute: "Your protection | DropBack" },
};

export default async function ProtectionPage({
  params,
}: {
  params: Promise<{ order: string }>;
}) {
  const view = await loadProtection((await params).order);
  if (!view) notFound();
  const { minGapSecs, order, product, protection } = view;
  const { expiredTx, payout } = protection;
  const open = !payout && !expiredTx;
  const name = product?.name ?? "Your purchase";
  const { next, now, when } = answers(view);
  const until = formatMoment(protection.expiresAt, true);
  return (
    <>
      {open && <AutoRefresh seconds={minGapSecs > 600 ? 15 : 3} />}
      <div className={styles.hero}>
        <p>{name}</p>
        <h1 aria-live="polite">{now}</h1>
        {!view.isFresh && <OldNews />}
        {payout && (
          <p className={styles.actions}>
            <Link
              className={styles.button}
              href={`/protections/${order.id}/receipt`}
            >
              See your payout receipt
            </Link>
          </p>
        )}
        <Curve
          {...money(view)}
          ended={Boolean(expiredTx)}
          paidCents={protection.pricePaidCents}
        />
      </div>
      {!payout && (
        <dl className={styles.answers}>
          <div>
            <dt>What happens next</dt>
            <dd>{next}</dd>
          </div>
          <div>
            <dt>When</dt>
            <dd>{when}</dd>
          </div>
        </dl>
      )}
      <section aria-label="Every step" className={styles.steps}>
        <ProgressLine minGapSecs={minGapSecs} steps={view.steps} />
      </section>
      {open &&
        product &&
        view.shopPriceCents > product.lowPriceCents &&
        view.shopPriceCents >= protection.pricePaidCents && (
          <form
            action={`/api/products/${product.id}/drop?order=${order.id}&protection`}
            className={styles.owner}
            method="post"
          >
            <p>
              <strong>Try it yourself.</strong> You also run this copy of the
              shop. Lower the price, and watch what happens here.
            </p>
            <button className={styles.button} type="submit">
              Lower the price to {formatUsd(product.lowPriceCents)}
            </button>
          </form>
        )}
      <div className={styles.columns}>
        <section>
          <h2>Your cover</h2>
          <dl className={styles.ledger}>
            <div>
              <dt>You paid</dt>
              <dd>{formatUsd(protection.pricePaidCents)}</dd>
            </div>
            <div>
              <dt>The most we can pay</dt>
              <dd>{formatUsd(protection.capCents)}</dd>
            </div>
            <div>
              <dt>{open ? "Covered until" : "Cover ended"}</dt>
              <dd>{payout ? formatMoment(payout.paidAt, true) : until}</dd>
            </div>
          </dl>
        </section>
        <section>
          <h2>How we decide</h2>
          <p>
            We pay when two separate checks both find a lower price. If they
            differ, we use the higher one. Each purchase is paid once.
          </p>
          <p>{gapNote(minGapSecs)}</p>
        </section>
      </div>
      <Proof view={view} />
    </>
  );
}

/** What the curve shows. The gap is solid only when the money has been sent. */
function money({
  current,
  first,
  protection,
  provenCents,
  shopPriceCents,
}: ProtectionView) {
  const { capCents, expiredTx, payout, pricePaidCents } = protection;
  const show = (gap: Gap, nowCents: number, cents: number, words: string) => ({
    gap,
    nowCents,
    amount: formatUsd(cents).replace(".00", ""),
    words,
  });
  if (payout) {
    const cents = Number(payout.stroops / STROOPS_PER_CENT);
    return show("paid", provenCents ?? shopPriceCents, cents, "sent to you");
  }
  if (expiredTx) {
    return show("open", pricePaidCents, capCents, "was set aside");
  }
  if (current === "dropped") {
    return show("open", pricePaidCents, capCents, "set aside for you");
  }
  const seen = first?.priceCents ?? shopPriceCents;
  const cents = payoutCents(pricePaidCents, seen);
  return show("unproven", seen, cents, "if both agree");
}

/** What is happening, what happens next, and when. */
function answers(view: ProtectionView): {
  now: string;
  next?: ReactNode;
  when?: ReactNode;
} {
  const { current, first, minGapSecs, protection, shopPriceCents } = view;
  const { expiredTx, payout, pricePaidCents } = protection;
  const until = formatMoment(protection.expiresAt, true);
  if (payout) {
    return {
      now: `The price fell to ${formatUsd(view.provenCents ?? shopPriceCents)}. We have sent you $${formatUsdc(payout.stroops)}.`,
    };
  }
  if (expiredTx) {
    return {
      now: "Your cover has ended. We found no lower price that we could prove twice.",
      next: "Nothing more. You do not need to do anything.",
      when: `It ended on ${until}.`,
    };
  }
  switch (current) {
    case "dropped":
      return {
        now: "The price has not fallen. We are watching it for you.",
        next: `If it falls, we check the new price twice and send you the difference, up to ${formatUsd(protection.capCents)}. You do not need to ask.`,
        when: `Any time until ${until}.`,
      };
    case "first":
      return {
        now:
          shopPriceCents < pricePaidCents
            ? `The shop now asks ${formatUsd(shopPriceCents)}. We are checking it.`
            : "We are checking a lower price.",
        next: "AI agents are reading the shop's page. Two of them must agree on the price.",
        when: "Usually within a few minutes.",
      };
    case "waiting":
      return {
        now: `Our first check found ${formatUsd(first?.priceCents ?? shopPriceCents)}.`,
        next: "We check once more, so that a short mistake in the shop does not count.",
        when: (
          <>
            The second check is{" "}
            <Countdown seconds={secondsUntil((first?.at ?? 0) + minGapSecs)} />.
          </>
        ),
      };
    default:
      return {
        now: "Both checks found a lower price. We are sending your money.",
        next: "The difference goes straight to your wallet.",
        when: "In a few seconds.",
      };
  }
}

const secondsUntil = (at: number) => at - Math.floor(Date.now() / 1_000);
