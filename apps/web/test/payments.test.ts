import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryRepository } from "../lib/data/memory-repository.ts";
import { Payments } from "../lib/payments/payments.ts";
import { CallRefused } from "../lib/payments/sender.ts";
import { FakeNetwork } from "./shop.ts";

const SESSION = "visitor";
const NOW = 1_900_000_000;

async function shop({ startersPerDay = 2 } = {}) {
  const repository = new MemoryRepository();
  const network = new FakeNetwork();
  const clock = { now: NOW };
  const payments = new Payments({
    repository,
    network,
    starterCents: 1_000,
    startersPerDay,
    now: () => clock.now,
  });
  await repository.createSession(SESSION, [
    { id: "mug-1", product: "mug", priceCents: 800, stock: 9 },
    { id: "cable-1", product: "cable", priceCents: 700, stock: 9 },
  ]);
  await repository.createPayment({
    id: "pay",
    sessionId: SESSION,
    createdAt: NOW,
    items: [
      { orderId: "a", listingId: "mug-1" },
      { orderId: "b", listingId: "cable-1" },
    ],
  });
  const orders = async () => (await repository.orders(SESSION)).length;
  const pay = () => payments.pay("pay", SESSION, "");
  return { clock, network, orders, pay, payments, repository };
}

test("orders exist only after the payment succeeded", async () => {
  const { network, orders, pay, repository } = await shop();
  assert.equal(await orders(), 0);
  assert.equal(await pay(), "paid");
  const [tx] = network.sent.keys();
  const all = await repository.orders(SESSION);
  assert.deepEqual(
    all.map((order) => [order.product, order.pricePaidCents, order.tx]).sort(),
    [
      ["cable", 700, tx],
      ["mug", 800, tx],
    ],
  );
});

test("an old checkout says so before the shopper signs", async () => {
  const { clock, network, pay, payments } = await shop();
  assert.equal(await payments.status("pay", SESSION), "refused");
  clock.now += 901;
  assert.equal(await payments.status("pay", SESSION), "expired");
  assert.equal(await pay(), "expired");
  assert.equal(network.sent.size, 0);
});

test("paying many times at once, and again later, pays once", async () => {
  const { network, orders, pay } = await shop();
  const answers = await Promise.all([pay(), pay(), pay()]);
  for (const answer of answers) assert.notEqual(answer, "refused");
  assert.equal(await pay(), "paid");
  assert.equal(network.sent.size, 1);
  assert.equal(await orders(), 2);
});

test("a payment that may still succeed blocks a second one", async () => {
  const { network, orders, pay, payments } = await shop();
  network.next = "pending";
  assert.equal(await pay(), "pending");
  assert.equal(await pay(), "pending");
  assert.equal(network.sent.size, 1);
  assert.equal(await orders(), 0);
  const [tx = ""] = network.sent.keys();
  network.sent.set(tx, "done");
  // The visitor comes back later, perhaps after the store was restarted.
  await payments.finishOpen(SESSION);
  assert.equal(await orders(), 2);
  assert.equal(await payments.status("pay", SESSION), "paid");
});

test("a failed payment makes no order and can be tried again", async () => {
  const { network, orders, pay } = await shop();
  network.next = "failed";
  assert.equal(await pay(), "refused");
  assert.equal(await orders(), 0);
  network.next = "done";
  assert.equal(await pay(), "paid");
  assert.equal(await orders(), 2);
});

test("a refused, old or foreign checkout is not paid", async () => {
  const { clock, network, pay, payments } = await shop();
  network.pay = () => Promise.reject(new CallRefused("no money"));
  assert.equal(await pay(), "refused");
  assert.equal(await payments.pay("pay", "stranger", ""), "not_found");
  assert.equal(await payments.status("other", SESSION), "not_found");
  clock.now = NOW + 901;
  assert.equal(await pay(), "expired");
});

test("a wallet gets its test money once, and a day has a limit", async () => {
  const { clock, network, payments } = await shop();
  const ask = async (wallet: string) => {
    await payments.welcome(wallet);
    return network.sent.size;
  };
  await Promise.all([ask("one"), ask("one"), ask("one")]);
  assert.equal(network.sent.size, 1);
  assert.equal(await ask("one"), 1);
  assert.equal(await ask("two"), 2);
  assert.equal(await ask("three"), 2, "the day's limit");
  clock.now += 86_400;
  assert.equal(await ask("three"), 3);
  assert.equal(await ask("one"), 3, "also not on another day");
});

test("a shopper can ask for more test money once a day", async () => {
  const { clock, network, payments } = await shop();
  await payments.welcome("one");
  assert.equal(await payments.topUp("one"), "too_soon");
  clock.now += 86_400;
  const answers = await Promise.all([
    payments.topUp("one"),
    payments.topUp("one"),
  ]);
  assert.equal(answers.filter((answer) => answer === "given").length, 1);
  assert.equal(network.sent.size, 2);
  assert.equal(await payments.topUp("two"), "given");
  assert.equal(await payments.topUp("three"), "none_left");
  clock.now += 86_400;
  network.next = "failed";
  assert.notEqual(await payments.topUp("one"), "given");
  network.next = "done";
  assert.equal(await payments.topUp("one"), "given", "the failed one is free");
});

test("test money that failed on the network is sent again", async () => {
  const { network, payments } = await shop();
  network.next = "pending";
  await payments.welcome("one");
  await payments.welcome("one");
  assert.equal(network.sent.size, 1, "it may still arrive");
  const [tx = ""] = network.sent.keys();
  network.sent.set(tx, "failed");
  network.next = "done";
  await payments.welcome("one");
  assert.equal(network.sent.size, 2);
});
