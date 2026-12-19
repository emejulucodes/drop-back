import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { visit } from "../../../../lib/page.ts";
import { CheckoutForm } from "../form.tsx";

export const metadata: Metadata = { title: "Checkout" };

/** "Buy now": one product, whatever is in the bag. */
export default async function CheckoutPage({
  params,
}: {
  params: Promise<{ product: string }>;
}) {
  const { store, sessionId } = await visit();
  const offer = await store.offer((await params).product, sessionId);
  if (!offer) notFound();
  return (
    <CheckoutForm covered={store.covers(offer.priceCents)} offers={[offer]} />
  );
}
