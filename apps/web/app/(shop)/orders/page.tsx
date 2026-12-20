import type { Metadata } from "next";
import Link from "next/link";
import { findProduct, productName } from "../../../lib/catalogue.ts";
import { formatMoment, formatUsd, formatUsdc } from "../../../lib/format.ts";
import { visit } from "../../../lib/page.ts";
import { readProtections } from "../../../lib/protection-view.ts";
import { finishPayments } from "../../../lib/server.ts";
import { readWallet } from "../../../lib/shopper-wallet.ts";
import type { Protection } from "../../../lib/timeline.ts";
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
          What you buy appears here. Been here before? Your passkey opens your
          orders again.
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
  const protections = await readProtections(orders);
  return (
    <div className={styles.page}>
      <div className={styles.pageTop}>
        <div>
          <h1>{placed ? "Thank you. It is paid." : "My orders"}</h1>
          <p className={styles.lead}>
            {placed
              ? "Open each order to protect its price."
              : "Everything you bought from us."}
          </p>
        </div>
      </div>
      <ul className={styles.items}>
        {orders.map((order) => {
          const product = findProduct(order.product);
          return (
            <li key={order.id}>
              <span
                className={styles.thumb}
                style={{ backgroundColor: product?.tone ?? "#eeeeee" }}
              >
                {product && <Picture alt="" product={product} sizes="112px" />}
              </span>
              <span className={styles.itemText}>
                <Link href={`/orders/${order.id}`}>
                  {productName(order.product)}
                </Link>
                <span>{formatMoment(order.createdAt, true)}</span>
                {protections && !protections.has(order.id) ? (
                  <Link href={`/orders/${order.id}`}>
                    <Icon name="shield" size={18} /> Protect this price
                  </Link>
                ) : (
                  <Cover protection={protections?.get(order.id)} />
                )}
              </span>
              <span className={styles.amount}>
                {formatUsd(order.pricePaidCents)}
              </span>
            </li>
          );
        })}
      </ul>
      {!protections && (
        <p role="status">
          We cannot reach the Stellar network, so we cannot show which orders
          are protected. Your protections are safe.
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

function Cover({ protection }: { protection?: Protection }) {
  if (!protection) return null;
  if (protection.payout) {
    return (
      <span className={`${styles.state} ${styles.paidState}`}>
        <Icon name="check" size={18} />${formatUsdc(protection.payout.stroops)}{" "}
        sent to you
      </span>
    );
  }
  return (
    <span className={styles.state}>
      <Icon name="shield" size={18} />
      {protection.expiredTx
        ? "Cover has ended"
        : `Protected until ${formatMoment(protection.expiresAt, true)}`}
    </span>
  );
}
