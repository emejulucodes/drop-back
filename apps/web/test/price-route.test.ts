import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { GET } from "../app/api/price/[listing_id]/route.ts";

process.env.STORE_SIGNING_SECRET = Keypair.random().secret();

const get = (listing_id: string) =>
  GET(new Request("http://localhost/"), {
    params: Promise.resolve({ listing_id }),
  });

test("returns the exact pinned JSON and is never cached", async () => {
  const response = await get("kb-7f3a");
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("cache-control"), "no-store");
  assert.equal(response.headers.get("content-type"), "application/json");
  assert.equal(
    await response.text(),
    '{"listing_id":"kb-7f3a","currency":"USD","price_cents":12000}',
  );
});

test("rejects an invalid listing ID", async () => {
  assert.equal((await get("KB 1")).status, 400);
});

test("reports an unknown listing", async () => {
  assert.equal((await get("missing")).status, 404);
});
