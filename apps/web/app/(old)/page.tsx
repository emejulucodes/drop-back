import Link from "next/link";
import { visit } from "../../lib/page.ts";
import { Price } from "../price.tsx";

export default async function ProductsPage() {
  const { store, sessionId } = await visit();
  const offers = await store.offers(sessionId);
  return (
    <>
      <h1>If the price drops, you get the difference back</h1>
      <p className="muted">
        Buy something, protect it, and DropBack pays you in USDC if the price
        falls within 30 days.
      </p>
      <ul className="grid">
        {offers.map((offer) => (
          <li className="card" key={offer.product.id}>
            <h2>
              <Link href={`/products/${offer.product.id}`}>
                {offer.product.name}
              </Link>
            </h2>
            <p className="muted">{offer.product.description}</p>
            <Price offer={offer} />
          </li>
        ))}
      </ul>
    </>
  );
}
