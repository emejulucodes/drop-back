import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { MemoryRepository } from "../lib/memory-repository.ts";
import { PostgresRepository } from "../lib/postgres-repository.ts";
import type { StoreRepository } from "../lib/repository.ts";

// Every version must behave the same. PGlite is Postgres compiled to run in
// this process. CI sets TEST_DATABASE_URL to repeat the tests on a real server,
// where requests also run at the same time.
const versions: [string, () => Promise<StoreRepository>][] = [
  ["memory", async () => new MemoryRepository()],
  ["PGlite", async () => PostgresRepository.open(new PGlite())],
];
const url = process.env.TEST_DATABASE_URL;
if (url) {
  const pool = new pg.Pool({ connectionString: url });
  after(() => pool.end());
  versions.push(["Postgres server", async () => PostgresRepository.open(pool)]);
}

const id = () => randomUUID();
async function session(repository: StoreRepository) {
  const sessionId = id();
  const listing = { id: id(), product: "mug", priceCents: 800 };
  const other = { id: id(), product: "socks", priceCents: 500 };
  await repository.createSession(sessionId, [listing, other]);
  const order = (listingId = listing.id) =>
    repository.createOrder({
      id: id(),
      sessionId,
      listingId,
      createdAt: 1_800_000_000,
    });
  return { sessionId, listing, other, order };
}

for (const [name, open] of versions) {
  const ready = open();

  test(`${name}: a session has its own listings`, async () => {
    const repository = await ready;
    const a = await session(repository);
    const b = await session(repository);
    const sorted = (items: { product: string }[]) =>
      items.toSorted((x, y) => x.product.localeCompare(y.product));
    assert.deepEqual(sorted(await repository.listings(a.sessionId)), [
      a.listing,
      a.other,
    ]);
    assert.equal(await repository.price(b.listing.id), 800);
    assert.deepEqual(await repository.listings(id()), []);
    assert.equal(await repository.price(id()), undefined);
  });

  test(`${name}: a price only goes down, and only for its owner`, async () => {
    const repository = await ready;
    const a = await session(repository);
    const b = await session(repository);
    const drop = (sessionId: string, cents: number) =>
      repository.dropPrice(sessionId, a.listing.id, cents);
    assert.equal(await drop(b.sessionId, 640), false);
    assert.equal(await drop(a.sessionId, 800), false);
    assert.equal(await drop(a.sessionId, 900), false);
    assert.equal(await repository.price(a.listing.id), 800);
    assert.equal(await drop(a.sessionId, 640), true);
    assert.equal(await repository.price(a.listing.id), 640);
    assert.equal(await repository.price(a.other.id), 500);
    assert.equal(await repository.price(b.listing.id), 800);
  });

  test(`${name}: an order keeps the price at purchase`, async () => {
    const repository = await ready;
    const a = await session(repository);
    const order = await a.order();
    assert(order);
    assert.deepEqual(order, {
      id: order.id,
      sessionId: a.sessionId,
      listingId: a.listing.id,
      product: "mug",
      pricePaidCents: 800,
      createdAt: 1_800_000_000,
    });
    await repository.dropPrice(a.sessionId, a.listing.id, 640);
    assert.deepEqual(await repository.order(a.sessionId, order.id), order);
    assert.equal((await a.order())?.pricePaidCents, 640);
  });

  test(`${name}: orders are private to their session`, async () => {
    const repository = await ready;
    const a = await session(repository);
    const b = await session(repository);
    assert.equal(await a.order(b.listing.id), undefined);
    assert.equal(await a.order(id()), undefined);
    const order = await a.order();
    assert(order);
    assert.equal(await repository.order(b.sessionId, order.id), undefined);
    assert.deepEqual(await repository.orders(b.sessionId), []);
    assert.deepEqual(await repository.orders(a.sessionId), [order]);
    const newer = await a.order();
    assert.deepEqual(await repository.orders(a.sessionId), [newer, order]);
  });

  test(`${name}: only some orders per session get a receipt`, async () => {
    const repository = await ready;
    const a = await session(repository);
    const b = await session(repository);
    const orders = await Promise.all([1, 2, 3, 4, 5].map(() => a.order()));
    const allow = (sessionId: string, index: number) =>
      repository.allowReceipt(sessionId, orders[index]?.id ?? "", 3);
    assert.equal(await allow(b.sessionId, 0), false);
    const results = await Promise.all(
      [0, 0, 1, 2, 3, 4].map(async (i) => [i, await allow(a.sessionId, i)]),
    );
    const allowed = new Set(
      results.filter(([, yes]) => yes).map(([index]) => index),
    );
    assert.equal(allowed.size, 3, "three different orders");
    for (const index of [0, 1, 2, 3, 4]) {
      // The same order may ask again, for example after a receipt expired.
      assert.equal(await allow(a.sessionId, index), allowed.has(index));
    }
    const other = await b.order();
    assert(other);
    assert.equal(
      await repository.allowReceipt(b.sessionId, other.id, 3),
      true,
      "another session has its own limit",
    );
  });
}
