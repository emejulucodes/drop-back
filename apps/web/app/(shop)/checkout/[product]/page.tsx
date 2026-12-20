import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { visit } from "../../../../lib/page.ts";
import { canTakePayments, starterCents } from "../../../../lib/server.ts";
import { readWallet } from "../../../../lib/wallet/shopper-wallet.ts";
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
  if (offer.stock === 0) redirect(`/products/${offer.product.id}`);
  return (
    <CheckoutForm
      canPay={canTakePayments()}
      covered={store.covers(offer.priceCents)}
      offers={[offer]}
      starterCents={starterCents()}
      wallet={await readWallet(store, sessionId)}
    />
  );
}
