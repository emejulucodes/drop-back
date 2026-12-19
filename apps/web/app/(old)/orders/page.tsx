import Link from "next/link";
import { PRODUCTS } from "../../../lib/catalogue.ts";
import { formatUsd } from "../../../lib/format.ts";
import { visit } from "../../../lib/page.ts";

export default async function OrdersPage() {
  const { store, sessionId } = await visit();
  const orders = await store.orders(sessionId);
  return (
    <>
      <h1>My orders</h1>
      {orders.length === 0 && (
        <p>
          You have no orders yet. <Link href="/">See the products</Link>
        </p>
      )}
      <ul className="list">
        {orders.map((order) => (
          <li className="card row" key={order.id}>
            <Link href={`/orders/${order.id}`}>
              {PRODUCTS.find(({ id }) => id === order.product)?.name}
            </Link>
            <p className="price">{formatUsd(order.pricePaidCents)}</p>
          </li>
        ))}
      </ul>
    </>
  );
}
