import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, test } from "node:test";
import { signReading } from "@dropback/shared/signing";
import { Keypair } from "@stellar/stellar-sdk";
import { loadConfig } from "../src/config.ts";
import { type SignedPrice, WatcherSource } from "../src/watchers.ts";

const NOW = 1_800_000_000;
const LISTING = "kb-7f3a";
const CONTRACT = "CA3EMXR6JOOTNP44T3OAJFMMMGKRRETDJKBLZP2RU3SIY4SDFAH54DU5";
const domain = {
  networkPassphrase: "Test SDF Network ; September 2015",
  contractId: CONTRACT,
};
const key = (seed: number) =>
  Keypair.fromRawEd25519Seed(new Uint8Array(32).fill(seed));
const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");

const open: Server[] = [];
afterEach(() => {
  for (const server of open.splice(0)) {
    server.close();
    server.closeAllConnections();
  }
});

interface Answer {
  seed: number;
  price?: number;
  change?: object;
  /** Correctly signs something other than what was asked. */
  instead?: { listing_id?: string; observed_at?: number };
  status?: number;
  stall?: boolean;
}

/** Real HTTP servers that answer as watchers would, or wrongly on purpose. */
async function setup(answers: Answer[]) {
  const submitted: SignedPrice[][] = [];
  const urls = await Promise.all(
    answers.map(async (answer) => {
      const {
        seed,
        price = 9_500,
        change,
        status = 200,
        stall,
        instead,
      } = answer;
      const server = createServer(async (request, response) => {
        if (stall) return;
        let text = "";
        for await (const chunk of request) text += chunk;
        const { listing_id, observed_at } = {
          ...JSON.parse(text),
          ...instead,
        };
        const signature = signReading(key(seed), domain, {
          listingId: listing_id,
          priceCents: BigInt(price),
          observedAt: BigInt(observed_at),
        });
        response.writeHead(status).end(
          JSON.stringify({
            listing_id,
            price_cents: price,
            observed_at,
            public_key: hex(key(seed).rawPublicKey()),
            signature: hex(signature),
            ...change,
          }),
        );
      });
      open.push(server);
      await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
      return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    }),
  );
  const source = new WatcherSource({
    urls,
    domain,
    allowedKeys: [1, 2, 3].map((seed) => hex(key(seed).rawPublicKey())),
    timeoutMs: 200,
    now: () => NOW,
    submit: async (signed) => {
      submitted.push(signed);
      return "hash";
    },
  });
  return { source, submitted };
}

async function accepted(answers: Answer[], price = 9_500) {
  const { source, submitted } = await setup(answers);
  const proof = await source.prove(LISTING);
  assert.equal(proof.priceCents, price);
  assert.equal(await proof.submit(), "hash");
  const [signed] = submitted;
  assert(signed);
  assert.equal(signed.length, 2);
  for (const item of signed) {
    assert.equal(item.listing_id, LISTING);
    assert.equal(item.price_cents, price);
    assert.equal(item.observed_at, NOW);
  }
  return signed.map(({ public_key }) => public_key);
}

test("sends two signatures for the same observation", async () => {
  const keys = await accepted([{ seed: 1 }, { seed: 2 }, { seed: 3 }]);
  assert.equal(new Set(keys).size, 2);
});

test("counts the watchers that answer, each key once", async () => {
  const health = (seed: number, change = {}) =>
    JSON.stringify({
      public_key: key(seed).publicKey(),
      attest_contract: CONTRACT,
      ...change,
    });
  const answers = [
    health(1, { agent: { model: "m", works: true } }),
    health(1),
    health(2, { agent: null }),
    health(3, { agent: { model: "m", works: false } }), // signs nothing now
    health(3, { attest_contract: "another" }),
    health(9), // not one of the three allowed keys
    "nonsense",
  ];
  const urls = await Promise.all(
    answers.map(async (answer) => {
      const server = createServer((request, response) => {
        response.writeHead(request.url === "/health" ? 200 : 404).end(answer);
      });
      open.push(server);
      await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
      return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    }),
  );
  const source = new WatcherSource({
    urls: [...urls, "http://127.0.0.1:9"],
    domain,
    allowedKeys: [1, 2, 3].map((seed) => hex(key(seed).rawPublicKey())),
    submit: async () => "hash",
  });
  assert.deepEqual(await source.answering(), { answering: 2, needed: 2 });
});

test("works while any one watcher is broken", async () => {
  const broken: Answer[] = [
    { seed: 1, stall: true },
    { seed: 1, status: 502 },
    { seed: 1, price: 100 },
    { seed: 1, change: { signature: "00".repeat(64) } },
    { seed: 1, change: { signature: "zz" } },
    { seed: 1, change: { price_cents: 100 } },
    { seed: 1, change: { price_cents: "9500" } },
    { seed: 1, change: { observed_at: NOW + 1 } },
    { seed: 1, change: { listing_id: "mug-01" } },
    { seed: 1, instead: { listing_id: "mug-01" } },
    { seed: 1, instead: { observed_at: NOW + 1 } },
    { seed: 9 }, // not one of the three allowed keys
  ];
  for (const bad of broken) {
    const started = Date.now();
    const keys = await accepted([bad, { seed: 2 }, { seed: 3 }]);
    assert.ok(Date.now() - started < 1_000, "waited past the limit");
    assert.deepEqual(
      keys.sort(),
      [2, 3].map((seed) => hex(key(seed).rawPublicKey())).sort(),
    );
  }
});

test("refuses when fewer than two watchers agree", async () => {
  const cases: Answer[][] = [
    [{ seed: 1 }],
    [{ seed: 1 }, { seed: 1 }, { seed: 1 }],
    [
      { seed: 1, price: 9_500 },
      { seed: 2, price: 9_501 },
      { seed: 3, price: 9_502 },
    ],
    [{ seed: 1 }, { seed: 2, stall: true }, { seed: 3, status: 500 }],
  ];
  for (const answers of cases) {
    const { source, submitted } = await setup(answers);
    await assert.rejects(source.prove(LISTING), /fewer than 2 watchers agree/);
    assert.deepEqual(submitted, []);
  }
});

test("configuration mistakes stop the service at once", () => {
  const good = {
    KEEPER_SECRET: key(5).secret(),
    CLAIM_CONTRACT_ID: CONTRACT,
    STORE_URL: "https://drop-back.app",
    WATCHER_URLS: "https://w1.example, https://w2.example",
  };
  const config = loadConfig(good);
  assert.deepEqual(config.watcherUrls, [
    "https://w1.example",
    "https://w2.example",
  ]);
  for (const [name, value] of [
    ["KEEPER_SECRET", "SECRETTYPO"],
    ["CLAIM_CONTRACT_ID", key(5).publicKey()],
    ["STORE_URL", "http://drop-back.app"],
    ["WATCHER_URLS", undefined],
    ["WATCHER_URLS", "https://w1.example"],
    ["WATCHER_URLS", "https://w1.example,http://w2.example"],
  ] as const) {
    assert.throws(
      () => loadConfig({ ...good, [name]: value }),
      (error: Error) =>
        error.message.includes(name) && !error.message.includes("SECRETTYPO"),
      `${name}=${value}`,
    );
  }
});
