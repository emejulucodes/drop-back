import assert from "node:assert/strict";
import { test } from "node:test";
import { browse, choiceAddress, readChoice } from "../lib/shop/browse.ts";
import { PRODUCTS } from "../lib/shop/catalogue.ts";
import type { Offer } from "../lib/shop/store.ts";

const offers: Offer[] = PRODUCTS.map((product, index) => ({
  product,
  priceCents: product.priceCents,
  stock: index === 0 ? 0 : 3,
  hidden: false,
}));
const ids = (found: Offer[]) => found.map(({ product }) => product.id);

test("unknown choices count as not chosen", () => {
  assert.deepEqual(
    readChoice({ sort: "random", price: "free", stock: "yes" }),
    {
      q: "",
      category: undefined,
      price: undefined,
      sort: "featured",
      inStock: false,
    },
  );
  assert.equal(readChoice({ sort: "price" }).sort, "price-up");
});

test("the address keeps only what is chosen, and reads back the same", () => {
  const choice = readChoice({ q: "lamp", price: "over-50", sort: "name" });
  assert.equal(choiceAddress(choice), "/shop?q=lamp&price=over-50&sort=name");
  assert.deepEqual(
    readChoice(
      Object.fromEntries(
        new URL(choiceAddress(choice), "http://x").searchParams,
      ),
    ),
    choice,
  );
  assert.equal(choiceAddress(readChoice({})), "/shop");
});

test("search needs every word, in any case, and knows the department", () => {
  assert.deepEqual(ids(browse(offers, readChoice({ q: "KEYBOARD" }))), [
    "keyboard",
  ]);
  assert.deepEqual(ids(browse(offers, readChoice({ q: "tolve skerry" }))), [
    "keyboard",
  ]);
  assert.deepEqual(ids(browse(offers, readChoice({ q: "keyboard lamp" }))), []);
  const sound = browse(offers, readChoice({ q: "sound" }), (id) =>
    id === "sound" ? "Sound" : "",
  );
  assert.ok(
    sound.every(
      ({ product }) =>
        product.category === "sound" ||
        /sound/i.test(product.headline + product.description),
    ),
  );
  assert.ok(sound.length >= 3);
});

test("price ranges meet without a gap or an overlap", () => {
  const parts = ["under-10", "10-50", "over-50"].map(
    (price) => browse(offers, readChoice({ price })).length,
  );
  assert.equal(
    parts.reduce((a, b) => a + b),
    offers.length,
  );
  assert.ok(
    browse(offers, readChoice({ price: "under-10" })).every(
      ({ priceCents }) => priceCents < 1_000,
    ),
  );
});

test("sorting, and leaving out what is sold out", () => {
  const up = browse(offers, readChoice({ sort: "price-up" }));
  assert.ok(
    up.every((o, i) => i === 0 || (up[i - 1]?.priceCents ?? 0) <= o.priceCents),
  );
  const down = browse(offers, readChoice({ sort: "price-down" }));
  assert.deepEqual(ids(down), ids(up).reverse());
  assert.ok(
    !ids(browse(offers, readChoice({ stock: "1" }))).includes("keyboard"),
  );
  assert.deepEqual(ids(browse(offers, readChoice({}))), ids(offers));
});
