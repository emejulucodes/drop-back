import assert from "node:assert/strict";
import { test } from "node:test";
import { MemoryRepository } from "../lib/data/memory-repository.ts";
import { Commissions } from "../lib/payments/commissions.ts";
import { complete, FakeNetwork } from "./shop.ts";

const SESSION = "visitor";

async function shop() {
  const repository = new MemoryRepository();
  const network = new FakeNetwork();
  await repository.createSession(SESSION, [
    { id: "mug-1", product: "mug", priceCents: 800, stock: 9 },
  ]);
  const open = (id: string) =>
    repository.createPayment({
      id,
      sessionId: SESSION,
      createdAt: 5,
      items: [{ orderId: `order-${id}`, listingId: "mug-1" }],
    });
  const commissions = new Commissions(repository, network);
  return { commissions, network, open, repository };
}

test("every paid order sends 5% to the pool, once", async () => {
  const { commissions, network, open, repository } = await shop();
  await open("unpaid");
  await complete(repository, await open("a"));
  await complete(repository, await open("b"));
  await Promise.all([commissions.payDue(), commissions.payDue()]);
  await commissions.payDue();
  // $8.00 is 80,000,000 stroops.
  assert.deepEqual(network.contributed, [4_000_000n, 4_000_000n]);
  const order = await repository.order(SESSION, "order-a");
  assert(order?.commissionTx && network.sent.has(order.commissionTx));
  assert.deepEqual(await repository.commissionTotals(), {
    count: 2,
    stroops: 8_000_000n,
  });
});

test("a commission that may still arrive is not sent again", async () => {
  const { commissions, network, open, repository } = await shop();
  await complete(repository, await open("a"));
  network.next = "pending";
  await commissions.payDue();
  await commissions.payDue();
  assert.equal(network.sent.size, 1);
  assert.equal((await repository.commissionTotals()).count, 0);
  const [tx = ""] = network.sent.keys();
  // As after a restart: only the kept hash says what happened.
  network.sent.set(tx, "done");
  await commissions.payDue();
  assert.equal(network.sent.size, 1);
  assert.equal((await repository.commissionTotals()).count, 1);
});

test("a failed commission is sent again, and stops no other", async () => {
  const { commissions, network, open, repository } = await shop();
  await complete(repository, await open("a"));
  await complete(repository, await open("b"));
  network.next = "failed";
  await commissions.payDue();
  assert.equal(network.sent.size, 2);
  network.next = "done";
  await commissions.payDue();
  assert.equal(network.sent.size, 4);
  assert.equal((await repository.commissionTotals()).count, 2);
});
