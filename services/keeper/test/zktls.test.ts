import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, test } from "node:test";
import type { ZkTlsReading } from "@dropback/shared/zktls";
import { Keypair } from "@stellar/stellar-sdk";
import { loadConfig } from "../src/config.ts";
import { ZkTlsSource } from "../src/zktls.ts";

const LISTING = "kb-7f3a";
const READING: ZkTlsReading = {
  listing_id: LISTING,
  price_cents: 9_500,
  observed_at: 1_800_000_000,
  owner: "ab".repeat(20),
  session_id: "cd".repeat(16),
  signature: "ef".repeat(64),
  recovery_id: 1,
};

const open: Server[] = [];
afterEach(() => {
  for (const server of open.splice(0)) {
    server.close();
    server.closeAllConnections();
  }
});

/** A real HTTP server in place of the prover. */
async function setup(status = 200, answer: unknown = READING) {
  const state = {
    asked: [] as string[],
    submitted: [] as ZkTlsReading[],
    time: 1_800_000_010,
    refuse: "",
  };
  const server = createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    state.asked.push(`${request.method} ${request.url} ${text}`);
    response.writeHead(status).end(JSON.stringify(answer));
  });
  open.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const source = new ZkTlsSource({
    proverUrl: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    submit: async (reading) => {
      if (state.refuse) throw new Error(state.refuse);
      state.submitted.push(reading);
      return "hash";
    },
    now: () => state.time,
  });
  return { state, source };
}

test("asks the prover for one listing and submits its proof unchanged", async () => {
  const { state, source } = await setup();
  const proof = await source.prove(LISTING);
  assert.equal(proof.priceCents, 9_500);
  assert.equal(await proof.submit(), "hash");
  assert.deepEqual(state.submitted, [READING]);
  assert.deepEqual(state.asked, [`POST /prove {"listing_id":"${LISTING}"}`]);
});

test("allows for Reclaim's clock, first by assumption and then as measured", async () => {
  const { state, source } = await setup(200, {
    ...READING,
    clock_lag_secs: 105,
  });
  assert.equal(source.clock(), state.time - 120);
  const proof = await source.prove(LISTING);
  assert.equal(proof.observedAt, READING.observed_at);
  assert.equal(source.clock(), state.time - 105);
  await proof.submit();
});

test("the prover's refusal is passed on with its reason", async () => {
  const { source } = await setup(429, { error: "daily_limit" });
  await assert.rejects(source.prove(LISTING), /429 daily_limit/);
});

test("an answer about another listing or with odd fields is refused", async () => {
  for (const change of [
    { listing_id: "kb-0000" },
    { price_cents: 95.5 },
    { signature: "zz" },
    { recovery_id: 27 },
  ]) {
    const { source } = await setup(200, { ...READING, ...change });
    await assert.rejects(source.prove(LISTING), /invalid answer/);
  }
});

test("after attest rejects a proof, no more are bought for an hour", async () => {
  const { state, source } = await setup();
  state.refuse = "HostError: Error(Contract, #313)";
  await assert.rejects((await source.prove(LISTING)).submit(), /#313/);
  state.time += 3_599;
  await assert.rejects(source.prove(LISTING), /no more are made for an hour/);
  assert.equal(state.asked.length, 1);
  state.time += 1;
  await source.prove(LISTING);
});

test("other submission failures do not stop it", async () => {
  const { state, source } = await setup();
  state.refuse = "HostError: Error(Contract, #306)";
  await assert.rejects((await source.prove(LISTING)).submit(), /#306/);
  await source.prove(LISTING);
});

test("a keeper needs watchers or a prover", () => {
  const base = {
    KEEPER_SECRET: Keypair.random().secret(),
    CLAIM_CONTRACT_ID:
      "CA3EMXR6JOOTNP44T3OAJFMMMGKRRETDJKBLZP2RU3SIY4SDFAH54DU5",
    STORE_URL: "https://drop-back.app",
  };
  assert.throws(() => loadConfig(base), /WATCHER_URLS or PROVER_URL/);
  const config = loadConfig({ ...base, PROVER_URL: "http://127.0.0.1:8090" });
  assert.equal(config.proverUrl, "http://127.0.0.1:8090");
  assert.deepEqual(config.watcherUrls, []);
  assert.throws(() =>
    loadConfig({ ...base, PROVER_URL: "http://prover.example" }),
  );
});
