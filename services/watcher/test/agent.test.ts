// A real watcher and a real store page. Only the AI model is replaced, by a
// server that answers as the Claude API does, so that tests cost nothing.
import assert from "node:assert/strict";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, test } from "node:test";
import Anthropic from "@anthropic-ai/sdk";
import { priceBody } from "@dropback/shared";
import { Keypair } from "@stellar/stellar-sdk";
import { PriceAgent, pageText } from "../src/agent.ts";
import { createWatcher } from "../src/server.ts";

const LISTING = "mug-01";
const PAGE = `<html><head><title>x</title></head><body><script>var p = 1</script>
  <a href="/shop">Shop</a><h1>Two mugs</h1>
  <p><span>$6.40<s><span>Before: </span>$8.00</s></span></p></body></html>`;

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

type Json = Record<string, unknown>;
const opens = (path: string): Json => ({
  stop_reason: "tool_use",
  content: [{ type: "tool_use", id: "t1", name: "open_page", input: { path } }],
});
const says = (price_cents: unknown, evidence: unknown = "$6.40"): Json => ({
  stop_reason: "end_turn",
  content: [{ type: "text", text: JSON.stringify({ price_cents, evidence }) }],
});

/** `turns` are the model's answers. The last one repeats. */
async function setup(turns: Json[], page = PAGE, status = 200) {
  let now = 1_800_000_000;
  const asked: Json[] = [];
  const visited: string[] = [];
  const store: RequestListener = (request, response) => {
    visited.push(String(request.url));
    if (request.url?.startsWith("/api/price/")) {
      response.end(priceBody(LISTING, 640));
    } else response.end(page);
  };
  const storeUrl = await listen(createServer(store));
  const baseURL = await listen(
    createServer(async (request, response) => {
      let text = "";
      for await (const chunk of request) text += chunk;
      const turn = turns[Math.min(asked.length, turns.length - 1)];
      asked.push(JSON.parse(text));
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(
        JSON.stringify({
          id: "m",
          type: "message",
          role: "assistant",
          ...turn,
        }),
      );
    }),
  );
  const agent = new PriceAgent({
    client: new Anthropic({ apiKey: "not-a-key", baseURL }),
    storeUrl,
    timeoutMs: 2_000,
    now: () => now,
  });
  const url = await listen(
    createWatcher({
      key: Keypair.random(),
      domain: {
        networkPassphrase: "Test SDF Network ; September 2015",
        contractId: "CA3EMXR6JOOTNP44T3OAJFMMMGKRRETDJKBLZP2RU3SIY4SDFAH54DU5",
      },
      storeUrl,
      agent,
      now: () => now,
    }),
  );
  const observe = async () => {
    const response = await fetch(`${url}/observe`, {
      method: "POST",
      body: JSON.stringify({ listing_id: LISTING, observed_at: now }),
    });
    return { status: response.status, body: await response.json() };
  };
  const health = async () => (await fetch(`${url}/health`)).json();
  const pass = (seconds: number) => {
    now += seconds;
  };
  return { asked, health, observe, pass, visited };
}

/** What the tool gave back to the model, in its second request. */
const toolResult = (asked: Json[]) =>
  (asked[1] as { messages: { content: Json[] }[] }).messages[2]?.content[0];

test("signs when the agent reads the same price on the page", async () => {
  const w = await setup([opens(`/listings/${LISTING}`), says(640)]);
  const { body, status } = await w.observe();
  assert.equal(status, 200);
  assert.equal(body.price_cents, 640);
  assert.deepEqual(w.visited, [
    `/api/price/${LISTING}`,
    `/listings/${LISTING}`,
  ]);
  assert.match(String(toolResult(w.asked)?.content), /\$6\.40/);
  // The agent must find the price itself, so nobody tells it what to expect.
  assert.doesNotMatch(JSON.stringify(w.asked[0]), /640|6\.40/);
  assert.deepEqual((await w.health()).agent, {
    model: "claude-opus-5-5",
    works: true,
  });
});

test("does not sign when the agent reads another price", async () => {
  for (const price of [800, 100, 641]) {
    const w = await setup([says(price)]);
    assert.deepEqual(await w.observe(), {
      status: 409,
      body: { error: "agent_disagrees" },
    });
    assert.equal((await w.health()).agent.works, true);
  }
});

test("does not sign when the agent finds no clear price", async () => {
  const w = await setup([says(null, "no price")]);
  const { body } = await w.observe();
  assert.deepEqual(body, { error: "agent_sees_no_price" });
});

test("does not sign when the agent fails", async () => {
  const bad: [Json, number][] = [
    [{ type: "error", error: { type: "api_error", message: "down" } }, 400],
    [{ stop_reason: "refusal", content: [] }, 200],
    [{ stop_reason: "max_tokens", content: [] }, 200],
    [says("640"), 200],
    [says(6.4), 200],
    [says(-640), 200],
    [says(640, 5), 200],
    [
      { stop_reason: "end_turn", content: [{ type: "text", text: "$6.40" }] },
      200,
    ],
    [opens("/shop"), 200], // never answers
  ];
  for (const [turn, status] of bad) {
    const w = await setup([turn], PAGE, status);
    assert.deepEqual(
      await w.observe(),
      { status: 502, body: { error: "agent_unavailable" } },
      JSON.stringify(turn),
    );
    assert.ok(w.asked.length <= 5);
    assert.equal((await w.health()).agent.works, false);
  }
});

test("the agent can open pages of this shop only", async () => {
  for (const path of [
    "https://example.com/",
    "//example.com/",
    "http://127.0.0.1:1/",
    "/\\example.com/",
    "file:///etc/passwd",
  ]) {
    const w = await setup([opens(path), says(640)]);
    await w.observe();
    assert.equal(toolResult(w.asked)?.is_error, true, path);
    assert.deepEqual(w.visited, [`/api/price/${LISTING}`]);
  }
});

test("waits longer after each failure, so a fault costs little", async () => {
  const w = await setup([says(800)]);
  await w.observe();
  assert.deepEqual((await w.observe()).body, { error: "agent_waits" });
  assert.equal(w.asked.length, 1);
  w.pass(30);
  await w.observe();
  assert.equal(w.asked.length, 2);
  w.pass(30);
  assert.deepEqual((await w.observe()).body, { error: "agent_waits" });
  // One day of asking every 15 seconds.
  for (let i = 0; i < 5_000; i += 100) {
    w.pass(1_500);
    await w.observe();
  }
  assert.ok(w.asked.length < 60);
});

test("stops at the daily limit, says so, and goes on the next day", async (t) => {
  t.mock.method(console, "log", () => {}); // 200 equal lines
  const w = await setup([says(640)]);
  for (let i = 0; i < 200; i += 1) {
    assert.equal((await w.observe()).status, 200);
  }
  assert.deepEqual((await w.observe()).body, { error: "agent_daily_limit" });
  assert.equal(w.asked.length, 200);
  assert.equal((await w.health()).agent.works, false);
  w.pass(86_400);
  assert.equal((await w.observe()).status, 200);
  assert.equal((await w.health()).agent.works, true);
});

test("a page becomes plain words, with old prices marked", () => {
  assert.equal(
    pageText(PAGE),
    "[/shop] Shop\nTwo mugs\n$6.40 (crossed out: Before: $8.00)",
  );
  assert.equal(
    pageText("<p>Tea &amp; mugs&#x27; &#36;5 &copy;</p>"),
    "Tea & mugs' $5 &copy;",
  );
});
