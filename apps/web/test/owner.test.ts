import assert from "node:assert/strict";
import { test } from "node:test";
import { POST as challengeRoute } from "../app/api/passkey/challenge/route.ts";
import { POST as signInRoute } from "../app/api/passkey/session/route.ts";
import { POST as signOutRoute } from "../app/api/passkey/sign-out/route.ts";
import { GET as priceRoute } from "../app/api/price/[listing_id]/route.ts";
import { POST as editRoute } from "../app/api/products/[product]/route.ts";
import { getStore } from "../lib/server.ts";
import { sessionFrom } from "../lib/session.ts";
import { OwnerAccess } from "../lib/shop/owner.ts";
import { readShelfForm } from "../lib/shop/shelf-form.ts";
import { device, HOST, WALLET } from "./device.ts";
import { buy, checkout, cookieOf, startFakeNetwork } from "./shop.ts";

const owner = device();
process.env.OWNER_PASSKEYS = owner.publicKey;
startFakeNetwork();

const fields = { name: "", price: "8.00", stock: "9", for_sale: "on" };
const edit = (
  change: Record<string, string>,
  cookie = "",
  product = "mug",
  without = "",
) => {
  const form = new URLSearchParams({ ...fields, ...change });
  form.delete(without);
  return editRoute(
    new Request("http://localhost/", {
      method: "POST",
      headers: {
        cookie,
        "content-type": "application/x-www-form-urlencoded",
      },
      body: form.toString(),
    }),
    { params: Promise.resolve({ product }) },
  );
};
const offer = async (cookie = "", product = "mug") =>
  (await getStore()).offer(product, sessionFrom(cookie));

test("the watchers read the price that a visitor sets", async () => {
  const mine = await buy(["mug"]);
  const others = await buy(["mug"]);
  const response = await edit({ price: "6.4" }, mine.cookie);
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("location"), "/admin?saved=mug#mug");
  const price = async (listing_id: string) =>
    (
      await (
        await priceRoute(new Request("http://localhost/"), {
          params: Promise.resolve({ listing_id }),
        })
      ).json()
    ).price_cents;
  assert.equal(await price(mine.order.listingId), 640);
  assert.equal(await price(others.order.listingId), 800);
  assert.equal((await offer())?.priceCents, 800, "nor the main shop");
  const drops = await (await getStore()).drops(
    [mine.order],
    sessionFrom(mine.cookie),
  );
  assert.equal(drops.size, 1);
});

test("a first change opens the visitor's own shop", async () => {
  const response = await edit({ name: "My mugs" });
  const cookie = cookieOf(response) ?? "";
  assert.equal((await offer(cookie))?.product.name, "My mugs");
  assert.equal((await offer())?.product.name, "Stoneware mugs");
  assert.equal(cookieOf(await edit({}, cookie)), undefined, "it is kept");
});

test("what is hidden or sold out cannot be bought", async () => {
  const cookie = cookieOf(await edit({ stock: "0" })) ?? "";
  assert.equal((await offer(cookie))?.stock, 0);
  assert.equal((await checkout(["mug"], cookie)).status, 409);
  assert.equal((await checkout(["cable"], cookie)).status, 200);
  await edit({}, cookie, "mug", "for_sale");
  assert.equal(await offer(cookie), undefined);
  assert.equal((await checkout(["mug"], cookie)).status, 409);
  const bought = await buy(["plant"], cookie);
  assert.equal((await offer(bought.cookie, "plant"))?.stock, 24);
});

test("what an owner types is checked", () => {
  const read = (change: Record<string, string>) => {
    const form = new FormData();
    for (const [name, value] of Object.entries({ ...fields, ...change })) {
      form.set(name, value);
    }
    return readShelfForm("mug", form);
  };
  const cents = (price: string) => {
    const item = read({ price });
    return typeof item === "string" ? item : item.priceCents;
  };
  const prices = ["8", "8.5", "$8.05", " 0.01 ", "1000", "19.99"];
  assert.deepEqual(prices.map(cents), [800, 850, 805, 1, 100_000, 1_999]);
  for (const bad of [
    "",
    "0",
    "0.00",
    "-1",
    "1e3",
    "8.555",
    "8,50",
    "1000.01",
  ]) {
    assert.equal(cents(bad), "price", bad);
  }
  for (const stock of ["", "-1", "1.5", "1000", "many"]) {
    assert.equal(read({ stock }), "stock", stock);
  }
  assert.equal(read({ name: "a".repeat(61) }), "name");
  assert.equal(read({ name: "a\u0000b" }), "name");
});

/** Signs in with a device whose passkey opens the session `cookie`. */
async function signIn(
  { approve, publicKey }: ReturnType<typeof device>,
  cookie: string,
) {
  const credentialId = publicKey.slice(0, 20);
  await (await getStore()).linkPasskey(
    { credentialId, publicKey, wallet: WALLET },
    sessionFrom(cookie) ?? "",
  );
  const post = (body?: string) =>
    new Request(`https://${HOST}/`, {
      method: "POST",
      headers: { host: HOST },
      ...(body && { body }),
    });
  const { challenge } = await (await challengeRoute(post())).json();
  const answer = { ...approve({ challenge }), credentialId };
  const response = await signInRoute(post(JSON.stringify(answer)));
  assert.equal(response.status, 200);
  return response.headers.getSetCookie();
}

test("only the owner's passkey changes the main shop", async () => {
  const main = { shop: "main", price: "7.50" };
  assert.equal((await edit(main)).status, 403);

  // A stranger who signs in and even uses the owner's wallet address.
  const stranger = await buy(["cable"]);
  const strangers = await signIn(device(), stranger.cookie);
  assert.equal(strangers.length, 1);
  assert.equal((await edit(main, stranger.cookie)).status, 403);

  // The owner's orders alone are not enough either.
  const { cookie } = await buy(["cable"]);
  const [session, access = ""] = await signIn(owner, cookie);
  assert.ok(session);
  assert.match(access, /HttpOnly; SameSite=Strict/);
  assert.equal((await edit(main, cookie)).status, 403);
  const signedIn = `${cookie}; ${access.split(";")[0]}`;
  const saved = await edit(main, signedIn);
  assert.equal(saved.headers.get("location"), "/admin?saved=mug&shop=main#mug");
  assert.equal((await offer())?.priceCents, 750);
  assert.equal((await offer(cookie))?.priceCents, 800, "open shops stay");
  const { order } = await buy(["mug"]);
  assert.equal(order.pricePaidCents, 750, "new visitors start with it");

  const out = await signOutRoute(
    new Request("http://localhost/", {
      method: "POST",
      headers: { cookie: signedIn },
    }),
  );
  assert.equal(out.headers.getSetCookie().length, 2);
  assert.equal((await edit(main, signedIn)).status, 403, "signed out");
});

test("the owner's access ends after 12 hours", () => {
  const access = new OwnerAccess(["key"]);
  assert.equal(access.open("another", 0), undefined);
  assert.equal(new OwnerAccess([]).open("", 0), undefined);
  const cookie = access.open("key", 0)?.split(";")[0] ?? "";
  assert.equal(access.isOpen(cookie, 43_199), true);
  assert.equal(access.isOpen(cookie, 43_200), false);
  assert.equal(access.isOpen("halfwatt_owner=", 1), false);
  assert.equal(access.isOpen(null, 1), false);
});
