// Paying in the shop, over HTTP. Runs in the browser only.
import type { SavedWallet } from "./passkey.ts";
import { ShopperError } from "./shopper-error.ts";

const KEY = "halfwatt-checkout";
const POLL_MS = 2_000;
const POLLS = 45;
/** How long a payment may wait behind others before the shop begins with it. */
const LOST_POLLS = 15;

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

type Status = { status?: string; page?: string };

/** The page to show if this checkout is already paid. */
export async function checkoutStatus({ id }: Checkout) {
  const answer = await readStatus(fetch(`/api/checkout/${id}`));
  if (!answer) throw new Error("the checkout's status is unknown");
  return result(answer, id);
}

/** Pays, and returns the page to show. */
export async function sendPayment(
  { id }: Checkout,
  approval: string,
  wallet?: SavedWallet,
): Promise<string> {
  const answer = await readStatus(
    fetch(`/api/checkout/${id}`, {
      method: "POST",
      // The wallet's details let the passkey open these orders elsewhere.
      body: JSON.stringify({ approval, wallet }),
    }),
  );
  // Without an answer it may be paid, so ask until the shop knows.
  const page = await result(answer ?? { status: "pending" }, id, !answer);
  if (page) return page;
  throw new ShopperError(
    "The network did not accept the payment, so nothing was paid. Please try again.",
  );
}

/**
 * `undefined` if the connection broke, or something before the shop answered:
 * that says nothing about the payment.
 */
async function readStatus(
  request: Promise<Response>,
): Promise<Status | undefined> {
  try {
    const answer: Status = await (await request).json();
    return answer.status ? answer : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Waits for the end of a payment. `undefined` if nothing was paid and the
 * checkout is still open. After a lost answer the shop may not have begun with
 * the payment yet, so "refused" counts only if it stays like that.
 */
async function result(
  first: Status,
  id: string,
  wasLost = false,
): Promise<string | undefined> {
  let answer = first;
  for (let poll = 0; poll < POLLS; poll += 1) {
    const isOpen = wasLost && answer.status === "refused" && poll < LOST_POLLS;
    if (answer.status !== "pending" && !isOpen) break;
    await new Promise((resolve) => setTimeout(resolve, POLL_MS));
    answer = (await readStatus(fetch(`/api/checkout/${id}`))) ?? answer;
  }
  switch (answer.status) {
    case "paid":
      sessionStorage.removeItem(KEY);
      return answer.page;
    case "refused":
      return undefined;
    case "pending":
      throw new ShopperError(
        "Your payment may be on its way, but the network is slow. Wait a minute, then look under My orders. If it is not there, press the button again: you cannot pay twice.",
      );
    case "expired":
    case "not_found":
      sessionStorage.removeItem(KEY);
      throw new ShopperError(
        "This checkout was open for too long. Nothing was paid. Please try again.",
      );
    default:
      throw new Error(`the payment's status: ${answer.status}`);
  }
}
