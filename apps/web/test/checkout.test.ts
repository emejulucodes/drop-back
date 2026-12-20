import assert from "node:assert/strict";
import { beforeEach, mock, test } from "node:test";
import { checkoutStatus, sendPayment } from "../lib/wallet/checkout.ts";
import { ShopperError } from "../lib/wallet/shopper-error.ts";

const CHECKOUT = {
  id: "c",
  products: ["mug"],
  totalCents: 800,
  pay: { token: "", to: "", stroops: "0" },
};
const PAID = { status: "paid", page: "/orders/1" };
const asked: string[] = [];

/** The shop gives these answers. Text is a page from something in between. */
function shop(...answers: (object | string)[]) {
  mock.method(globalThis, "fetch", async (_: string, init?: RequestInit) => {
    asked.push(init?.method ?? "GET");
    const answer = answers.length > 1 ? answers.shift() : answers[0];
    if (answer === "broken") throw new TypeError("fetch failed");
    return typeof answer === "string"
      ? new Response(answer, { status: 504 })
      : Response.json(answer);
  });
}

beforeEach(() => {
  asked.length = 0;
  mock.restoreAll();
  mock.method(globalThis, "setTimeout", (go: () => void) => {
    queueMicrotask(go);
  });
  Object.assign(globalThis, { sessionStorage: { removeItem() {} } });
});

test("a payment whose answer was lost is found, and sent only once", async () => {
  for (const lost of ["broken", "<h1>504</h1>"]) {
    asked.length = 0;
    // "refused": the payment still waits behind others.
    shop(lost, { status: "refused" }, "broken", { status: "pending" }, PAID);
    assert.equal(await sendPayment(CHECKOUT, ""), "/orders/1");
    assert.deepEqual(asked, ["POST", "GET", "GET", "GET", "GET"]);
  }
});

test("a refused payment is not asked about again", async () => {
  shop({ status: "refused" });
  await assert.rejects(sendPayment(CHECKOUT, ""), /nothing was paid/);
  assert.deepEqual(asked, ["POST"]);
});

test("a payment that stays open never counts as unpaid", async () => {
  shop({ status: "pending" });
  await assert.rejects(sendPayment(CHECKOUT, ""), (error) => {
    assert(error instanceof ShopperError);
    assert.match(error.message, /cannot pay twice/);
    return true;
  });
});

test("nobody signs while the checkout's status is unknown", async () => {
  shop("broken");
  await assert.rejects(checkoutStatus(CHECKOUT), /unknown/);
  shop({ status: "refused" });
  assert.equal(await checkoutStatus(CHECKOUT), undefined);
});
