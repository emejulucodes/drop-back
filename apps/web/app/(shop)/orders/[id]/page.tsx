import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatMoment, formatUsd, formatUsdc } from "../../../../lib/format.ts";
import { visit } from "../../../../lib/page.ts";
import {
  poolHasRoom,
  readProtections,
} from "../../../../lib/protection-view.ts";
import { getFeePayer, policyContractId } from "../../../../lib/server.ts";
import { findProduct, orderName } from "../../../../lib/shop/catalogue.ts";
import { COMMISSION_PERCENT } from "../../../../lib/shop/rules.ts";
import { isOwnWallet } from "../../../../lib/wallet/wallet-kind.ts";
import { ExplorerLink } from "../../../explorer-link.tsx";
import { Icon } from "../../../ui/icons.tsx";
import { Picture } from "../../picture.tsx";
import { Progress } from "../../progress.tsx";
import styles from "../../shop.module.css";
import { Cover } from "./cover.tsx";

export const metadata: Metadata = { title: "Your order" };

export default async function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { sessionId, store } = await visit();
  const order = await store.order((await params).id, sessionId);
  if (!order) notFound();
  const price = (await store.price(order.listingId)) ?? order.pricePaidCents;
  const addresses = await store.wallets(sessionId);
  const { found, isFresh } = await readProtections([order]);
  const protection = found.get(order.id);
  const product = findProduct(order.product);
  const name = orderName(order);
  const covered = store.covers(order.pricePaidCents);
  const fell = order.pricePaidCents - price;
  const back = protection?.payout?.stroops;
  return (
    <div className={`${styles.page} ${styles.checkout}`}>
      <Progress step={3} />
      <div className={styles.ordered}>
        <div className={styles.receiptSide}>
          <header className={styles.thanks}>
            <span className={styles.paidMark}>
              <Icon name="check" size={28} />
            </span>
            <div>
              <h1>Thank you. It is paid.</h1>
              <p>
                Order {order.id.slice(0, 8).toUpperCase()} ·{" "}
                {formatMoment(order.createdAt)}
              </p>
            </div>
          </header>
          <section aria-label="What you bought" className={styles.boughtCard}>
            {product && (
              <Link
                aria-hidden="true"
                className={styles.bagPhoto}
                href={`/products/${product.id}`}
                style={{ backgroundColor: product.tone }}
                tabIndex={-1}
              >
                <Picture alt="" product={product} sizes="120px" />
              </Link>
            )}
            <div className={styles.boughtText}>
              {product && <p className={styles.bagBrand}>{product.brand}</p>}
              <p className={styles.bagName}>{name}</p>
              <dl className={styles.sums}>
                <div>
                  <dt>You paid</dt>
                  <dd>
                    {formatUsd(order.pricePaidCents)}
                    {!order.tx && " (simulated, before payments were real)"}
                  </dd>
                </div>
                <div>
                  <dt>Our price now</dt>
                  <dd>{formatUsd(price)}</dd>
                </div>
              </dl>
              {fell > 0 && (
                <p className={styles.fell}>
                  The price fell by {formatUsd(fell)} since you bought it.
                </p>
              )}
            </div>
          </section>
          <section className={styles.next}>
            <h2>What happens next</h2>
            <ol>
              <li data-state="done">
                <span className={styles.nextMark}>
                  <Icon name="check" size={16} />
                </span>
                <p>
                  <strong>Paid</strong>
                  {order.tx
                    ? "Your payment is confirmed on the Stellar test network."
                    : "Paid before payments were real."}
                </p>
              </li>
              <li data-state={protection ? "done" : covered ? "now" : "off"}>
                <span className={styles.nextMark}>
                  {protection ? <Icon name="check" size={16} /> : "2"}
                </span>
                <p>
                  <strong>
                    {protection
                      ? "Protected"
                      : covered
                        ? "Protect it, free"
                        : "Not covered in this version"}
                  </strong>
                  {protection
                    ? `Until ${formatMoment(protection.expiresAt)}.`
                    : covered
                      ? "One touch, in the panel on this page. It costs you nothing."
                      : "This purchase is above what this version can protect."}
                </p>
              </li>
              <li
                data-state={
                  back !== undefined ? "done" : protection ? "now" : "off"
                }
              >
                <span className={styles.nextMark}>
                  {back !== undefined ? <Icon name="check" size={16} /> : "3"}
                </span>
                <p>
                  <strong>
                    {back !== undefined
                      ? `$${formatUsdc(back)} came back to you`
                      : "Money back if the price falls"}
                  </strong>
                  {back !== undefined
                    ? "Sent to your wallet after two separate checks agreed."
                    : "Two separate checks confirm a lower price, then the difference goes to your wallet on its own."}
                </p>
              </li>
            </ol>
          </section>
          {order.tx && (
            <section className={styles.record} data-payment>
              <h2>On the record</h2>
              <p>
                <Icon name="receipt" size={20} />
                <span>
                  Your payment, on the Stellar test network.{" "}
                  <ExplorerLink id={order.tx} />
                </span>
              </p>
              {order.commissionTx && (
                <p>
                  <Icon name="shield" size={20} />
                  <span>
                    {COMMISSION_PERCENT}% of it, sent to the pool that pays for
                    price drops. <ExplorerLink id={order.commissionTx} />
                  </span>
                </p>
              )}
            </section>
          )}
          <p className={styles.orderLinks}>
            <Link className={styles.link} href="/orders">
              All my orders
            </Link>
            <Link className={styles.link} href="/shop">
              Keep shopping
            </Link>
          </p>
        </div>
        <Cover
          canPay={getFeePayer() !== undefined}
          covered={covered}
          hasRoom={
            protection || !isFresh
              ? true
              : await poolHasRoom(order.pricePaidCents)
          }
          network={isFresh}
          order={order}
          own={addresses.length > 0 && isOwnWallet({ addresses })}
          policyContractId={policyContractId()}
          priceCents={price}
          protection={protection}
        />
      </div>
    </div>
  );
}
