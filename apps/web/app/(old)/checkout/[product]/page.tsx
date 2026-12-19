import { notFound } from "next/navigation";
import { formatUsd } from "../../../../lib/format.ts";
import { visit } from "../../../../lib/page.ts";

export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ product: string }>;
}) {
  const { store, sessionId } = await visit();
  const offer = await store.offer((await params).product, sessionId);
  if (!offer) notFound();
  return (
    <form className="card" action="/api/orders" method="post">
      <h1>Checkout</h1>
      <div className="row">
        <p>{offer.product.name}</p>
        <p className="price">{formatUsd(offer.priceCents)}</p>
      </div>
      <p className="notice">Simulated checkout; no payment is taken.</p>
      <p>
        <input name="product" type="hidden" value={offer.product.id} />
      </p>
      <button className="button" type="submit">
        Place order
      </button>
    </form>
  );
}
