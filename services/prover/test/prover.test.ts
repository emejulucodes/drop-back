import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, test } from "node:test";
import { pathToFileURL } from "node:url";
import { priceBody } from "@dropback/shared";
import type { ReclaimProof } from "@dropback/shared/zktls";
import { loadConfig } from "../src/config.ts";
import { pinnedStore, proofRequest } from "../src/pinned.ts";
import { Quota } from "../src/quota.ts";
import { createProver } from "../src/server.ts";
import { zkFetch } from "../src/zkfetch.ts";

// No test here contacts Reclaim or uses quota.
const saved: ReclaimProof & { claimData: { parameters: string } } = JSON.parse(
  readFileSync(
    new URL("../../../fixtures/reclaim/price-1.json", import.meta.url),
    "utf8",
  ),
);
const START = saved.claimData.timestampS;
const LISTING = "kb-7f3a";
/** Reclaim's real clock is about this far behind. */
const LAG = 105;

const servers: Server[] = [];
const folders: string[] = [];
afterEach(() => {
  for (const server of servers.splice(0)) {
    server.close();
    server.closeAllConnections();
  }
  for (const folder of folders.splice(0)) rmSync(folder, { recursive: true });
});

function folder(): string {
  const path = mkdtempSync(join(tmpdir(), "dropback-prover-"));
  folders.push(path);
  return path;
}

async function listen(server: Server): Promise<string> {
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

/** A prover with a stand-in for Reclaim and a real HTTP store. */
async function setup({
  perDay = 10,
  file = join(folder(), "usage.json"),
} = {}) {
  const state = {
    time: START,
    made: 0,
    log: [] as string[],
    storeStatus: 200,
    makeProof: async (_listingId: string): Promise<ReclaimProof> => ({
      ...saved,
      claimData: { ...saved.claimData, timestampS: state.time - LAG },
    }),
  };
  const storeUrl = await listen(
    createServer((request, response) => {
      const id = request.url?.split("/").pop() ?? "";
      response.writeHead(state.storeStatus).end(priceBody(id, 12_000));
    }),
  );
  const url = await listen(
    createProver({
      storeUrl,
      quota: new Quota(file, perDay),
      makeProof: (id) => {
        state.made += 1;
        return state.makeProof(id);
      },
      now: () => state.time,
      log: (message) => state.log.push(message),
    }),
  );
  const prove = async (listing_id = LISTING, extra = {}) => {
    const response = await fetch(`${url}/prove`, {
      method: "POST",
      body: JSON.stringify({ listing_id, ...extra }),
    });
    return { status: response.status, body: await response.json() };
  };
  return { state, url, prove, file };
}

test("returns a proof in the keeper's form", async () => {
  const { prove, url } = await setup();
  const { status, body } = await prove();
  assert.equal(status, 200);
  assert.equal(body.price_cents, 12_000);
  assert.equal(body.observed_at, START - LAG);
  assert.equal(body.clock_lag_secs, LAG);
  const health = await (await fetch(`${url}/health`)).json();
  assert.equal(health.proofs_left_today, 9);
});

test("a request cannot suggest a price or an address", async () => {
  const { state, prove } = await setup();
  for (const extra of [{ price_cents: 1 }, { url: "https://example.com" }]) {
    assert.equal((await prove(LISTING, extra)).status, 400);
  }
  assert.equal((await prove("KB/../x")).body.error, "invalid_listing_id");
  assert.equal(state.made, 0);
});

test("a listing the store does not serve costs no quota", async () => {
  const { state, prove } = await setup();
  state.storeStatus = 404;
  assert.equal((await prove()).body.error, "listing_not_found");
  state.storeStatus = 500;
  assert.equal((await prove()).body.error, "store_unavailable");
  assert.equal(state.made, 0);
  state.storeStatus = 200;
  assert.equal((await prove()).status, 200, "and does not pause the prover");
});

test("two keepers asking together share one proof", async () => {
  const { state, prove } = await setup();
  const [a, b] = await Promise.all([prove(), prove()]);
  assert.deepEqual(a, b);
  assert.equal(state.made, 1);
});

test("a recent proof is given again, but never across the minimum gap", async () => {
  const { state, prove } = await setup();
  const first = await prove();
  state.time += 44;
  assert.deepEqual(await prove(), first);
  assert.equal(state.made, 1);
  state.time = START + 60;
  assert.equal((await prove()).body.observed_at, START + 60 - LAG);
  assert.equal(state.made, 2);
});

test("a failure pauses the prover instead of being repeated", async () => {
  const { state, prove } = await setup();
  const working = state.makeProof;
  state.makeProof = async () => {
    throw new Error("Reclaim is down");
  };
  assert.deepEqual(await prove(), {
    status: 502,
    body: { error: "proof_failed" },
  });
  state.makeProof = working;
  // Twenty rounds of a keeper, on this listing and another.
  for (let i = 0; i < 19; i += 1) {
    state.time += 15;
    assert.equal(
      (await prove(i % 2 ? LISTING : "mug-01")).body.error,
      "paused",
    );
  }
  assert.equal(state.made, 1);
  state.time += 15;
  assert.equal((await prove()).status, 200);
  assert.match(state.log[0] ?? "", /Reclaim is down/);
});

test("a malformed answer from Reclaim counts as a failure", async () => {
  const { state, prove } = await setup();
  state.makeProof = async () => ({ ...saved, signatures: [] });
  assert.equal((await prove()).body.error, "proof_failed");
  assert.equal((await prove()).body.error, "paused");
});

test("the daily limit holds across a restart and frees up after 24 hours", async () => {
  const first = await setup({ perDay: 2 });
  await first.prove("a");
  first.state.time += 100;
  await first.prove("b");
  const second = await setup({ perDay: 2, file: first.file });
  second.state.time = START + 200;
  assert.deepEqual(await second.prove("c"), {
    status: 429,
    body: { error: "daily_limit", retry_after: 86_200 },
  });
  assert.equal(second.state.made, 0);
  second.state.time = START + 86_400;
  assert.equal((await second.prove("c")).status, 200);
});

test("a failed attempt counts, and a damaged count stops the service", async () => {
  const { state, prove, file } = await setup({ perDay: 1 });
  state.makeProof = async () => {
    throw new Error("no");
  };
  await prove();
  state.time += 400;
  assert.equal((await prove()).body.error, "daily_limit");
  writeFileSync(file, '{"attempts":0}');
  assert.throws(() => new Quota(file, 1), /damaged/);
});

test("the request is exactly what our real proofs contain", () => {
  const { url, options, secretOptions } = proofRequest(LISTING);
  assert.deepEqual(
    { url, ...options, ...secretOptions },
    JSON.parse(saved.claimData.parameters),
  );
  assert.equal(pinnedStore(), "https://drop-back.app");
});

/** Runs a stand-in for zkfetch/prove.mjs. */
function run(code: string, timeoutMs = 5_000) {
  const file = join(folder(), "fake.mjs");
  writeFileSync(file, code);
  const program = pathToFileURL(file);
  return zkFetch("secret-token", proofRequest(LISTING), { program, timeoutMs });
}

test("the proof process gets the request and returns the proof", async () => {
  const proof = await run(
    `process.once("message", (m) => process.send({ proof: { url: m.url, token: process.env.RECLAIM_ORG_TOKEN } }, () => process.exit()));`,
  );
  assert.deepEqual(proof, {
    url: "https://drop-back.app/api/price/kb-7f3a",
    token: "secret-token",
  });
});

test("a proof process that fails, crashes or hangs is an error without the token", async () => {
  const error = `process.once("message", () => process.send({ error: "bad secret-token" }, () => process.exit()));`;
  await assert.rejects(run(error), /^Error: bad \[token\]$/);
  await assert.rejects(run("process.exit(3)"), /ended with code 3/);
  await assert.rejects(
    run("setInterval(() => {}, 1e3)", 300),
    /no proof after/,
  );
});

test("settings are checked", () => {
  const good = {
    RECLAIM_ORG_TOKEN: "secret-token",
    PROOF_USAGE_FILE: "/tmp/usage.json",
    PROOFS_PER_DAY: "20",
  };
  assert.equal(loadConfig(good).port, 8_090);
  for (const bad of [
    { RECLAIM_ORG_TOKEN: "" },
    { PROOF_USAGE_FILE: "" },
    { PROOFS_PER_DAY: "" }, // must be chosen, because quota is limited
    { PROOFS_PER_DAY: "0" },
    { PROOFS_PER_DAY: "1.5" },
    { PORT: "x" },
  ]) {
    assert.throws(
      () => loadConfig({ ...good, ...bad }),
      (error: Error) => !error.message.includes("secret-token"),
    );
  }
});
