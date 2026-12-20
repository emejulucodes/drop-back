import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { formatMoment, formatUsd, formatUsdc } from "../../../lib/format.ts";
import type { Protection } from "../../../lib/network/timeline.ts";
import { visit } from "../../../lib/page.ts";
import { readEvents } from "../../../lib/protection-view.ts";
import { findProduct, orderName } from "../../../lib/shop/catalogue.ts";
import { gapNote } from "../../../lib/version.ts";
import { readWallet } from "../../../lib/wallet/shopper-wallet.ts";
import { AutoRefresh } from "../../auto-refresh.tsx";
import { PriceExample } from "../../ui/example.tsx";
import { Icon } from "../../ui/icons.tsx";
import { Saved, SignIn } from "../../ui/passkey.tsx";
import styles from "../dropback.module.css";
import { OldNews } from "../old-news.tsx";

export const metadata: Metadata = {
  title: { absolute: "My protections | DropBack" },
};

export default async function ProtectionsPage() {
  const { sessionId, store } = await visit();
  const orders = await store.orders(sessionId);
  const drops = await store.drops(orders, sessionId);
  const { events, isFresh, minGapSecs, token } = await readEvents();
  const items = orders.flatMap((order) => {
    const protection = events.protection(order.id);
    return protection ? [{ order, protection }] : [];
  });
  const isOpen = ({ payout, expiredTx }: Protection) => !payout && !expiredTx;
  const open = items.filter(({ protection }) => isOpen(protection));
  const back = items.reduce(
    (sum, { protection }) => sum + (protection.payout?.stroops ?? 0n),
    0n,
  );
  if (items.length === 0 && orders.length > 0 && !isFresh) {
    return (
      <div className={styles.page}>
        <AutoRefresh seconds={15} />
        <h1>My protections</h1>
        <OldNews />
      </div>
    );
  }
  if (items.length === 0) {
    return (
      <div className={styles.hero}>
        <h1>Nothing is protected yet.</h1>
        <p className={styles.lead}>
          {orders.length > 0
            ? "You have orders. Open one and protect it before its price falls."
            : "Buy something in the shop, then protect it from the order page."}
        </p>
        <div className={styles.actions}>
          <Link
            className={styles.button}
            href={orders.length > 0 ? "/orders" : "/shop?sort=price"}
          >
            {orders.length > 0 ? "See my orders" : "Go to the shop"}
          </Link>
          <SignIn className={styles.plain} />
        </div>
        <PriceExample />
      </div>
    );
  }
  return (
    <div className={styles.page}>
      {open.length > 0 && <AutoRefresh seconds={5} />}
      <h1>My protections</h1>
      {!isFresh && <OldNews />}
      <dl className={styles.totals}>
        <div>
          <dt>Sent to you</dt>
          <dd className={back > 0n ? styles.good : ""}>${formatUsdc(back)}</dd>
        </div>
        <div>
          <dt>Being watched</dt>
          <dd>{open.length}</dd>
        </div>
      </dl>
      <ul className={styles.list}>
        {items.map(({ order, protection }) => (
          <li data-protection key={order.id}>
            <Link href={`/protections/${order.id}`}>
              <Thumb product={order.product} />
              <span className={styles.listText}>
                <strong>{orderName(order)}</strong>
                <span>
                  You paid {formatUsd(protection.pricePaidCents)}. The most we
                  can pay is {formatUsd(protection.capCents)}.
                </span>
              </span>
              <State fell={drops.has(order.id)} protection={protection} />
              <Icon name="arrow" />
            </Link>
          </li>
        ))}
      </ul>
      <Saved wallet={await readWallet(store, sessionId)} />
      <p className={styles.small}>
        {gapNote(minGapSecs)} Payouts are in {token}
        {token === "tUSDC" && ", our own test money"}.{" "}
        <Link href="/rules">Rules and limits</Link>
      </p>
    </div>
  );
}

function Thumb({ product: id }: { product: string }) {
  const product = findProduct(id);
  const photo = product?.photos[0];
  return (
    <span className={styles.thumb} style={{ backgroundColor: product?.tone }}>
      {photo && (
        <Image
          alt=""
          fill
          sizes="88px"
          src={photo.src}
          style={{ objectPosition: photo.focus }}
        />
      )}
    </span>
  );
}

function State({
  fell,
  protection,
}: {
  fell: boolean;
  protection: Protection;
}) {
  const { expiresAt, expiredTx, payout } = protection;
  if (payout) {
    return (
      <span className={`${styles.state} ${styles.sentState}`}>
        <strong>${formatUsdc(payout.stroops)}</strong> sent to you
      </span>
    );
  }
  if (expiredTx)
    return <span className={styles.state}>Ended, nothing to pay</span>;
  if (fell) {
    return (
      <span className={`${styles.state} ${styles.hot}`}>
        <strong>Checking</strong> The price fell
      </span>
    );
  }
  return (
    <span className={`${styles.state} ${styles.watched}`}>
      <strong>Watching</strong> until {formatMoment(expiresAt, true)}
    </span>
  );
}
