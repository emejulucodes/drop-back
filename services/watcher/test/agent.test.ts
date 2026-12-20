// A real watcher and a real store page. Only the AI model is replaced, by a
// server that answers as Ollama does.
import assert from "node:assert/strict";
import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, test } from "node:test";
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
const message = (content: Json): Json => ({ choices: [{ message: content }] });
const calls = (name: string, input: unknown) =>
  message({
    content: "",
    tool_calls: [
      {
        id: "t1",
        type: "function",
        function: { name, arguments: JSON.stringify(input) },
      },
    ],
  });
const opens = (path: string) => calls("open_page", { path });
const says = (price: unknown) => calls("report_price", { price });
const LOOKS = opens(`/listings/${LISTING}`);

/** `turns` are the model's answers, over and over. */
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
      const turn = turns[asked.length % turns.length];
      asked.push(JSON.parse(text));
      response.writeHead(status, { "Content-Type": "application/json" });
      response.end(JSON.stringify(turn));
    }),
  );
  const agent = new PriceAgent({
    url: baseURL,
    model: "test-model",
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
  (asked[1] as { messages: { content: string }[] }).messages[3]?.content ?? "";

test("signs when the agent reads the same price on the page", async () => {
  const w = await setup([LOOKS, says("$6.40")]);
  const { body, status } = await w.observe();
  assert.equal(status, 200);
  assert.equal(body.price_cents, 640);
  assert.deepEqual(w.visited, [
    `/api/price/${LISTING}`,
    `/listings/${LISTING}`,
  ]);
  assert.match(toolResult(w.asked), /\$6\.40/);
  // The agent must find the price itself, so nobody tells it what to expect.
  assert.doesNotMatch(JSON.stringify(w.asked[0]), /640|6\.40/);
  assert.deepEqual((await w.health()).agent, {
    model: "test-model",
    works: true,
  });
});

test("does not sign when the agent reads another price", async () => {
  for (const price of ["$8.00", "$1.00", "$6.41", "$1,640.00"]) {
    const page = PAGE.replace("$6.40", price);
    const w = await setup([LOOKS, says(price)], page);
    assert.deepEqual(await w.observe(), {
      status: 409,
      body: { error: "agent_disagrees" },
    });
    assert.equal((await w.health()).agent.works, true);
  }
});

test("does not sign when the agent finds no clear price", async () => {
  const w = await setup([LOOKS, says("")]);
  const { body } = await w.observe();
  assert.deepEqual(body, { error: "agent_sees_no_price" });
});

test("does not believe a price that is on no page it opened", async () => {
  const cases: [Json[], string][] = [
    [[says("$6.40")], PAGE], // opened nothing
    [[opens("/nowhere-else"), says("$6.40")], "<p>Nothing here</p>"],
    [[LOOKS, says("$6.40")], PAGE.replace("$6.40", "$16.40")],
    [[LOOKS, says("$6.40")], PAGE.replace("$6.40", "$6.405")],
  ];
  for (const [turns, page] of cases) {
    const w = await setup(turns, page);
    assert.deepEqual((await w.observe()).body, { error: "agent_unavailable" });
  }
});

test("does not sign when the agent fails", async () => {
  const bad: [Json, number][] = [
    [{ error: { message: "model not found" } }, 404],
    [{}, 200],
    [message({ content: "It costs $6.40." }), 200], // never uses a tool
    [says(640), 200],
    [says("640"), 200],
    [says("about $6.40"), 200],
    [says("-$6.40"), 200],
    [calls("open_page", "nonsense"), 200],
    [calls("buy", {}), 200],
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
    const w = await setup([opens(path), says("$6.40")]);
    await w.observe();
    assert.match(toolResult(w.asked), /not a page of this shop/, path);
    assert.deepEqual(w.visited, [`/api/price/${LISTING}`]);
  }
});

test("refuses a page that is too long for the model", async () => {
  const w = await setup([LOOKS, says("$6.40")], PAGE + "word ".repeat(5_000));
  assert.deepEqual((await w.observe()).body, { error: "agent_unavailable" });
  assert.match(toolResult(w.asked), /too long/);
});

test("waits longer after each failure, so a fault does not keep the server busy", async () => {
  const w = await setup([LOOKS, says("$8.00")]);
  await w.observe();
  assert.deepEqual((await w.observe()).body, { error: "agent_waits" });
  assert.equal(w.asked.length, 2);
  w.pass(30);
  await w.observe();
  assert.equal(w.asked.length, 4);
  w.pass(30);
  assert.deepEqual((await w.observe()).body, { error: "agent_waits" });
  // One day of asking every 15 seconds.
  for (let i = 0; i < 5_000; i += 100) {
    w.pass(1_500);
    await w.observe();
  }
  assert.ok(w.asked.length < 120);
});

test("stops at the daily limit, says so, and goes on the next day", async (t) => {
  t.mock.method(console, "log", () => {}); // 200 equal lines
  const w = await setup([LOOKS, says("$6.40")]);
  for (let i = 0; i < 200; i += 1) {
    assert.equal((await w.observe()).status, 200);
  }
  assert.deepEqual((await w.observe()).body, { error: "agent_daily_limit" });
  assert.equal(w.asked.length, 400);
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
    pageText("<nav>From $1.00</nav><main id=x><p>$6.40</p></main><p>Help</p>"),
    "$6.40",
  );
  assert.equal(
    pageText("<p>Tea &amp; mugs&#x27; &#36;5 &copy;</p>"),
    "Tea & mugs' $5 &copy;",
  );
});
