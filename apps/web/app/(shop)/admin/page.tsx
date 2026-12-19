import type { Metadata } from "next";
import Link from "next/link";
import { formatUsd } from "../../../lib/format.ts";
import { visit } from "../../../lib/page.ts";
import { Price } from "../card.tsx";
import { Picture } from "../picture.tsx";
import styles from "../shop.module.css";

export const metadata: Metadata = { title: "Shop owner" };

export default async function AdminPage() {
  const { store, sessionId } = await visit();
  const started = (await store.orders(sessionId)).length > 0;
  const offers = await store.offers(sessionId);
  return (
    <div className={styles.page}>
      <div className={styles.pageTop}>
        <div>
          <h1>You also run this shop.</h1>
          <p className={styles.lead}>
            Lower a price and watch DropBack react. Prices change only in your
            copy of the shop; other visitors have their own.
          </p>
        </div>
        {!started && (
          <p>
            Your copy opens with your first order.{" "}
            <Link href="/shop?sort=price">Choose something small</Link>
          </p>
        )}
      </div>
      <ul className={`${styles.items} ${styles.ownerRows}`}>
        {offers.map((offer) => {
          const { product } = offer;
          const { id, lowPriceCents, name, tone } = product;
          const isLow = offer.priceCents <= lowPriceCents;
          return (
            <li key={id}>
              <span className={styles.thumb} style={{ backgroundColor: tone }}>
                <Picture alt="" product={product} sizes="72px" />
              </span>
              <span className={styles.itemText}>
                <Link href={`/products/${id}`}>{name}</Link>
                <Price offer={offer} />
              </span>
              {isLow && <span className={styles.state}>Price lowered</span>}
              {!isLow && started && (
                <form action={`/api/products/${id}/drop`} method="post">
                  <button className={styles.plain} type="submit">
                    <span className="spoken">{name}: </span>Lower to{" "}
                    {formatUsd(lowPriceCents)}
                  </button>
                </form>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
