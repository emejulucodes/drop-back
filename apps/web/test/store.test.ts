import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";
import { isListingId } from "@dropback/shared";
import { receiptDigest } from "@dropback/shared/signing";
import { Keypair } from "@stellar/stellar-sdk";
import { POST as changeBag } from "../app/api/bag/route.ts";
import { POST as receiptRoute } from "../app/api/orders/[id]/receipt/route.ts";
import { GET as priceRoute } from "../app/api/price/[listing_id]/route.ts";
import { POST as dropRoute } from "../app/api/products/[product]/drop/route.ts";
import { MemoryRepository } from "../lib/data/memory-repository.ts";
import { keepBooks } from "../lib/payments/bookkeeping.ts";
import { getStore, parseCoverLimit, parseDailyLimit } from "../lib/server.ts";
import { sessionFrom } from "../lib/session.ts";
import { bagFrom } from "../lib/shop/bag.ts";
import { PRODUCTS } from "../lib/shop/catalogue.ts";
import { payoutCents } from "../lib/shop/rules.ts";
import { Store } from "../lib/shop/store.ts";
import {
  buy,
  checkout,
  complete,
  cookieOf,
  pay,
  startFakeNetwork,
  TOKEN,
} from "./shop.ts";

const CONTRACT = "CA3EMXR6JOOTNP44T3OAJFMMMGKRRETDJKBLZP2RU3SIY4SDFAH54DU5";
const store = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(7));
process.env.STORE_SIGNING_SECRET = store.secret();
process.env.POLICY_CONTRACT_ID = CONTRACT;
process.env.DAILY_LIMIT_CENTS = "1000000";
const OWNER = store.publicKey();
const network = startFakeNetwork();

const form = (fields: Record<string, string>, cookie = "") => ({
  method: "POST",
  headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
  body: new URLSearchParams(fields).toString(),
});

/** One visitor, who keeps the cookie the store sets, as a browser would. */
class Visitor {
  cookie = "";
  setCookie = "";

  async buy(product = "mug") {
    const { cookie, opened, order, response } = await buy(
      [product],
      this.cookie,
    );
    this.setCookie = opened.headers.get("set-cookie") ?? "";
    this.cookie = cookie;
    return { page: (await response.json()).page, orderId: order.id };
  }

  async drop(product = "mug") {
    return (await this.dropFrom("", product)).status;
  }

  async dropFrom(query: string, product = "mug") {
    const response = await dropRoute(
      new Request(`http://localhost/${query}`, form({}, this.cookie)),
      { params: Promise.resolve({ product }) },
    );
    const { status, headers } = response;
    return { status, location: headers.get("location") };
  }

  async receipt(orderId: string, body: unknown = { owner: OWNER }) {
    const response = await receiptRoute(
      new Request("http://localhost/", {
        method: "POST",
        headers: { cookie: this.cookie },
        body: typeof body === "string" ? body : JSON.stringify(body),
      }),
      { params: Promise.resolve({ id: orderId }) },
    );
    return { status: response.status, body: await response.json() };
  }
}
const price = async (listing_id: string) => {
  const response = await priceRoute(new Request("http://localhost/"), {
    params: Promise.resolve({ listing_id }),
  });
  return response.json();
};

test("buying creates a private session and an order", async () => {
  const visitor = new Visitor();
  const { page, orderId } = await visitor.buy();
  assert.match(page, /^\/orders\/[0-9a-f]{64}$/);
  assert.match(visitor.setCookie, /HttpOnly/);
  assert.match(visitor.setCookie, /SameSite=Lax/);
  const first = visitor.cookie;
  visitor.setCookie = "";
  assert.notEqual((await visitor.buy()).orderId, orderId);
  assert.equal(visitor.setCookie, "", "the session is kept");
  assert.equal(visitor.cookie, first);
});

test("an unknown session cookie starts a new session", async () => {
  const visitor = new Visitor();
  visitor.cookie = `dropback_session=${"a".repeat(64)}`;
  await visitor.buy();
  assert.notEqual(visitor.cookie, `dropback_session=${"a".repeat(64)}`);
});

test("an unknown product cannot be bought or reduced", async () => {
  const visitor = new Visitor();
  const refused = await checkout(["yacht"]);
  assert.equal(refused.status, 404);
  assert.equal(cookieOf(refused), undefined);
  await visitor.buy();
  assert.equal(await visitor.drop("yacht"), 404);
  assert.equal(await new Visitor().drop(), 404, "no session yet");
});

test("the receipt is signed for exactly this order", async () => {
  const visitor = new Visitor();
  const { orderId } = await visitor.buy();
  const now = Math.floor(Date.now() / 1000);
  const { status, body } = await visitor.receipt(orderId);
  assert.equal(status, 200);
  const { receipt, store_signature } = body;
  assert.deepEqual(Object.keys(receipt).sort(), [
    "expires_at",
    "issued_at",
    "listing_id",
    "order_id",
    "owner",
    "price_paid_cents",
  ]);
  assert.equal(receipt.order_id, orderId);
  assert.equal(receipt.owner, OWNER);
  assert.equal(receipt.price_paid_cents, 800);
  assert.equal(isListingId(receipt.listing_id), true);
  assert.ok(Math.abs(receipt.issued_at - now) <= 1);
  assert.equal(receipt.expires_at - receipt.issued_at, 600);
  const digest = (pricePaidCents: bigint) =>
    receiptDigest(
      {
        networkPassphrase: "Test SDF Network ; September 2015",
        contractId: CONTRACT,
      },
      {
        orderId: Uint8Array.from(Buffer.from(orderId, "hex")),
        owner: OWNER,
        listingId: receipt.listing_id,
        pricePaidCents,
        issuedAt: BigInt(receipt.issued_at),
        expiresAt: BigInt(receipt.expires_at),
      },
    );
  const signature = Uint8Array.from(Buffer.from(store_signature, "hex"));
  assert.equal(store.verify(digest(800n), signature), true);
  assert.equal(store.verify(digest(801n), signature), false);
  assert.equal((await price(receipt.listing_id)).price_cents, 800);
});

test("a price drop changes one visitor's listing only", async () => {
  const [a, b] = [new Visitor(), new Visitor()];
  const [orderA, orderB] = [await a.buy(), await b.buy()];
  const listing = async (v: Visitor, id: string) =>
    (await v.receipt(id)).body.receipt.listing_id;
  const [idA, idB] = [
    await listing(a, orderA.orderId),
    await listing(b, orderB.orderId),
  ];
  assert.notEqual(idA, idB);
  assert.equal(await a.drop(), 303);
  assert.equal((await price(idA)).price_cents, 640);
  assert.equal((await price(idB)).price_cents, 800);
  assert.equal(await a.drop(), 303, "a second click does no harm");
  assert.equal((await price(idA)).price_cents, 640);
});

test("no receipt once the price is below the price paid", async () => {
  const visitor = new Visitor();
  const { orderId } = await visitor.buy();
  await visitor.drop();
  assert.deepEqual(await visitor.receipt(orderId), {
    status: 409,
    body: { error: "price_already_lower" },
  });
  const cheaper = await visitor.buy();
  const { status, body } = await visitor.receipt(cheaper.orderId);
  assert.equal(status, 200);
  assert.equal(body.receipt.price_paid_cents, 640);
});

test("a receipt is only for the session that placed the order", async () => {
  const visitor = new Visitor();
  const { orderId } = await visitor.buy();
  const stranger = new Visitor();
  const refused = { status: 404, body: { error: "order_not_found" } };
  assert.deepEqual(await stranger.receipt(orderId), refused);
  await stranger.buy();
  assert.deepEqual(await stranger.receipt(orderId), refused);
  assert.deepEqual(await visitor.receipt("ff".repeat(32)), refused);
  assert.deepEqual(await visitor.receipt("not-an-order"), refused);
});

test("a session gets at most three protections", async () => {
  const visitor = new Visitor();
  const orders = [];
  for (let i = 0; i < 4; i += 1) orders.push((await visitor.buy()).orderId);
  const [a = "", b = "", c = "", d = ""] = orders;
  for (const order of [a, b, c]) {
    assert.equal((await visitor.receipt(order)).status, 200);
  }
  assert.deepEqual(await visitor.receipt(d), {
    status: 429,
    body: { error: "protection_limit" },
  });
  assert.equal((await visitor.receipt(a)).status, 200, "asking again is fine");
});

test("a refused receipt does not use up a protection", async () => {
  const visitor = new Visitor();
  const early = [];
  for (let i = 0; i < 3; i += 1) early.push((await visitor.buy()).orderId);
  await visitor.drop();
  for (const order of early) {
    assert.equal((await visitor.receipt(order)).status, 409);
    assert.equal((await visitor.receipt(order, { owner: "x" })).status, 400);
  }
  for (let i = 0; i < 3; i += 1) {
    const { orderId } = await visitor.buy();
    assert.equal((await visitor.receipt(orderId)).status, 200);
  }
});

test("receipts stop at the daily limit, for every visitor", async () => {
  let time = 1_900_000_000;
  const repository = new MemoryRepository();
  const shop = new Store({
    repository,
    products: [...PRODUCTS],
    signer: store,
    domain: { networkPassphrase: "test", contractId: CONTRACT },
    dailyLimitCents: 599,
    now: () => time,
  });
  // Each mug can pay out 25% of $8.00, so a third does not fit.
  const ask = async () => {
    const order = await complete(repository, await shop.checkout(["mug"]));
    return shop.receipt(order.id, OWNER, order.sessionId);
  };
  assert.equal(typeof (await ask()), "object");
  assert.equal(typeof (await ask()), "object");
  assert.equal(await ask(), "daily_limit");
  time += 86_400;
  assert.equal(typeof (await ask()), "object");
});

test("the daily limit is 20 USDC unless it is set", () => {
  assert.equal(parseDailyLimit(undefined), 2_000);
  assert.equal(parseDailyLimit(""), 2_000);
  assert.equal(parseDailyLimit("3500"), 3_500);
  assert.equal(parseDailyLimit("0"), 0);
  for (const bad of ["-1", "20.5", "lots", "1e99"]) {
    assert.throws(() => parseDailyLimit(bad), /DAILY_LIMIT_CENTS/);
  }
});

test("a full pool gives no receipt, and uses nothing up", async () => {
  const visitor = new Visitor();
  const { orderId } = await visitor.buy();
  const { room } = network;
  network.room = 19_999_999n; // the mug may cost the pool $2.00
  for (let i = 0; i < 4; i += 1) {
    const { body, status } = await visitor.receipt(orderId);
    assert.deepEqual([status, body], [409, { error: "pool_full" }]);
  }
  network.room = 20_000_000n;
  assert.equal((await visitor.receipt(orderId)).status, 200);
  network.room = room;
});

test("the owner must be a wallet or account address", async () => {
  const visitor = new Visitor();
  const { orderId } = await visitor.buy();
  for (const body of [
    "",
    "{",
    "null",
    {},
    { owner: 5 },
    { owner: "GABC" },
    { owner: store.secret() },
    { owner: OWNER, price_paid_cents: 100_000 },
    { owner: OWNER, listing_id: "kb-7f3a" },
    `${JSON.stringify({ owner: OWNER })}${" ".repeat(5_000)}`,
  ]) {
    const result = await visitor.receipt(orderId, body);
    assert.equal(result.status, 400, JSON.stringify(body).slice(0, 80));
    assert.deepEqual(result.body, { error: "invalid_request" });
  }
  assert.equal(
    (await visitor.receipt(orderId, { owner: CONTRACT })).status,
    200,
  );
});

test("the catalogue follows AGENTS.md section 7", () => {
  const video = PRODUCTS.find(({ id }) => id === "keyboard");
  assert.deepEqual([video?.priceCents, video?.lowPriceCents], [12_000, 9_500]);
  const small = PRODUCTS.filter(({ priceCents }) => priceCents < 1_000);
  assert.ok(small.length >= 3);
  assert.equal(new Set(PRODUCTS.map(({ id }) => id)).size, PRODUCTS.length);
  for (const { id, lowPriceCents, photos, priceCents } of PRODUCTS) {
    assert.ok(lowPriceCents < priceCents, id);
    // The full difference is paid, so no price looks like a broken promise.
    assert.equal(
      payoutCents(priceCents, lowPriceCents),
      priceCents - lowPriceCents,
    );
    assert.ok(photos.length > 0, id);
    for (const { src } of photos) {
      assert.ok(existsSync(new URL(`../public${src}`, import.meta.url)), src);
    }
  }
});

test("the live site protects purchases up to $10.00 unless it is set", () => {
  const live = { NODE_ENV: "production" };
  assert.equal(parseCoverLimit(live), 1_000);
  assert.equal(parseCoverLimit({ ...live, COVER_UP_TO_CENTS: "" }), 1_000);
  assert.equal(
    parseCoverLimit({ ...live, COVER_UP_TO_CENTS: "12000" }),
    12_000,
  );
  assert.equal(parseCoverLimit({ NODE_ENV: "development" }), Infinity);
  for (const bad of ["-1", "9.5", "all"]) {
    assert.throws(
      () => parseCoverLimit({ COVER_UP_TO_CENTS: bad }),
      /COVER_UP_TO_CENTS/,
    );
  }
});

test("a purchase above the limit gets no receipt", async () => {
  const repository = new MemoryRepository();
  const shop = new Store({
    repository,
    products: PRODUCTS,
    signer: store,
    domain: { networkPassphrase: "test", contractId: CONTRACT },
    dailyLimitCents: 100_000,
    coverUpToCents: 1_000,
  });
  const dear = await complete(repository, await shop.checkout(["keyboard"]));
  assert.equal(
    await shop.receipt(dear.id, OWNER, dear.sessionId),
    "not_covered",
  );
  const small = await complete(
    repository,
    await shop.checkout(["mug"], dear.sessionId),
  );
  assert.equal(
    typeof (await shop.receipt(small.id, OWNER, small.sessionId)),
    "object",
  );
});

test("a visitor can buy a product that the shop added later", async () => {
  const repository = new MemoryRepository();
  const shop = (products: typeof PRODUCTS) =>
    new Store({
      repository,
      products,
      signer: store,
      domain: { networkPassphrase: "test", contractId: CONTRACT },
      dailyLimitCents: 0,
    });
  const isMug = ({ id }: { id: string }) => id === "mug";
  const first = await shop(PRODUCTS.filter(isMug)).checkout(["mug"]);
  assert(first && first !== "sold_out");
  const later = await shop(PRODUCTS).checkout(["cable"], first.sessionId);
  const again = await shop(PRODUCTS).checkout(["cable"], first.sessionId);
  assert(later && later !== "sold_out" && again && again !== "sold_out");
  assert.equal(later.sessionId, first.sessionId);
  assert.equal(again.items[0]?.listingId, later.items[0]?.listingId);
});

test("every product of a bag becomes its own order, with one payment", async () => {
  const bag = "halfwatt_bag=mug.cable.plant";
  const sentBefore = network.sent.size;
  const products = ["mug", "cable", "mug", "no-such-thing"];
  const { cookie, id, response } = await buy(products, bag);
  assert.equal((await response.json()).page, "/orders?placed");
  const session = sessionFrom(cookie);
  const orders = await (await getStore()).orders(session);
  assert.deepEqual(orders.map(({ product }) => product).sort(), [
    "cable",
    "mug",
  ]);
  // Paying the same checkout again changes nothing.
  assert.equal((await pay(id, cookie)).status, 200);
  assert.equal((await (await getStore()).orders(session)).length, 2);
  // One payment, and the shop's commission on it: 5% of $15.00.
  await keepBooks();
  assert.equal(network.sent.size, sentBefore + 2);
  assert.equal(network.contributed.at(-1), 7_500_000n);
  assert.equal((await pay(id, "")).status, 404, "not for strangers");
});

test("only what was paid for leaves the bag", async () => {
  const first = await buy(["mug"]);
  const opened = await checkout(["mug", "cable"], first.cookie);
  const { id, pay: bill } = await opened.json();
  assert.equal(bill.token, TOKEN);
  assert.equal(bill.stroops, "150000000");
  assert.match(bill.to, /^M/);
  const bag = `${first.cookie}; halfwatt_bag=mug.plant`;
  const response = await pay(id, bag);
  const set = response.headers.getSetCookie();
  assert.ok(set.some((text) => /^halfwatt_bag=plant;/.test(text)));
});

test("a payment that fails leaves no order", async () => {
  const opened = await checkout(["mug"]);
  const cookie = cookieOf(opened) ?? "";
  const { id } = await opened.json();
  network.next = "failed";
  assert.equal((await pay(id, cookie)).status, 402);
  network.next = "done";
  const session = sessionFrom(cookie);
  assert.equal((await (await getStore()).orders(session)).length, 0);
});

test("the bag keeps known products once, and lets go of them", async () => {
  const send = (cookie: string, body: Record<string, string>) =>
    changeBag(
      new Request("http://localhost/api/bag", {
        method: "POST",
        headers: { cookie },
        body: new URLSearchParams(body),
      }),
    );
  const bagOf = (answer: Response) =>
    bagFrom(answer.headers.get("set-cookie")?.split(";")[0] ?? null);
  const old = "halfwatt_bag=mug.hack.mug.cable";
  assert.deepEqual(bagFrom(old), ["mug", "cable"]);
  assert.deepEqual(bagOf(await send(old, { add: "plant" })), [
    "mug",
    "cable",
    "plant",
  ]);
  assert.deepEqual(bagOf(await send(old, { add: "mug" })), ["mug", "cable"]);
  assert.deepEqual(bagOf(await send(old, { remove: "mug" })), ["cable"]);
  assert.equal((await send(old, { add: "../x" })).status, 404);
});

test("the most bought products come from real orders of every visitor", async () => {
  const shop = await getStore();
  const count = async (id: string) =>
    (await shop.popular()).find(({ product }) => product.id === id)?.bought ??
    0;
  const [mugs, cables] = [await count("mug"), await count("cable")];
  await new Visitor().buy("mug");
  await new Visitor().buy("mug");
  await new Visitor().buy("cable");
  assert.equal(await count("mug"), mugs + 2);
  assert.equal(await count("cable"), cables + 1);
  const popular = await shop.popular();
  assert.ok(
    popular.every(
      (o, i) => i === 0 || (popular[i - 1]?.bought ?? 0) >= o.bought,
    ),
  );
});
