import type { Metadata } from "next";
import Link from "next/link";
import { formatMoment, formatUsd, formatUsdc } from "../../../lib/format.ts";
import type { Protection } from "../../../lib/network/timeline.ts";
import { visit } from "../../../lib/page.ts";
import { readProtections } from "../../../lib/protection-view.ts";
import { finishPayments } from "../../../lib/server.ts";
import { findProduct, orderName } from "../../../lib/shop/catalogue.ts";
import { readWallet } from "../../../lib/wallet/shopper-wallet.ts";
import { Icon } from "../../ui/icons.tsx";
import { Saved, SignIn } from "../../ui/passkey.tsx";
import { Beside } from "../beside.tsx";
import { Suggested } from "../card.tsx";
import { Picture } from "../picture.tsx";
import styles from "../shop.module.css";

export const metadata: Metadata = { title: "My orders" };

export default async function OrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ placed?: string }>;
}) {
  const { sessionId, store } = await visit();
  await finishPayments(sessionId);
  const orders = await store.orders(sessionId);
  const placed = (await searchParams).placed !== undefined;
  if (orders.length === 0) {
    return (
      <Beside>
        <h1>No orders yet.</h1>
        <p className={styles.lead}>
          What you buy appears here. Been here before? Sign in with what you
          paid with.
        </p>
        <Link className={styles.button} href="/shop">
          See everything we sell
        </Link>
        <div className={styles.below}>
          <SignIn className={styles.plain} />
        </div>
      </Beside>
    );
  }
  const offers = await store.offers(sessionId);
  const { found, isFresh } = await readProtections(orders);
  const payouts = orders.flatMap(
    (order) => found.get(order.id)?.payout?.stroops ?? [],
  );
  const back = payouts.reduce((sum, stroops) => sum + stroops, 0n);
  const spent = orders.reduce((sum, o) => sum + o.pricePaidCents, 0);
  const active = orders.filter((order) => {
    const protection = found.get(order.id);
    return protection && !protection.payout && !protection.expiredTx;
  }).length;
  return (
    <div className={styles.page}>
      <div className={styles.pageTop}>
        <div>
          <h1>{placed ? "Thank you. It is paid." : "My orders"}</h1>
          <p className={styles.lead}>
            {placed
              ? "Open each order to protect its price."
              : "Everything you bought from us, and what each one is doing now."}
          </p>
        </div>
      </div>
      <dl className={styles.orderStats}>
        <div>
          <dt>Orders</dt>
          <dd>{orders.length}</dd>
        </div>
        <div>
          <dt>Spent</dt>
          <dd>{formatUsd(spent)}</dd>
        </div>
        <div>
          <dt>Protected now</dt>
          <dd>{active}</dd>
        </div>
        <div data-paid={payouts.length > 0 ? "" : undefined}>
          <dt>Came back</dt>
          <dd>${formatUsdc(back)}</dd>
        </div>
      </dl>
      <ul className={styles.orderList}>
        {orders.map((order) => {
          const product = findProduct(order.product);
          return (
            <li key={order.id}>
              <Link className={styles.orderRow} href={`/orders/${order.id}`}>
                <span
                  className={styles.orderThumb}
                  style={{ backgroundColor: product?.tone ?? "#eeeeee" }}
                >
                  {product && <Picture alt="" product={product} sizes="96px" />}
                </span>
                <span className={styles.orderText}>
                  <span className={styles.orderName}>{orderName(order)}</span>
                  <span className={styles.orderMeta}>
                    {order.id.slice(0, 8).toUpperCase()} ·{" "}
                    {formatMoment(order.createdAt, true)}
                  </span>
                  <State
                    covered={store.covers(order.pricePaidCents)}
                    fresh={isFresh}
                    protection={found.get(order.id)}
                  />
                </span>
                <span className={styles.orderEnd}>
                  <span className={styles.amount}>
                    {formatUsd(order.pricePaidCents)}
                  </span>
                  <Icon name="arrow" size={20} />
                </span>
              </Link>
            </li>
          );
        })}
      </ul>
      {!isFresh && (
        <p role="status">
          We cannot reach the Stellar network, so a new protection or payout may
          be missing here. Your protections are safe.
        </p>
      )}
      <Saved wallet={await readWallet(store, sessionId)} />
      <Suggested
        not={orders.map(({ product }) => product)}
        offers={offers}
        title="Small things for next time."
      />
    </div>
  );
}

function State({
  covered,
  fresh,
  protection,
}: {
  covered: boolean;
  fresh: boolean;
  protection?: Protection;
}) {
  if (protection?.payout) {
    return (
      <span className={styles.orderState} data-state="paid">
        <Icon name="check" size={16} />${formatUsdc(protection.payout.stroops)}{" "}
        came back to you
      </span>
    );
  }
  if (protection) {
    return (
      <span
        className={styles.orderState}
        data-state={protection.expiredTx ? "ended" : "protected"}
      >
        <Icon name="shield" size={16} />
        {protection.expiredTx
          ? "Cover has ended"
          : `Protected until ${formatMoment(protection.expiresAt, true)}`}
      </span>
    );
  }
  if (!fresh) return null;
  if (!covered) {
    return (
      <span className={styles.orderState} data-state="ended">
        Not covered in this version
      </span>
    );
  }
  return (
    <span className={styles.orderState} data-state="open">
      <Icon name="shield" size={16} />
      Protect this price, free
    </span>
  );
}
