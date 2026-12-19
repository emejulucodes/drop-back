import Link from "next/link";
import { notFound } from "next/navigation";
import { PRODUCTS } from "../../../../lib/catalogue.ts";
import {
  formatDuration,
  formatElapsed,
  formatUsd,
  formatUsdc,
} from "../../../../lib/format.ts";
import { visit } from "../../../../lib/page.ts";
import {
  getChain,
  getFeePayer,
  policyContractId,
} from "../../../../lib/server.ts";
import { AutoRefresh } from "../../../auto-refresh.tsx";
import { ExplorerLink } from "../../../explorer-link.tsx";
import { ProtectionProgress } from "../../../protection-progress.tsx";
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
  const droppedAt = (await store.drops([order], sessionId)).get(order.id);
  const { events, minGapSecs, token } = await getChain();
  await events.refresh();
  const protection = events.protection(order.id);
  const payout = protection?.payout;
  const isProtected = protection !== undefined;
  const product = PRODUCTS.find(({ id }) => id === order.product);
  return (
    <>
      {protection && !payout && !protection.expiredTx && (
        <AutoRefresh seconds={3} />
      )}
      <h1>Order placed: {product?.name}</h1>
      {payout && (
        <section className="card payout" role="status">
          <p className="amount">
            {formatUsdc(payout.stroops)} {token} paid to you
          </p>
          <p>
            {droppedAt !== undefined &&
              `${formatElapsed(Math.max(0, payout.paidAt - droppedAt))} after the price dropped. `}
            You did not have to ask. <ExplorerLink id={payout.tx} />
          </p>
        </section>
      )}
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
        {protection && (
          <>
            <p>
              The most you can get back is {formatUsd(protection.capCents)}.{" "}
              <Link href={`/protections/${order.id}`}>See how it is going</Link>
            </p>
            <ProtectionProgress
              droppedAt={droppedAt}
              minGapSecs={minGapSecs}
              protection={protection}
              readings={events.readings(protection.listingId)}
            />
            <p className="muted">
              The demo waits {formatDuration(minGapSecs)} between the two
              readings. The product rule is 24 hours.
            </p>
          </>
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
      {product && price > product.lowPriceCents && (
        <form
          action={`/api/products/${product.id}/drop?order=${order.id}`}
          method="post"
          style={{ marginTop: 16 }}
        >
          <p className="muted">
            In this demo you also play the store
            {isProtected ? "." : ". Protect the purchase first."}
          </p>
          <button className="button secondary" type="submit">
            Drop the price to {formatUsd(product.lowPriceCents)}
          </button>
        </form>
      )}
    </>
  );
}
