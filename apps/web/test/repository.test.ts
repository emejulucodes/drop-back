import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { type Database, migrate } from "../lib/data/database.ts";
import { MemoryRepository } from "../lib/data/memory-repository.ts";
import { PostgresRepository } from "../lib/data/postgres-repository.ts";
import {
  type ShelfItem,
  SoldOut,
  type StoreRepository,
} from "../lib/data/repository.ts";
import type { Passkey } from "../lib/wallet/passkey.ts";
import { WALLET } from "./device.ts";
import { complete } from "./shop.ts";

// Every version must behave the same. PGlite is Postgres compiled to run in
// this process. CI sets TEST_DATABASE_URL to repeat the tests on a real server,
// where requests also run at the same time.
async function open(database: Database) {
  await migrate(database);
  return new PostgresRepository(database);
}
const versions: [string, () => Promise<StoreRepository>][] = [
  ["memory", async () => new MemoryRepository()],
  ["PGlite", async () => open(new PGlite())],
];
const url = process.env.TEST_DATABASE_URL;
if (url) {
  const pool = new pg.Pool({ connectionString: url });
  after(() => pool.end());
  versions.push(["Postgres server", async () => open(pool)]);
}

const id = () => randomUUID();
// Days far apart from any other test or earlier run on the same server.
let day = Math.floor(Math.random() * 1_000_000_000);
const nextDay = () => {
  day += 1;
  return day;
};
async function session(repository: StoreRepository) {
  const sessionId = id();
  const listing = { id: id(), product: "mug", priceCents: 800, stock: 9 };
  const other = { id: id(), product: "socks", priceCents: 500, stock: 9 };
  await repository.createSession(sessionId, [listing, other]);
  const order = (listingId = listing.id) =>
    repository
      .createPayment({
        id: id(),
        sessionId,
        createdAt: 1_800_000_000,
        items: [{ orderId: id(), listingId }],
      })
      .then((payment) => payment && complete(repository, payment));
  return { sessionId, listing, other, order };
}

for (const [name, start] of versions) {
  const ready = start();

  test(`${name}: a session gets a new product once`, async () => {
    const repository = await ready;
    const { sessionId } = await session(repository);
    const add = () =>
      repository.addListing(sessionId, {
        id: id(),
        product: "cable",
        priceCents: 700,
        stock: 9,
      });
    await Promise.all([add(), add(), add()]);
    const products = (await repository.listings(sessionId)).map(
      ({ product }) => product,
    );
    assert.deepEqual(products.sort(), ["cable", "mug", "socks"]);
  });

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
    assert.equal(await repository.productOf(b.listing.id), "mug");
    assert.equal(await repository.productOf(id()), undefined);
  });

  test(`${name}: a price only goes down, and only for its owner`, async () => {
    const repository = await ready;
    const a = await session(repository);
    const b = await session(repository);
    const drop = (sessionId: string, cents: number) =>
      repository.dropPrice(sessionId, a.listing.id, cents, 1_800_000_100);
    assert.equal(await drop(b.sessionId, 640), false);
    assert.equal(await drop(a.sessionId, 800), false);
    assert.equal(await drop(a.sessionId, 900), false);
    assert.equal(await repository.price(a.listing.id), 800);
    assert.equal(await drop(a.sessionId, 640), true);
    assert.equal(await repository.price(a.listing.id), 640);
    assert.equal(await drop(a.sessionId, 640), false);
    const times = async (sessionId: string) =>
      (await repository.listings(sessionId))
        .map(({ product, droppedAt }) => `${product} ${droppedAt}`)
        .sort();
    assert.deepEqual(await times(a.sessionId), [
      "mug 1800000100",
      "socks undefined",
    ]);
    assert.deepEqual(await times(b.sessionId), [
      "mug undefined",
      "socks undefined",
    ]);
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
      tx: order.tx,
    });
    assert(order.tx);
    await repository.dropPrice(a.sessionId, a.listing.id, 640, 1_800_000_100);
    assert.deepEqual(await repository.order(a.sessionId, order.id), order);
    assert.equal((await a.order())?.pricePaidCents, 640);
  });

  test(`${name}: one payment makes its orders once`, async () => {
    const repository = await ready;
    const { sessionId, listing, other } = await session(repository);
    const stranger = await session(repository);
    const open = (...listings: string[]) =>
      repository.createPayment({
        id: id(),
        sessionId,
        createdAt: 1_800_000_000,
        items: listings.map((listingId) => ({ orderId: id(), listingId })),
      });
    assert.equal(await open(), undefined);
    assert.equal(await open(listing.id, stranger.listing.id), undefined);
    const payment = await open(listing.id, other.id);
    assert(payment);
    assert.equal(payment.totalCents, 1_300);
    assert.deepEqual(
      payment.items.map(({ product, priceCents }) => [product, priceCents]),
      [
        ["mug", 800],
        ["socks", 500],
      ],
    );
    // A price that falls during the checkout does not change what was signed.
    await repository.dropPrice(sessionId, listing.id, 640, 1_800_000_001);
    assert.deepEqual(await repository.payment(sessionId, payment.id), payment);
    assert.equal(
      await repository.payment(stranger.sessionId, payment.id),
      undefined,
    );

    const [a, b, c] = [id(), id(), id()];
    const started = await Promise.all(
      [a, b, c].map((tx) => repository.startPayment(payment.id, tx, 9)),
    );
    assert.equal(started.filter(Boolean).length, 1);
    const waiting = await repository.sentPayments(sessionId);
    const tx = waiting[0]?.sent?.tx ?? "";
    assert.deepEqual(waiting, [{ ...payment, sent: { tx, validUntil: 9 } }]);
    await repository.finishPayment(payment.id, id(), 5);
    assert.deepEqual(await repository.orders(sessionId), [], "another tx");
    await repository.clearPayment(payment.id, tx);
    assert.deepEqual(await repository.sentPayments(sessionId), []);
    assert.equal(await repository.startPayment(payment.id, tx, 9), true);

    const finish = () => repository.finishPayment(payment.id, tx, 5);
    await Promise.all([finish(), finish(), finish()]);
    await repository.clearPayment(payment.id, tx);
    assert.equal(await repository.startPayment(payment.id, b, 9), false);
    const orders = await repository.orders(sessionId);
    assert.deepEqual(
      orders.map((order) => [order.product, order.pricePaidCents]).sort(),
      [
        ["mug", 800],
        ["socks", 500],
      ],
    );
    assert.deepEqual(await repository.payment(sessionId, payment.id), {
      ...payment,
      sent: { tx, validUntil: 9 },
      paidAt: 5,
    });
  });

  test(`${name}: an owner changes one shop only`, async () => {
    const repository = await ready;
    const { listing, order, other, sessionId } = await session(repository);
    const stranger = await session(repository);
    const own = async (product: string) =>
      (await repository.listings(sessionId)).find(
        (item) => item.product === product,
      );
    const edit = (item: Partial<ShelfItem>, at: number) =>
      repository.editListing(
        sessionId,
        { product: "mug", priceCents: 800, stock: 9, ...item },
        at,
      );
    const changed = { name: "Big mugs", hidden: true as const, stock: 3 };
    assert.equal(await edit({ ...changed, priceCents: 900 }, 5), true);
    assert.deepEqual(await own("mug"), {
      ...listing,
      ...changed,
      priceCents: 900,
    });
    assert.deepEqual(await own("socks"), other);
    assert.equal(await repository.price(stranger.listing.id), 800);
    assert.equal(await edit({ product: "yacht" }, 5), false);

    assert.equal((await order())?.name, "Big mugs");
    await edit({ priceCents: 700 }, 6);
    const { droppedAt, name: newName } = (await own("mug")) ?? {};
    assert.deepEqual([droppedAt, newName], [6, undefined]);
    await edit({ priceCents: 750 }, 7);
    assert.equal((await own("mug"))?.droppedAt, 6, "it went up, not down");
    const [bought] = await repository.orders(sessionId);
    assert.equal(bought?.name, "Big mugs", "an order keeps its name");
  });

  test(`${name}: one item is sold once, and a failure returns it`, async () => {
    const repository = await ready;
    const { listing, other, sessionId } = await session(repository);
    const stock = async () =>
      Object.fromEntries(
        (await repository.listings(sessionId)).map((item) => [
          item.product,
          item.stock,
        ]),
      );
    await repository.editListing(
      sessionId,
      { product: "mug", priceCents: 800, stock: 1 },
      5,
    );
    const open = async () => {
      const payment = await repository.createPayment({
        id: id(),
        sessionId,
        createdAt: 5,
        items: [
          { orderId: id(), listingId: other.id },
          { orderId: id(), listingId: listing.id },
        ],
      });
      assert(payment);
      return payment.id;
    };
    const [first, second, tx] = [await open(), await open(), id()];
    assert.equal(await repository.startPayment(first, tx, 9), true);
    assert.equal(await repository.startPayment(first, id(), 9), false);
    assert.deepEqual(await stock(), { mug: 0, socks: 8 });
    await assert.rejects(repository.startPayment(second, id(), 9), SoldOut);
    assert.deepEqual(await stock(), { mug: 0, socks: 8 }, "nothing is taken");
    assert.equal(
      (await repository.payment(sessionId, second))?.sent,
      undefined,
    );
    await repository.clearPayment(first, tx);
    await repository.clearPayment(first, tx);
    assert.deepEqual(await stock(), { mug: 1, socks: 9 });
    assert.equal(await repository.startPayment(second, id(), 9), true);
  });

  test(`${name}: the main shop's changes and sales`, async () => {
    const repository = await ready;
    const item = { product: id(), priceCents: 900, stock: 4 };
    const find = async () =>
      (await repository.mainShelf()).find((i) => i.product === item.product);
    await repository.editMainShelf({ ...item, name: "A", hidden: true });
    assert.deepEqual(await find(), { ...item, name: "A", hidden: true });
    await repository.editMainShelf(item);
    assert.deepEqual(await find(), item);

    const before = await repository.sales();
    const { order, sessionId } = await session(repository);
    const first = await order();
    const second = await order();
    const own = { orders: 2, cents: 1_600 };
    assert.deepEqual(await repository.sales(sessionId), own);
    assert.deepEqual(await repository.sales(), {
      orders: before.orders + 2,
      cents: before.cents + 1_600,
    });
    const newest = await repository.newestOrders(2);
    const ids = newest.map((o) => o.id).sort();
    assert.deepEqual(ids, [first?.id, second?.id].sort());
  });

  test(`${name}: a payment has one commission`, async () => {
    const repository = await ready;
    const { sessionId, order } = await session(repository);
    const before = await repository.commissionTotals();
    const paid = await order();
    assert(paid?.tx);
    const mine = async () =>
      (await repository.dueCommissions()).find(
        (payment) => payment.sessionId === sessionId,
      );
    const due = await mine();
    assert(due);
    const commission = { tx: id(), validUntil: 9, stroops: 4_000_000n };
    const start = () => repository.startCommission(due.id, commission);
    assert.equal(await start(), true);
    const another = { ...commission, tx: id() };
    assert.equal(await repository.startCommission(due.id, another), false);
    assert.deepEqual((await mine())?.commission, {
      ...commission,
      paid: false,
    });
    const read = () => repository.order(sessionId, paid.id);
    assert.deepEqual(await read(), paid, "not shown before it succeeded");
    await repository.clearCommission(due.id, "another");
    await repository.clearCommission(due.id, commission.tx);
    assert.equal((await mine())?.commission, undefined);

    assert.equal(await start(), true);
    await repository.finishCommission(due.id, commission.tx);
    await repository.finishCommission(due.id, commission.tx);
    await repository.clearCommission(due.id, commission.tx);
    assert.equal(await mine(), undefined);
    const commissionTx = commission.tx;
    assert.deepEqual(await read(), { ...paid, commissionTx });
    assert.deepEqual(await repository.orders(sessionId), [
      { ...paid, commissionTx },
    ]);
    const after = await repository.commissionTotals();
    assert.equal(after.count - before.count, 1);
    assert.equal(after.stroops - before.stroops, 4_000_000n);
  });

  test(`${name}: a wallet gets one starter`, async () => {
    const repository = await ready;
    const [wallet, day] = [id(), nextDay()];
    const starter = { wallet, day, tx: id(), validUntil: 9, confirmed: false };
    const add = (change: object, perDay = 2) =>
      repository.addStarter({ ...starter, tx: id(), ...change }, perDay);
    assert.equal(await repository.starter(wallet), undefined);
    assert.equal(await add({ tx: starter.tx }), true);
    assert.equal(await add({}), false, "once a day");
    assert.deepEqual(await repository.starter(wallet), starter);
    assert.equal(await add({ wallet: id() }, 1), false);
    assert.equal(await add({ wallet: id() }), true);
    await repository.confirmStarter(starter.tx);
    assert.equal((await repository.starter(wallet))?.confirmed, true);
    await repository.removeStarter("another");
    assert(await repository.starter(wallet));
    const later = id();
    assert.equal(await add({ tx: later, day: nextDay() }), true);
    assert.equal((await repository.starter(wallet))?.tx, later, "the newest");
    await repository.removeStarter(later);
    await repository.removeStarter(starter.tx);
    assert.equal(await repository.starter(wallet), undefined);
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

  const roomy = { perSession: 3, day: nextDay(), perDayCents: 1_000_000 };

  test(`${name}: only some orders per session get a receipt`, async () => {
    const repository = await ready;
    const a = await session(repository);
    const b = await session(repository);
    const orders = await Promise.all([1, 2, 3, 4, 5].map(() => a.order()));
    const allow = (sessionId: string, index: number) =>
      repository.allowReceipt(sessionId, orders[index]?.id ?? "", 200, roomy);
    assert.equal(await allow(b.sessionId, 0), "order_not_found");
    const results = await Promise.all(
      [0, 0, 1, 2, 3, 4].map(
        async (i) => [i, await allow(a.sessionId, i)] as const,
      ),
    );
    const allowed = new Set(
      results.filter(([, answer]) => answer === "allowed").map(([i]) => i),
    );
    assert.equal(allowed.size, 3, "three different orders");
    for (const [index, answer] of results) {
      const expected = allowed.has(index) ? "allowed" : "protection_limit";
      assert.equal(answer, expected);
    }
    for (const index of [0, 1, 2, 3, 4]) {
      // The same order may ask again, for example after a receipt expired.
      assert.equal(
        await allow(a.sessionId, index),
        allowed.has(index) ? "allowed" : "protection_limit",
      );
    }
    const other = await b.order();
    assert(other);
    assert.equal(
      await repository.allowReceipt(b.sessionId, other.id, 200, roomy),
      "allowed",
      "another session has its own limit",
    );
  });

  test(`${name}: a day's receipts promise at most the limit`, async () => {
    const repository = await ready;
    const sessions = await Promise.all(
      Array.from({ length: 8 }, () => session(repository)),
    );
    const limits = { perSession: 3, day: nextDay(), perDayCents: 1_000 };
    const asks = await Promise.all(
      sessions.map(async ({ sessionId, order }) => ({
        sessionId,
        orderId: (await order())?.id ?? "",
      })),
    );
    const ask = (
      { sessionId, orderId }: { sessionId: string; orderId: string },
      cents: number,
      day = limits.day,
    ) => repository.allowReceipt(sessionId, orderId, cents, { ...limits, day });

    // Different visitors, twice each, all at once: 4 x 240 fits, 5 x 240 not.
    const answers = await Promise.all(
      asks
        .flatMap((a) => [a, a])
        .map(async (a) => [a, await ask(a, 240)] as const),
    );
    const allowed = new Set(
      answers.filter(([, x]) => x === "allowed").map(([a]) => a),
    );
    assert.equal(allowed.size, 4);
    for (const [a, answer] of answers) {
      assert.equal(answer, allowed.has(a) ? "allowed" : "daily_limit");
    }
    for (const a of allowed) assert.equal(await ask(a, 240), "allowed");

    const waiting = asks.filter((a) => !allowed.has(a));
    const [first, second, third] = waiting;
    assert(first && second && third);
    assert.equal(await ask(first, 41), "daily_limit");
    assert.equal(await ask(first, 40), "allowed", "exactly the limit");
    assert.equal(await ask(second, 1), "daily_limit");
    const tomorrow = nextDay();
    assert.equal(await ask(second, 1_001, tomorrow), "daily_limit");
    assert.equal(await ask(second, 1_000, tomorrow), "allowed");
    assert.equal(await ask(third, 1, tomorrow), "daily_limit");
  });

  test(`${name}: a full session uses none of the day's limit`, async () => {
    const repository = await ready;
    const a = await session(repository);
    const b = await session(repository);
    const limits = { perSession: 1, day: nextDay(), perDayCents: 400 };
    const ask = async (visitor: typeof a) =>
      repository.allowReceipt(
        visitor.sessionId,
        (await visitor.order())?.id ?? "",
        200,
        limits,
      );
    assert.equal(await ask(a), "allowed");
    assert.equal(await ask(a), "protection_limit");
    assert.equal(await ask(b), "allowed");
  });

  const newPasskey = (): Passkey => ({
    credentialId: id(),
    publicKey: id(),
    wallet: WALLET,
  });

  test(`${name}: a passkey brings two visits together`, async () => {
    const repository = await ready;
    const first = await session(repository);
    const later = await session(repository);
    const passkey = newPasskey();
    const { sessionId } = first;
    assert.deepEqual(await repository.wallets(sessionId), []);
    assert.equal(await repository.linkPasskey(passkey, sessionId), sessionId);
    assert.deepEqual(await repository.wallets(sessionId), [WALLET.contractId]);
    assert.deepEqual(await repository.passkeys(passkey.credentialId), [
      passkey,
    ]);

    const orders = [await first.order(), await later.order()];
    const open = await repository.createPayment({
      id: id(),
      sessionId: later.sessionId,
      createdAt: 1_800_000_000,
      items: [{ orderId: id(), listingId: later.other.id }],
    });
    assert(open);
    const ask = async (owner: string, index: number) =>
      repository.allowReceipt(owner, orders[index]?.id ?? "", 200, roomy);
    assert.equal(await ask(first.sessionId, 0), "allowed");
    assert.equal(await ask(later.sessionId, 1), "allowed");

    assert.equal(
      await repository.linkPasskey(passkey, later.sessionId),
      sessionId,
    );
    const ids = (await repository.orders(sessionId)).map((order) => order.id);
    assert.deepEqual(ids.sort(), orders.map((order) => order?.id).sort());
    assert.deepEqual(await repository.orders(later.sessionId), []);
    assert(await repository.payment(sessionId, open.id), "an open checkout");
    assert.equal(await ask(sessionId, 0), "allowed");
    assert.equal(await ask(sessionId, 1), "allowed");
    // One of each product is for sale. The other still has its own price.
    const listings = await repository.listings(sessionId);
    const sold = listings.filter(({ retired }) => !retired);
    assert.deepEqual(
      sold.map(({ id }) => id).sort(),
      [first.listing.id, first.other.id].sort(),
    );
    assert.equal(listings.length, 4);
    assert.equal(
      await repository.dropPrice(sessionId, later.listing.id, 640, 9),
      true,
    );
    assert.equal(await repository.price(later.listing.id), 640);
    assert.equal(await repository.price(first.listing.id), 800);
  });

  test(`${name}: a passkey never takes another passkey's orders`, async () => {
    const repository = await ready;
    const a = await session(repository);
    const b = await session(repository);
    const ours = newPasskey();
    await repository.linkPasskey(ours, a.sessionId);
    await repository.linkPasskey(newPasskey(), b.sessionId);
    const order = await b.order();
    assert.equal(await repository.linkPasskey(ours, b.sessionId), a.sessionId);
    assert.deepEqual(await repository.orders(b.sessionId), [order]);
    assert.deepEqual(await repository.orders(a.sessionId), []);
    // A key with the same ID is another passkey.
    const copy = { ...newPasskey(), credentialId: ours.credentialId };
    const c = await session(repository);
    assert.equal(await repository.linkPasskey(copy, c.sessionId), c.sessionId);
    assert.equal((await repository.passkeys(ours.credentialId)).length, 2);
  });
}

test("Postgres: a database from before drop times keeps working", async () => {
  const database = new PGlite();
  await database.exec(`
    CREATE TABLE sessions (id text PRIMARY KEY);
    CREATE TABLE listings (
      id text PRIMARY KEY,
      session_id text NOT NULL REFERENCES sessions,
      product text NOT NULL,
      price_cents integer NOT NULL CHECK (price_cents > 0)
    );
    INSERT INTO sessions VALUES ('old');
    INSERT INTO listings VALUES ('mug-old', 'old', 'mug', 800);`);
  const repository = await open(database);
  const listing = { id: "mug-old", product: "mug", stock: 25 };
  assert.deepEqual(await repository.listings("old"), [
    { ...listing, priceCents: 800 },
  ]);
  assert.equal(await repository.dropPrice("old", "mug-old", 640, 5), true);
  assert.deepEqual(await repository.listings("old"), [
    { ...listing, priceCents: 640, droppedAt: 5 },
  ]);
  await open(database); // every later start
  assert.equal((await repository.listings("old"))[0]?.droppedAt, 5);
});
