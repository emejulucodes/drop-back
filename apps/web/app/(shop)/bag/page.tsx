import type { Metadata } from "next";
import Link from "next/link";
import { formatUsd } from "../../../lib/format.ts";
import { visit } from "../../../lib/page.ts";
import { Cards, Price, Suggested } from "../card.tsx";
import { Picture } from "../picture.tsx";
import styles from "../shop.module.css";

export const metadata: Metadata = { title: "Your bag" };

export default async function BagPage() {
  const { bag, sessionId, store } = await visit();
  const offers = await store.offers(sessionId);
  const items = offers.filter(({ product }) => bag.includes(product.id));
  const available = items.filter(({ stock }) => stock > 0);
  const total = available.reduce((sum, { priceCents }) => sum + priceCents, 0);
  if (items.length === 0) {
    return (
      <div className={styles.page}>
        <div className={styles.empty}>
          <h1>Your bag is empty.</h1>
          <p className={styles.lead}>
            It will keep what you choose for 30 days.
          </p>
          <Link className={styles.button} href="/shop">
            See everything we sell
          </Link>
        </div>
        <Cards
          offers={offers.filter((o) => o.priceCents < 1_000).slice(0, 4)}
        />
      </div>
    );
  }
  return (
    <div className={styles.page}>
      <div className={styles.pageTop}>
        <h1>Your bag</h1>
      </div>
      <div className={styles.split}>
        <ul className={styles.items}>
          {items.map((offer) => {
            const { product } = offer;
            return (
              <li key={product.id}>
                <span
                  className={styles.thumb}
                  style={{ backgroundColor: product.tone }}
                >
                  <Picture alt="" product={product} sizes="112px" />
                </span>
                <span className={styles.itemText}>
                  <Link href={`/products/${product.id}`}>{product.name}</Link>
                  <span>{offer.stock > 0 ? product.brand : "Sold out"}</span>
                </span>
                <span className={styles.itemEnd}>
                  <Price offer={offer} />
                  <form action="/api/bag" method="post">
                    <input name="remove" type="hidden" value={product.id} />
                    <button className={styles.textButton} type="submit">
                      Remove<span className="spoken"> {product.name}</span>
                    </button>
                  </form>
                </span>
              </li>
            );
          })}
        </ul>
        <section className={styles.summary}>
          <h2>Summary</h2>
          <p className={styles.sum}>
            <span>
              {available.length} {available.length === 1 ? "item" : "items"}
            </span>
            <span className={styles.amount}>{formatUsd(total)}</span>
          </p>
          <p className={styles.sum}>
            <span>Delivery</span>
            <span>None (demonstration)</span>
          </p>
          <p className={`${styles.sum} ${styles.total}`}>
            <span>Total</span>
            <span className={styles.amount}>{formatUsd(total)}</span>
          </p>
          {available.length > 0 ? (
            <Link className={styles.button} href="/checkout">
              Check out
            </Link>
          ) : (
            <p>Everything in your bag is sold out.</p>
          )}
        </section>
      </div>
      <Suggested not={bag} offers={offers} title="Room for one more?" />
    </div>
  );
}
