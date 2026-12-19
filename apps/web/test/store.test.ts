import assert from "node:assert/strict";
import { test } from "node:test";
import { isListingId } from "@dropback/shared";
import { receiptDigest } from "@dropback/shared/signing";
import { Keypair } from "@stellar/stellar-sdk";
import { POST as receiptRoute } from "../app/api/orders/[id]/receipt/route.ts";
import { POST as ordersRoute } from "../app/api/orders/route.ts";
import { GET as priceRoute } from "../app/api/price/[listing_id]/route.ts";
import { POST as dropRoute } from "../app/api/products/[product]/drop/route.ts";
import { PRODUCTS } from "../lib/catalogue.ts";
import { MemoryRepository } from "../lib/memory-repository.ts";
import { parseDailyLimit } from "../lib/server.ts";
import { Store } from "../lib/store.ts";

const CONTRACT = "CA3EMXR6JOOTNP44T3OAJFMMMGKRRETDJKBLZP2RU3SIY4SDFAH54DU5";
const store = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(7));
process.env.STORE_SIGNING_SECRET = store.secret();
process.env.POLICY_CONTRACT_ID = CONTRACT;
process.env.DAILY_LIMIT_CENTS = "1000000";
const OWNER = store.publicKey();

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
    const response = await ordersRoute(
      new Request(
        "http://localhost/api/orders",
        form({ product }, this.cookie),
      ),
    );
    const set = response.headers.get("set-cookie");
    if (set) {
      this.setCookie = set;
      this.cookie = set.split(";")[0] ?? "";
    }
    const location = response.headers.get("location") ?? "";
    return {
      status: response.status,
      location,
      orderId: location.replace("/orders/", ""),
    };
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
  const { status, location, orderId } = await visitor.buy();
  assert.equal(status, 303);
  assert.match(location, /^\/orders\/[0-9a-f]{64}$/);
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
  assert.equal((await visitor.buy()).status, 303);
  assert.notEqual(visitor.cookie, `dropback_session=${"a".repeat(64)}`);
});

test("an unknown product cannot be bought or reduced", async () => {
  const visitor = new Visitor();
  assert.equal((await visitor.buy("yacht")).status, 404);
  assert.equal(visitor.cookie, "");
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
  const shop = new Store({
    repository: new MemoryRepository(),
    products: [...PRODUCTS],
    signer: store,
    domain: { networkPassphrase: "test", contractId: CONTRACT },
    dailyLimitCents: 599,
    now: () => time,
  });
  // Each mug can pay out 25% of $8.00, so a third does not fit.
  const ask = async () => {
    const order = await shop.buy("mug");
    assert(order);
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
  const [video, ...rest] = PRODUCTS;
  assert(video);
  assert.deepEqual([video.priceCents, video.lowPriceCents], [12_000, 9_500]);
  assert.equal(video.videoOnly, true);
  assert.ok(rest.length >= 3);
  for (const product of rest) {
    assert.ok(product.priceCents < 1_000, product.id);
    assert.ok(product.lowPriceCents < product.priceCents, product.id);
    assert.ok(!product.videoOnly, product.id);
  }
});

test("the $120.00 item is hidden on the live site by default", async () => {
  const { visibleProducts } = await import("../lib/catalogue.ts");
  const ids = (env: Record<string, string>) =>
    visibleProducts(env).map((product) => product.id);
  assert.equal(ids({ NODE_ENV: "production" }).includes("keyboard"), false);
  assert.equal(
    ids({ NODE_ENV: "production", SHOW_VIDEO_ITEM: "1" }).includes("keyboard"),
    true,
  );
  assert.equal(ids({ NODE_ENV: "development" }).includes("keyboard"), true);
});

test("the drop button returns to the order, and to no other address", async () => {
  const visitor = new Visitor();
  const { orderId } = await visitor.buy();
  assert.deepEqual(await visitor.dropFrom(`?order=${orderId}`), {
    status: 303,
    location: `/orders/${orderId}`,
  });
  assert.deepEqual(await visitor.dropFrom(`?order=${orderId}&protection`), {
    status: 303,
    location: `/protections/${orderId}`,
  });
  for (const other of [
    "",
    "?order=//evil.example",
    "?order=../pool",
    "?order=../pool&protection",
  ]) {
    assert.equal((await visitor.dropFrom(other)).location, "/admin");
  }
});

test("a drop counts only for orders placed before it at a higher price", async () => {
  let now = 1_000;
  const shop = new Store({
    repository: new MemoryRepository(),
    products: [...PRODUCTS],
    signer: store,
    domain: {
      networkPassphrase: "Test SDF Network ; September 2015",
      contractId: CONTRACT,
    },
    dailyLimitCents: 1_000,
    now: () => now,
  });
  const before = await shop.buy("mug");
  assert(before);
  const { sessionId } = before;
  const socks = await shop.buy("socks", sessionId);
  now = 2_000;
  await shop.dropPrice("mug", sessionId);
  const after = await shop.buy("mug", sessionId); // in the same second
  now = 3_000;
  await shop.dropPrice("mug", sessionId); // changes nothing
  assert(socks && after);
  const drops = await shop.drops([before, socks, after], sessionId);
  assert.deepEqual([...drops], [[before.id, 2_000]]);
  assert.equal((await shop.drops([before], "someone else")).size, 0);
});

test("one address cannot use up the day's payouts with new sessions", async () => {
  const ask = async (address: string) => {
    const visitor = new Visitor(); // a new session each time
    const { orderId } = await visitor.buy("socks");
    const response = await receiptRoute(
      new Request("http://localhost/", {
        method: "POST",
        headers: { cookie: visitor.cookie, "x-forwarded-for": address },
        body: JSON.stringify({ owner: OWNER }),
      }),
      { params: Promise.resolve({ id: orderId }) },
    );
    return { status: response.status, body: await response.json() };
  };
  for (let i = 0; i < 6; i += 1) {
    assert.equal((await ask("203.0.113.9")).status, 200);
  }
  assert.deepEqual(await ask("203.0.113.9"), {
    status: 429,
    body: { error: "visitor_limit" },
  });
  assert.equal((await ask("203.0.113.10")).status, 200);
});
