import { formatUsd } from "../../../lib/format.ts";
import { WINDOW_DAYS } from "../../../lib/rules.ts";
import type { Offer } from "../../../lib/store.ts";
import { Icon } from "../../ui/icons.tsx";
import { Price } from "../card.tsx";
import { Picture } from "../picture.tsx";
import styles from "../shop.module.css";
import { PlaceOrder } from "./place-order.tsx";

/** SIMULATED: it asks for no address and no card, because it uses neither. */
export function CheckoutForm({
  covered,
  fromBag = false,
  offers,
}: {
  /** Whether every product can be protected. */
  covered: boolean;
  fromBag?: boolean;
  offers: Offer[];
}) {
  const total = offers.reduce((sum, { priceCents }) => sum + priceCents, 0);
  return (
    <div className={styles.page}>
      <div className={styles.pageTop}>
        <h1>Checkout</h1>
      </div>
      <form action="/api/orders" className={styles.split} method="post">
        <ul className={styles.steps}>
          <li>
            <Icon name="wallet" size={28} />
            <p>
              <strong>Payment</strong>
              Simulated checkout; no payment is taken. You will not be asked for
              a card.
            </p>
          </li>
          <li>
            <Icon name="bag" size={28} />
            <p>
              <strong>Delivery</strong>
              The products are invented, so nothing is sent and we do not need
              your address.
            </p>
          </li>
          <li>
            <Icon name="shield" size={28} />
            <p>
              <strong>Price protection</strong>
              {covered
                ? `On the next page you can protect your purchase for ${WINDOW_DAYS} days. It is free, and it takes one touch of your fingerprint, face or screen lock.`
                : "DropBack covers only low prices for now, so you may not be able to protect all of this."}
            </p>
          </li>
        </ul>
        <section className={styles.summary}>
          <h2>Your order</h2>
          <ul className={styles.items}>
            {offers.map((offer) => (
              <li key={offer.product.id}>
                <input name="product" type="hidden" value={offer.product.id} />
                <span
                  className={styles.thumb}
                  style={{
                    width: 60,
                    height: 60,
                    backgroundColor: offer.product.tone,
                  }}
                >
                  <Picture alt="" product={offer.product} sizes="60px" />
                </span>
                <span className={styles.itemText}>
                  <strong>{offer.product.name}</strong>
                </span>
                <Price offer={offer} />
              </li>
            ))}
          </ul>
          <p className={`${styles.sum} ${styles.total}`}>
            <span>Total</span>
            <span className={styles.amount}>{formatUsd(total)}</span>
          </p>
          {fromBag && <input name="bag" type="hidden" value="1" />}
          <PlaceOrder />
        </section>
      </form>
    </div>
  );
}
