import Link from "next/link";
import { formatUsd, formatUsdc } from "../../../lib/format.ts";
import { capCents, toStroops, WINDOW_DAYS } from "../../../lib/shop/rules.ts";
import type { Offer } from "../../../lib/shop/store.ts";
import {
  isOwnWallet,
  type ShopperWallet,
} from "../../../lib/wallet/wallet-kind.ts";
import { Icon } from "../../ui/icons.tsx";
import { MoreMoney } from "../../ui/more-money.tsx";
import { Price } from "../card.tsx";
import { NotCovered } from "../not-covered.tsx";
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
  covered: boolean;
  /** Whether this server has the accounts that a payment needs. */
  canPay: boolean;
  offers: Offer[];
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

  const back = offers.reduce(
    (sum, { priceCents }) => sum + capCents(priceCents),
    0,
  );
  const count = offers.length;

  return (
    <div className={`${styles.page} ${styles.checkout}`}>
      <ol aria-label="Your progress" className={styles.progress}>
        <li data-state="done">
          <Link href="/bag">
            <Icon name="check" size={16} />
            Bag
          </Link>
        </li>
        <li aria-current="step">
          <span>2</span>
          Pay
        </li>
        <li>
          <span>3</span>
          Protect
        </li>
      </ol>
      <div className={styles.pageTop}>
        <h1>Checkout</h1>
      </div>
      <div className={styles.checkoutGrid}>
        <div className={styles.sections}>
          <section className={styles.section}>
            <h2>
              <span className={styles.number}>1</span>
              How you pay
            </h2>
            <div className={styles.method}>
              <Icon name={isOwnWallet(wallet) ? "wallet" : "touch"} size={28} />
              <p>
                <strong>
                  {wallet
                    ? isOwnWallet(wallet)
                      ? "Your own Stellar wallet"
                      : "Your passkey wallet"
                    : "A passkey wallet, made for you"}
                </strong>
                {wallet
                  ? "You approve the payment in your wallet, in test money on the Stellar test network."
                  : `No card and no password: your fingerprint, face or screen lock approves the payment. We make the wallet as you pay and put ${formatUsd(starterCents)} of test money in it.`}
              </p>
              {wallet?.stroops !== undefined && (
                <span className={styles.balance}>
                  ${formatUsdc(wallet.stroops)}
                  <small>in your wallet</small>
                </span>
              )}
            </div>
          </section>
          <section className={styles.section}>
            <h2>
              <span className={styles.number}>2</span>
              Delivery
            </h2>
            <p className={styles.sectionText}>
              <Icon name="bag" size={22} />
              Not needed. The products are invented, so nothing is sent and we
              do not ask for your address.
            </p>
          </section>
          <section className={styles.section}>
            <h2>
              <span className={styles.number}>3</span>
              After you pay
            </h2>
            <p className={styles.sectionText}>
              <Icon name="shield" size={22} />
              {covered ? (
                `Your order page offers price protection for ${WINDOW_DAYS} days. It is free, and it takes one more touch of your fingerprint, face or screen lock.`
              ) : (
                <span>
                  <NotCovered />
                </span>
              )}
            </p>
          </section>
        </div>
        <section aria-label="Your order" className={styles.orderCard}>
          <h2>
            Your order
            <span>
              {count} {count === 1 ? "item" : "items"}
            </span>
          </h2>
          <ul className={styles.lines}>
            {offers.map((offer) => (
              <li key={offer.product.id}>
                <span
                  className={styles.linePhoto}
                  style={{ backgroundColor: offer.product.tone }}
                >
                  <Picture alt="" product={offer.product} sizes="64px" />
                </span>
                <span className={styles.lineText}>
                  <strong>{offer.product.name}</strong>
                  <span>{offer.product.brand}</span>
                </span>
                <Price offer={offer} />
              </li>
            ))}
          </ul>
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
          {covered && (
            <p className={styles.mayBack}>
              <Icon name="shield" size={20} />
              <span>
                If our price falls within {WINDOW_DAYS} days, up to{" "}
                <strong>{formatUsd(back)}</strong> comes back to you.
              </span>
            </p>
          )}
          <div className={styles.payArea}>{payment()}</div>
          <p className={styles.fine}>
            <Icon name="lock" size={16} />
            Test money with no value. The price is held for 15 minutes once you
            press pay, and every payment is public on Stellar's test network.
          </p>
        </section>
      </div>
    </div>
  );
}
