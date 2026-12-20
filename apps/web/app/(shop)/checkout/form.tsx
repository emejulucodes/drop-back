import Link from "next/link";
import { formatUsd, formatUsdc } from "../../../lib/format.ts";
import { toStroops, WINDOW_DAYS } from "../../../lib/rules.ts";
import type { Offer } from "../../../lib/store.ts";
import { isOwnWallet, type ShopperWallet } from "../../../lib/wallet-kind.ts";
import { Icon } from "../../ui/icons.tsx";
import { MoreMoney } from "../../ui/more-money.tsx";
import { Price } from "../card.tsx";
import { Picture } from "../picture.tsx";
import styles from "../shop.module.css";
import { Pay } from "./pay.tsx";

/** The payment is real, in test money. SIMULATED: nothing is delivered. */
export function CheckoutForm({
  covered,
  canPay,
  offers,
  starterCents,
  wallet,
}: {
  /** Whether every product can be protected. */
  covered: boolean;
  /** Whether this server has the accounts that a payment needs. */
  canPay: boolean;
  offers: Offer[];
  /** The test money that a new wallet gets. */
  starterCents: number;
  wallet?: ShopperWallet;
}) {
  const total = offers.reduce((sum, { priceCents }) => sum + priceCents, 0);
  const isTooDear = wallet
    ? wallet.stroops !== undefined && wallet.stroops < toStroops(total)
    : total > starterCents;

  function payment() {
    if (!canPay) {
      return (
        <p>
          This shop cannot take payments: it has no accounts for them
          (RELAYER_SECRET and TILL_SECRET).
        </p>
      );
    }
    const products = offers.map(({ product }) => product.id);
    if (isTooDear) {
      return (
        <div data-too-dear>
          <p>
            {wallet
              ? `Your wallet holds $${formatUsdc(wallet.stroops ?? 0n)} of test money, so it cannot pay for this.`
              : `A new wallet gets ${formatUsd(starterCents)} of test money, so it cannot pay for this.`}
          </p>
          <Link className={styles.button} href="/shop">
            Choose something cheaper
          </Link>
          {wallet && <MoreMoney className={styles.otherWallet} />}
          <Pay
            isSecondary
            kinds={["own"]}
            products={products}
            totalCents={total}
          />
        </div>
      );
    }
    return (
      <Pay
        kinds={isOwnWallet(wallet) ? ["own", "passkey"] : ["passkey", "own"]}
        products={products}
        totalCents={total}
      />
    );
  }

  return (
    <div className={styles.page}>
      <div className={styles.pageTop}>
        <h1>Checkout</h1>
      </div>
      <div className={styles.split}>
        <ul className={styles.steps}>
          <li>
            <Icon name="wallet" size={28} />
            <p>
              <strong>Payment</strong>
              {wallet
                ? "You pay from your wallet, with test money on the Stellar test network. "
                : `You pay with test money on the Stellar test network, so no card is needed. We create your wallet now, unless you have one, and put ${formatUsd(starterCents)} in it. `}
              {wallet?.stroops !== undefined &&
                `It holds $${formatUsdc(wallet.stroops)}.`}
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
          {payment()}
        </section>
      </div>
    </div>
  );
}
