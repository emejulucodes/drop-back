import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatMoment, formatUsd } from "../../../../lib/format.ts";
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
import { Picture } from "../../picture.tsx";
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
  return (
    <div className={styles.page}>
      <div className={styles.ordered}>
        <div>
          <h1>Thank you for your order.</h1>
          <dl className={styles.rows}>
            <div>
              <dt>Item</dt>
              <dd>{name}</dd>
            </div>
            <div>
              <dt>Order</dt>
              <dd>{order.id.slice(0, 8).toUpperCase()}</dd>
            </div>
            <div>
              <dt>Placed</dt>
              <dd>{formatMoment(order.createdAt)}</dd>
            </div>
            <div>
              <dt>You paid</dt>
              <dd>
                {formatUsd(order.pricePaidCents)}
                {!order.tx && " (simulated, before payments were real)"}
              </dd>
            </div>
            <div>
              <dt>Price now</dt>
              <dd>{formatUsd(price)}</dd>
            </div>
          </dl>
          {order.tx && (
            <details className={styles.proof} data-payment>
              <summary>See the proof</summary>
              <p>
                Your payment is on the Stellar test network.{" "}
                <ExplorerLink id={order.tx} />
              </p>
              {order.commissionTx && (
                <p>
                  We sent {COMMISSION_PERCENT}% of that payment to the pool that
                  pays for price drops. <ExplorerLink id={order.commissionTx} />
                </p>
              )}
            </details>
          )}
          <p>
            <Link className={styles.link} href="/orders">
              All my orders
            </Link>
          </p>
        </div>
        <Cover
          canPay={getFeePayer() !== undefined}
          covered={store.covers(order.pricePaidCents)}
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
      {product && (
        <div
          className={styles.orderPhoto}
          style={{ marginTop: 40, backgroundColor: product.tone }}
        >
          <Picture product={product} sizes="100vw" />
        </div>
      )}
    </div>
  );
}
