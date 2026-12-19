import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { findProduct, productName } from "../../../../lib/catalogue.ts";
import { formatMoment, formatUsd } from "../../../../lib/format.ts";
import { visit } from "../../../../lib/page.ts";
import { readProtections } from "../../../../lib/protection-view.ts";
import { getFeePayer, policyContractId } from "../../../../lib/server.ts";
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
  const protections = await readProtections([order]);
  const protection = protections?.get(order.id);
  const product = findProduct(order.product);
  const name = productName(order.product);
  return (
    <div className={styles.page}>
      <div className={styles.ordered}>
        <div>
          <h1>Thank you. Your {name} is ordered.</h1>
          <dl className={styles.rows}>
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
              <dd>{formatUsd(order.pricePaidCents)} (simulated)</dd>
            </div>
            <div>
              <dt>Price now</dt>
              <dd>{formatUsd(price)}</dd>
            </div>
          </dl>
          <p>
            <Link className={styles.link} href="/orders">
              All my orders
            </Link>
          </p>
        </div>
        <Cover
          canPay={getFeePayer() !== undefined}
          covered={store.covers(order.pricePaidCents)}
          network={protections !== undefined}
          order={order}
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
