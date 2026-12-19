import Link from "next/link";
import { formatUsd } from "../../../lib/format.ts";
import { visit } from "../../../lib/page.ts";
import { Price } from "../../price.tsx";

export default async function AdminPage() {
  const { store, sessionId } = await visit();
  const started = (await store.orders(sessionId)).length > 0;
  const offers = started ? await store.offers(sessionId) : [];
  return (
    <>
      <h1>Store admin</h1>
      <p className="muted">
        In this demo you also play the store. Prices change only for you; other
        visitors have their own copies.
      </p>
      {!started && (
        <p>
          Place an order first, then come back to lower its price.{" "}
          <Link href="/">See the products</Link>
        </p>
      )}
      <ul className="list">
        {offers.map((offer) => {
          const { id, lowPriceCents, name } = offer.product;
          return (
            <li className="card row" key={id}>
              <div>
                <h2>{name}</h2>
                <Price offer={offer} />
              </div>
              {offer.priceCents > lowPriceCents ? (
                <form action={`/api/products/${id}/drop`} method="post">
                  <button className="button" type="submit">
                    Drop price to {formatUsd(lowPriceCents)}
                  </button>
                </form>
              ) : (
                <p className="muted">Price dropped</p>
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
