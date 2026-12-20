// Paying in the shop, over HTTP. Runs in the browser only.
import type { SavedWallet } from "./passkey.ts";
import { ShopperError } from "./shopper-error.ts";

const KEY = "halfwatt-checkout";
const POLL_MS = 2_000;
const POLLS = 45;

export interface Checkout {
  id: string;
  products: string[];
  totalCents: number;
  /** `stroops` is text, because JSON has no big numbers. */
  pay: { token: string; to: string; stroops: string };
}

/**
 * Returns the last checkout if it was for the same thing, so that nobody pays
 * twice after a lost answer. It is forgotten once it is paid.
 */
export async function openCheckout(
  products: string[],
  totalCents: number,
): Promise<Checkout> {
  const last = savedCheckout();
  if (
    last?.totalCents === totalCents &&
    last.products.join() === products.join()
  ) {
    return last;
  }
  const response = await fetch("/api/checkout", {
    method: "POST",
    body: JSON.stringify({ products }),
  });
  if (response.status === 409) {
    throw new ShopperError(
      "This has just sold out. Nothing was paid. Please load the page again.",
    );
  }
  if (!response.ok) throw new Error(`no checkout: ${response.status}`);
  const { id, pay, total_cents } = await response.json();
  if (total_cents !== totalCents) {
    throw new ShopperError(
      "The price has changed since you opened this page. Nothing was paid. Please load the page again.",
    );
  }
  const checkout = { id, products, totalCents, pay };
  sessionStorage.setItem(KEY, JSON.stringify(checkout));
  return checkout;
}

function savedCheckout(): Checkout | undefined {
  const text = sessionStorage.getItem(KEY);
  return text ? JSON.parse(text) : undefined;
}

/** The page to show if this checkout is already paid. */
export async function checkoutStatus({ id }: Checkout) {
  return result(await fetch(`/api/checkout/${id}`), id);
}

/** Pays, and returns the page to show. */
export async function sendPayment(
  { id }: Checkout,
  approval: string,
  wallet?: SavedWallet,
): Promise<string> {
  const response = await fetch(`/api/checkout/${id}`, {
    method: "POST",
    // The wallet's details let the passkey open these orders elsewhere.
    body: JSON.stringify({ approval, wallet }),
  });
  const page = await result(response, id);
  if (page) return page;
  throw new ShopperError(
    "The network did not accept the payment, so nothing was paid. Please try again.",
  );
}

/** `undefined` if nothing was paid and the checkout is still open. */
async function result(
  response: Response,
  id: string,
): Promise<string | undefined> {
  let answer = await response.json();
  for (let poll = 0; answer.status === "pending" && poll < POLLS; poll += 1) {
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    answer = await (await fetch(`/api/checkout/${id}`)).json();
  }
  switch (answer.status) {
    case "paid":
      sessionStorage.removeItem(KEY);
      return answer.page;
    case "refused":
      return undefined;
    case "pending":
      throw new ShopperError(
        "Your payment is on its way, but the network is slow. Do not pay again. Your order will appear under My orders.",
      );
    case "expired":
    case "not_found":
      sessionStorage.removeItem(KEY);
      throw new ShopperError(
        "This checkout was open for too long. Nothing was paid. Please try again.",
      );
    default:
      throw new Error(`the payment's status: ${response.status}`);
  }
}
