import Link from "next/link";
import { notFound } from "next/navigation";
import { visit } from "../../../lib/page.ts";
import { Price } from "../../price.tsx";

export default async function ProductPage({
  params,
}: {
  params: Promise<{ product: string }>;
}) {
  const { store, sessionId } = await visit();
  const offer = await store.offer((await params).product, sessionId);
  if (!offer) notFound();
  return (
    <div className="card">
      <h1>{offer.product.name}</h1>
      <p>{offer.product.description}</p>
      <Price offer={offer} />
      <Link className="button" href={`/checkout/${offer.product.id}`}>
        Buy now
      </Link>
    </div>
  );
}
