import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { visit } from "../../../lib/page.ts";
import { canTakePayments, starterCents } from "../../../lib/server.ts";
import { readWallet } from "../../../lib/shopper-wallet.ts";
import { CheckoutForm } from "./form.tsx";

export const metadata: Metadata = { title: "Checkout" };

/** Everything in the bag. */
export default async function BagCheckoutPage() {
  const { bag, sessionId, store } = await visit();
  const offers = (await store.offers(sessionId)).filter(
    ({ product, stock }) => stock > 0 && bag.includes(product.id),
  );
  if (offers.length === 0) redirect("/bag");
  const covered = offers.every(({ priceCents }) => store.covers(priceCents));
  return (
    <CheckoutForm
      canPay={canTakePayments()}
      covered={covered}
      offers={offers}
      starterCents={starterCents()}
      wallet={await readWallet(store, sessionId)}
    />
  );
}
