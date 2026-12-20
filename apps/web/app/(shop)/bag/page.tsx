import type { Metadata } from "next";
import Link from "next/link";
import { formatUsd } from "../../../lib/format.ts";
import { visit } from "../../../lib/page.ts";
import { FEW_LEFT } from "../../../lib/shop/browse.ts";
import { capCents, WINDOW_DAYS } from "../../../lib/shop/rules.ts";
import { Icon } from "../../ui/icons.tsx";
import { Cards, Price, Suggested } from "../card.tsx";
import { Picture } from "../picture.tsx";
import { Progress } from "../progress.tsx";
import styles from "../shop.module.css";

export const metadata: Metadata = { title: "Your bag" };

export default async function BagPage() {
  const { bag, sessionId, store } = await visit();
  const offers = await store.offers(sessionId);
  const items = offers.filter(({ product }) => bag.includes(product.id));
  const available = items.filter(({ stock }) => stock > 0);
  const total = available.reduce((sum, { priceCents }) => sum + priceCents, 0);
  const covered = available.filter(({ priceCents }) =>
    store.covers(priceCents),
  );
  const back = covered.reduce(
    (sum, { priceCents }) => sum + capCents(priceCents),
    0,
  );
  if (items.length === 0) {
    return (
      <div className={styles.page}>
        <div className={styles.emptyBag}>
          <span className={styles.emptyIcon}>
            <Icon name="bag" size={36} />
          </span>
          <h1>Your bag is empty.</h1>
          <p className={styles.lead}>
            Whatever you add stays here for 30 days, on this device.
          </p>
          <div className={styles.emptyActions}>
            <Link className={styles.button} href="/shop">
              See everything we sell
            </Link>
            <Link className={styles.plain} href="/shop?price=under-10">
              Things under $10
            </Link>
          </div>
        </div>
        <section className={styles.suggested}>
          <h2>Small things, under $10.</h2>
          <Cards
            offers={offers
              .filter((o) => o.priceCents < 1_000 && o.stock > 0)
              .slice(0, 4)}
          />
        </section>
      </div>
    );
  }
  return (
    <div className={`${styles.page} ${styles.checkout} ${styles.bagPage}`}>
      <Progress step={1} />
      <div className={styles.pageTop}>
        <h1>Your bag</h1>
      </div>
      <div className={styles.checkoutGrid}>
        <ul className={styles.bagItems}>
          {items.map((offer) => {
            const { product, stock } = offer;
            const state =
              stock === 0 ? "out" : stock <= FEW_LEFT ? "few" : "in";
            return (
              <li data-gone={stock === 0 ? "" : undefined} key={product.id}>
                <Link
                  aria-hidden="true"
                  className={styles.bagPhoto}
                  href={`/products/${product.id}`}
                  style={{ backgroundColor: product.tone }}
                  tabIndex={-1}
                >
                  <Picture alt="" product={product} sizes="120px" />
                </Link>
                <div className={styles.bagText}>
                  <p className={styles.bagBrand}>{product.brand}</p>
                  <Link
                    className={styles.bagName}
                    href={`/products/${product.id}`}
                  >
                    {product.name}
                  </Link>
                  <p className={styles.stock} data-state={state}>
                    {stock === 0
                      ? "Sold out"
                      : stock <= FEW_LEFT
                        ? `Only ${stock} left`
                        : "In stock"}
                  </p>
                  {stock > 0 && store.covers(offer.priceCents) && (
                    <p className={styles.bagCover}>
                      <Icon name="shield" size={16} />
                      Can be protected: up to{" "}
                      {formatUsd(capCents(offer.priceCents))} back
                    </p>
                  )}
                </div>
                <div className={styles.bagEnd}>
                  <Price offer={offer} />
                  <form action="/api/bag" method="post">
                    <input name="remove" type="hidden" value={product.id} />
                    <button className={styles.remove} type="submit">
                      <Icon name="close" size={16} />
                      Remove<span className="spoken"> {product.name}</span>
                    </button>
                  </form>
                </div>
              </li>
            );
          })}
        </ul>
        <section aria-label="Summary" className={styles.orderCard}>
          <h2>
            Summary
            <span>
              {available.length} {available.length === 1 ? "item" : "items"}
            </span>
          </h2>
          <dl className={styles.sums}>
            <div>
              <dt>Subtotal</dt>
              <dd>{formatUsd(total)}</dd>
            </div>
            <div>
              <dt>Delivery</dt>
              <dd>Not needed</dd>
            </div>
            <div className={styles.grand}>
              <dt>Total</dt>
              <dd className={styles.amount}>{formatUsd(total)}</dd>
            </div>
          </dl>
          {back > 0 && (
            <p className={styles.mayBack}>
              <Icon name="shield" size={20} />
              <span>
                If our prices fall within {WINDOW_DAYS} days, up to{" "}
                <strong>{formatUsd(back)}</strong> can come back to you.
              </span>
            </p>
          )}
          <div className={styles.payArea}>
            {available.length > 0 ? (
              <Link className={styles.button} href="/checkout">
                Check out
                <Icon name="arrow" size={20} />
              </Link>
            ) : (
              <p>Everything in your bag is sold out.</p>
            )}
            <Link className={styles.keepShopping} href="/shop">
              Keep shopping
            </Link>
          </div>
          <p className={styles.fine}>
            <Icon name="lock" size={16} />
            You pay with test money with no value, and nothing is delivered.
            Your bag stays on this device for 30 days.
          </p>
        </section>
      </div>
      <Suggested not={bag} offers={offers} title="Room for one more?" />
    </div>
  );
}
