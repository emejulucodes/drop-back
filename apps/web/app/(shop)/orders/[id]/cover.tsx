import Link from "next/link";
import { formatMoment, formatUsd, formatUsdc } from "../../../../lib/format.ts";
import type { Order } from "../../../../lib/repository.ts";
import { capCents, WINDOW_DAYS } from "../../../../lib/rules.ts";
import type { Protection } from "../../../../lib/timeline.ts";
import { AutoRefresh } from "../../../auto-refresh.tsx";
import { Icon } from "../../../ui/icons.tsx";
import styles from "./cover.module.css";
import { Protect } from "./protect.tsx";

const DAY_SECS = 86_400;

interface Props {
  /** Whether this server can pay the network fees. */
  canPay: boolean;
  covered: boolean;
  /** Whether the pool can still promise a payout for this. */
  hasRoom: boolean;
  /** False if the Stellar network did not answer. */
  network: boolean;
  order: Order;
  /** Whether this shopper pays with their own Stellar wallet. */
  own: boolean;
  policyContractId: string;
  /** In the shop now. */
  priceCents: number;
  protection?: Protection;
}

/** DropBack's part of the order page: the offer, or what became of it. */
export function Cover(props: Props) {
  return (
    <section aria-label="Price protection" className={styles.cover}>
      <p className={styles.name}>
        <Icon name="shield" /> DropBack
      </p>
      {content(props)}
    </section>
  );
}

function content({
  canPay,
  covered,
  hasRoom,
  network,
  order,
  own,
  policyContractId,
  priceCents,
  protection,
}: Props) {
  if (protection?.payout) {
    return (
      <>
        <h2>We sent you ${formatUsdc(protection.payout.stroops)}.</h2>
        <p>The price fell after you bought. You did not have to ask.</p>
        <Link
          className={styles.button}
          href={`/protections/${order.id}/receipt`}
        >
          See your payout
        </Link>
      </>
    );
  }
  if (protection) {
    const until = formatMoment(protection.expiresAt, true);
    return (
      <>
        <AutoRefresh seconds={4} />
        <h2>
          {protection.expiredTx ? "Your cover has ended." : "You are covered."}
        </h2>
        <p>
          {protection.expiredTx
            ? "We found no lower price that we could prove twice."
            : `If the price falls before ${until}, we send you up to ${formatUsd(protection.capCents)}.`}
        </p>
        <Link className={styles.button} href={`/protections/${order.id}`}>
          {priceCents < order.pricePaidCents
            ? "The price fell. Follow it live"
            : "See your protection"}
        </Link>
      </>
    );
  }
  if (!network) {
    return (
      <>
        <h2>We cannot reach the network.</h2>
        <p>
          Your order is safe, and any protection is too. Open this page again in
          a minute.
        </p>
      </>
    );
  }
  if (priceCents < order.pricePaidCents) {
    return (
      <>
        <h2>This price has already fallen.</h2>
        <p>A purchase can be protected only before its price falls.</p>
      </>
    );
  }
  if (!covered || !canPay) {
    return (
      <>
        <h2>Not available for this order.</h2>
        <p>
          {canPay
            ? "DropBack has a small pool of test money, so it covers only low prices for now."
            : "This shop has no account to pay the network fees (RELAYER_SECRET)."}
        </p>
      </>
    );
  }
  if (!hasRoom) {
    return (
      <>
        <h2>The pool is full right now.</h2>
        <p>
          It has promised other shoppers as much as it safely can. Room comes
          back when their cover ends or the shop adds money. You can still
          protect this later, as long as its price has not fallen.{" "}
          <Link href="/pool">See the pool</Link>
        </p>
      </>
    );
  }
  return (
    <>
      <h2>Cheaper later? Get the difference.</h2>
      <dl className={styles.facts}>
        <div>
          <dt>You paid</dt>
          <dd>{formatUsd(order.pricePaidCents)}</dd>
        </div>
        <div>
          <dt>The most we can pay</dt>
          <dd>{formatUsd(capCents(order.pricePaidCents))}</dd>
        </div>
        <div>
          <dt>Covered until</dt>
          <dd>
            {formatMoment(
              Math.floor(Date.now() / 1_000) + WINDOW_DAYS * DAY_SECS,
              true,
            )}
          </dd>
        </div>
      </dl>
      <p className={styles.limits}>
        We pay once, after two checks agree that this shop's own price is lower.
        Other shops do not count. <Link href="/rules">All limits</Link>
      </p>
      <Protect
        kinds={own ? ["own", "passkey"] : ["passkey", "own"]}
        orderId={order.id}
        policyContractId={policyContractId}
      />
    </>
  );
}
