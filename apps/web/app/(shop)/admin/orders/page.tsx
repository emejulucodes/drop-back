import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formatMoment, formatUsd, formatUsdc } from "../../../../lib/format.ts";
import { isOwner, visit } from "../../../../lib/page.ts";
import { getRepository } from "../../../../lib/server.ts";
import { orderName } from "../../../../lib/shop/catalogue.ts";
import { COMMISSION_PERCENT } from "../../../../lib/shop/rules.ts";
import { ExplorerLink } from "../../../explorer-link.tsx";
import styles from "../../shop.module.css";
import own from "../admin.module.css";
import { Tabs } from "../tabs.tsx";

export const metadata: Metadata = { title: "Orders of your shop" };

const NEWEST = 50;

export default async function AdminOrdersPage({
  searchParams,
}: {
  searchParams: Promise<{ shop?: string }>;
}) {
  const isMain = (await searchParams).shop === "main";
  if (isMain && !(await isOwner())) redirect("/admin/orders");
  const { sessionId = "" } = await visit();
  const of = isMain ? undefined : sessionId;
  const repository = await getRepository();
  const [orders, sales, commissions] = await Promise.all([
    isMain
      ? repository.newestOrders(NEWEST)
      : repository
          .orders(sessionId)
          .then((all) => all.filter(({ tx }) => tx !== undefined)),
    repository.sales(of),
    repository.commissionTotals(of),
  ]);
  return (
    <div className={styles.page}>
      <div className={styles.pageTop}>
        <div>
          <h1>Orders</h1>
          <p className={styles.lead}>
            {isMain
              ? `The newest ${NEWEST} paid orders of all visitors.`
              : "What was sold in your copy of the shop. You are its only customer."}
          </p>
        </div>
      </div>
      <Tabs isMain={isMain} page="orders" />
      {orders.length === 0 ? (
        <div className={styles.empty}>
          <h2>Nothing sold yet.</h2>
          <p className={styles.lead}>
            Buy something in your shop, and its payment and commission appear
            here.
          </p>
          <Link className={styles.button} href="/shop?sort=price">
            Go to the shop
          </Link>
        </div>
      ) : (
        <>
          <dl className={own.totals}>
            <div>
              <dt>Paid orders</dt>
              <dd>{sales.orders}</dd>
            </div>
            <div>
              <dt>Received</dt>
              <dd>{formatUsd(sales.cents)}</dd>
            </div>
            <div>
              <dt>Commission sent ({COMMISSION_PERCENT}%)</dt>
              <dd>${formatUsdc(commissions.stroops)}</dd>
            </div>
          </dl>
          <ul className={`${styles.items} ${own.sold}`}>
            {orders.map((order) => (
              <li key={order.id}>
                <span className={styles.itemText}>
                  <strong>{orderName(order)}</strong>
                  <span>
                    {order.id.slice(0, 8).toUpperCase()},{" "}
                    {formatMoment(order.createdAt)}
                  </span>
                </span>
                <span className={styles.amount}>
                  {formatUsd(order.pricePaidCents)}
                </span>
                <span className={own.links}>
                  <span>
                    Payment: <ExplorerLink id={order.tx ?? ""} />
                  </span>
                  <span>
                    Commission:{" "}
                    {order.commissionTx ? (
                      <ExplorerLink id={order.commissionTx} />
                    ) : (
                      "on its way"
                    )}
                  </span>
                </span>
              </li>
            ))}
          </ul>
          <p>
            One payment can hold several orders. Then they share one payment and
            one commission.
          </p>
        </>
      )}
    </div>
  );
}
