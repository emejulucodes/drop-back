import assert from "node:assert/strict";
import {
  createServer,
  type RequestListener,
  type Server,
  type ServerResponse,
} from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, test } from "node:test";
import { priceBody } from "@dropback/shared";
import { readingDigest } from "@dropback/shared/signing";
import { Keypair } from "@stellar/stellar-sdk";
import { loadConfig } from "../src/config.ts";
import { createWatcher } from "../src/server.ts";

const NOW = 1_800_000_000;
const LISTING = "kb-7f3a";
const CONTRACT = "CA3EMXR6JOOTNP44T3OAJFMMMGKRRETDJKBLZP2RU3SIY4SDFAH54DU5";
const domain = {
  networkPassphrase: "Test SDF Network ; September 2015",
  contractId: CONTRACT,
};
const key = Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(1));

const open: Server[] = [];
afterEach(() => {
  for (const server of open.splice(0)) {
    server.close();
    server.closeAllConnections();
  }
});
async function listen(server: Server): Promise<string> {
  open.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** A real store server and a real watcher that reads from it. */
async function setup(respond: RequestListener) {
  const requests: string[] = [];
  const storeUrl = await listen(
    createServer((request, response) => {
      requests.push(`${request.method} ${request.url}`);
      respond(request, response);
    }),
  );
  const url = await listen(
    createWatcher({
      key,
      domain,
      storeUrl,
      storeTimeoutMs: 150,
      now: () => NOW,
    }),
  );
  const post = async (body: unknown) => {
    const response = await fetch(`${url}/observe`, {
      method: "POST",
      body: typeof body === "string" ? body : JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  };
  return { url, requests, post };
}
const replies = (text: string, status = 200) =>
  setup((_, response) => {
    response.writeHead(status).end(text);
  });
const request = { listing_id: LISTING, observed_at: NOW };

test("signs the price it fetched from the store", async () => {
  const w = await replies(priceBody(LISTING, 9_500));
  const { status, body } = await w.post(request);
  assert.equal(status, 200);
  assert.deepEqual(w.requests, [`GET /api/price/${LISTING}`]);
  const { signature, ...rest } = body;
  assert.deepEqual(rest, {
    listing_id: LISTING,
    price_cents: 9_500,
    observed_at: NOW,
    public_key: Buffer.from(key.rawPublicKey()).toString("hex"),
  });
  const digest = (priceCents: bigint) =>
    readingDigest(domain, {
      listingId: LISTING,
      priceCents,
      observedAt: BigInt(NOW),
    });
  const signed = Uint8Array.from(Buffer.from(signature, "hex"));
  assert.equal(key.verify(digest(9_500n), signed), true);
  assert.equal(key.verify(digest(9_499n), signed), false);
});

test("refuses a price sent by the caller", async () => {
  const w = await replies(priceBody(LISTING, 9_500));
  for (const extra of [{ price_cents: 100 }, { price: 1 }, { url: "x" }]) {
    const { status, body } = await w.post({ ...request, ...extra });
    assert.equal(status, 400);
    assert.deepEqual(body, { error: "invalid_request" });
  }
  assert.deepEqual(w.requests, []);
});

test("refuses a clock more than 5 seconds away from its own", async () => {
  const w = await replies(priceBody(LISTING, 9_500));
  for (const offset of [-6, 6, -86_400]) {
    const { status, body } = await w.post({
      ...request,
      observed_at: NOW + offset,
    });
    assert.equal(status, 409);
    assert.deepEqual(body, { error: "clock_mismatch", watcher_time: NOW });
  }
  assert.deepEqual(w.requests, []);
  for (const offset of [-5, 5]) {
    const { status, body } = await w.post({
      ...request,
      observed_at: NOW + offset,
    });
    assert.equal(status, 200);
    assert.equal(body.observed_at, NOW + offset);
  }
});

test("gives up on a slow store", async () => {
  const stalls: ((response: ServerResponse) => void)[] = [
    () => {}, // never answers
    (response) => {
      response.writeHead(200).write('{"listing_id":'); // never finishes
    },
  ];
  for (const stall of stalls) {
    const w = await setup((_, response) => stall(response));
    const started = Date.now();
    const { status, body } = await w.post(request);
    assert.ok(Date.now() - started < 1_000, "waited past the limit");
    assert.equal(status, 504);
    assert.deepEqual(body, { error: "store_timeout" });
  }
});

test("refuses anything but the exact pinned price JSON", async () => {
  const good = priceBody(LISTING, 9_500);
  const bad = [
    "",
    "not json",
    "null",
    "[]",
    "{}",
    "9500",
    good.slice(0, -1),
    `${good}\n`,
    good.replace(":", ": "),
    good.replace("USD", "EUR"),
    good.replace(LISTING, "mug-01"),
    good.replace("9500", '"9500"'),
    good.replace("9500", "95.5"),
    good.replace("9500", "9500.0"),
    good.replace("9500", "0"),
    good.replace("9500", "-1"),
    good.replace("9500", "9007199254740993"),
    good.replace("}", ',"price_cents":100}'),
    good.replace("}", ',"note":"x"}'),
    `${good}${" ".repeat(100_000)}`,
  ];
  for (const text of bad) {
    const w = await replies(text);
    const { status, body } = await w.post(request);
    assert.equal(status, 502, text.slice(0, 90));
    assert.deepEqual(body, { error: "invalid_store_response" });
  }
});

test("reports store failures without signing", async () => {
  const good = priceBody(LISTING, 9_500);
  const cases: [number, number, string][] = [
    [404, 404, "listing_not_found"],
    [500, 502, "store_unavailable"],
    [203, 502, "store_unavailable"],
  ];
  for (const [storeStatus, status, error] of cases) {
    const w = await replies(good, storeStatus);
    assert.deepEqual(await w.post(request), { status, body: { error } });
  }
});

test("never follows a redirect to another address", async () => {
  const other = await replies(priceBody(LISTING, 100));
  const w = await setup((_, response) => {
    response.writeHead(302, { Location: `${other.url}/anything` }).end();
  });
  const { status, body } = await w.post(request);
  assert.equal(status, 502);
  assert.deepEqual(body, { error: "store_unavailable" });
});

test("reports a store that cannot be reached", async () => {
  const w = await setup((_, response) => response.destroy());
  const { status, body } = await w.post(request);
  assert.equal(status, 502);
  assert.deepEqual(body, { error: "store_unavailable" });
});

test("refuses invalid listing IDs without asking the store", async () => {
  const w = await replies(priceBody(LISTING, 9_500));
  for (const listing_id of [
    "",
    "KB-1",
    "a".repeat(41),
    "../admin",
    "a/b",
    "a?b=c",
    "kb-7f3a\n",
  ]) {
    const { status, body } = await w.post({ ...request, listing_id });
    assert.equal(status, 400, listing_id);
    assert.deepEqual(body, { error: "invalid_listing_id" });
  }
  assert.deepEqual(w.requests, []);
});

test("refuses malformed requests", async () => {
  const w = await replies(priceBody(LISTING, 9_500));
  for (const body of [
    "",
    "{",
    "null",
    [],
    {},
    { listing_id: LISTING },
    { observed_at: NOW },
    { ...request, listing_id: 5 },
    { ...request, observed_at: String(NOW) },
    { ...request, observed_at: NOW + 0.5 },
  ]) {
    const result = await w.post(body);
    assert.equal(result.status, 400, JSON.stringify(body));
    assert.deepEqual(result.body, { error: "invalid_request" });
  }
  assert.equal((await w.post("x".repeat(5_000))).status, 413);
  assert.equal((await fetch(`${w.url}/observe`)).status, 404);
  assert.equal((await fetch(`${w.url}/other`)).status, 404);
  assert.deepEqual(w.requests, []);
});

test("health shows the public identity only", async () => {
  const w = await replies("");
  const response = await fetch(`${w.url}/health`);
  assert.equal(response.status, 200);
  const text = await response.text();
  assert.deepEqual(JSON.parse(text), {
    status: "ok",
    public_key: key.publicKey(),
    attest_contract: CONTRACT,
    watcher_time: NOW,
    agent: null,
  });
  assert.equal(text.includes(key.secret()), false);
});

test("configuration mistakes stop the service at once", () => {
  const good = {
    WATCHER_SECRET: key.secret(),
    ATTEST_CONTRACT_ID: CONTRACT,
    STORE_URL: "https://drop-back.app",
  };
  const config = loadConfig(good);
  assert.equal(config.key.publicKey(), key.publicKey());
  assert.equal(config.storeUrl, "https://drop-back.app");
  assert.equal(config.domain.networkPassphrase, domain.networkPassphrase);
  assert.equal(config.port, 8080);
  // A key alone turns nothing on, so nothing is paid for by accident.
  assert.equal(
    loadConfig({ ...good, ANTHROPIC_API_KEY: "k" }).anthropicKey,
    undefined,
  );
  const withAgent = { ...good, ANTHROPIC_API_KEY: "k", PRICE_AGENT: "on" };
  assert.equal(loadConfig(withAgent).anthropicKey, "k");
  assert.throws(
    () => loadConfig({ ...good, PRICE_AGENT: "on" }),
    /ANTHROPIC_API_KEY/,
  );
  for (const url of ["http://localhost:3000", "http://127.0.0.1:3000/"]) {
    loadConfig({ ...good, STORE_URL: url });
  }
  for (const [name, value] of [
    ["WATCHER_SECRET", undefined],
    ["WATCHER_SECRET", "SECRETTYPO"],
    ["WATCHER_SECRET", key.publicKey()],
    ["ATTEST_CONTRACT_ID", undefined],
    ["ATTEST_CONTRACT_ID", key.publicKey()],
    ["STORE_URL", undefined],
    ["STORE_URL", "http://drop-back.app"],
    ["STORE_URL", "https://drop-back.app/shop"],
    ["STORE_URL", "https://user:pass@drop-back.app"],
    ["STORE_URL", "ftp://localhost"],
    ["PORT", "abc"],
    ["PORT", "70000"],
    ["PRICE_AGENT", "yes"],
  ] as const) {
    assert.throws(
      () => loadConfig({ ...good, [name]: value }),
      (error: Error) =>
        error.message.includes(name) && !error.message.includes("SECRETTYPO"),
      `${name}=${value}`,
    );
  }
});
