import Link from "next/link";
import { notFound } from "next/navigation";
import { PRODUCTS } from "../../../lib/catalogue.ts";
import { formatUsd } from "../../../lib/format.ts";
import { visit } from "../../../lib/page.ts";
import {
  getChain,
  getFeePayer,
  policyContractId,
} from "../../../lib/server.ts";
import { Protect } from "./protect.tsx";

export default async function OrderPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { store, sessionId } = await visit();
  const order = await store.order((await params).id, sessionId);
  if (!order) notFound();
  const price = (await store.price(order.listingId)) ?? order.pricePaidCents;
  const { events } = await getChain();
  await events.refresh();
  const isProtected = events.protection(order.id) !== undefined;
  const product = PRODUCTS.find(({ id }) => id === order.product);
  return (
    <>
      <h1>Order placed: {product?.name}</h1>
      <div className="card">
        <div className="row">
          <p>You paid (simulated)</p>
          <p className="price">{formatUsd(order.pricePaidCents)}</p>
        </div>
        <div className="row">
          <p>Price now</p>
          <p className="price">{formatUsd(price)}</p>
        </div>
      </div>
      <div className="card" style={{ marginTop: 16 }}>
        <h2>Price protection</h2>
        {isProtected && (
          <p>
            This purchase is protected.{" "}
            <Link href="/protections">See my protections</Link>
          </p>
        )}
        {!isProtected && price < order.pricePaidCents && (
          <p>
            The price has already dropped, so this order can no longer be
            protected. Protect a purchase before its price falls.
          </p>
        )}
        {!isProtected && price >= order.pricePaidCents && (
          <>
            <p>
              If the price falls within 30 days, you get the difference back in
              USDC, up to 25% of what you paid.
            </p>
            {getFeePayer() ? (
              <Protect
                orderId={order.id}
                policyContractId={policyContractId()}
              />
            ) : (
              <p className="muted">
                Not available here: this store has no account to pay the network
                fees (RELAYER_SECRET).
              </p>
            )}
          </>
        )}
      </div>
      <p style={{ marginTop: 16 }}>
        <Link href="/admin">Change the price as the store</Link>
      </p>
    </>
  );
}
