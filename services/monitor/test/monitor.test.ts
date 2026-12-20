import assert from "node:assert/strict";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, test } from "node:test";
import { loadConfig } from "../src/config.ts";
import { Monitor, type Problems } from "../src/monitor.ts";
import { lookAt } from "../src/site.ts";
import { Telegram } from "../src/telegram.ts";

const HOUR = 3_600_000;

function setup() {
  const state = {
    problems: new Map() as Problems,
    sent: [] as string[],
    isOffline: false,
    time: 0,
  };
  const monitor = new Monitor({
    site: "https://shop.example",
    look: async () => state.problems,
    send: async (message) => {
      if (state.isOffline) throw new Error("not sent");
      state.sent.push(message);
    },
    now: () => state.time,
  });
  return { monitor, state };
}
const KEEPER: Problems = new Map([["Automatic payouts", "It has stopped."]]);

test("says nothing while everything works", async () => {
  const { monitor, state } = setup();
  for (let i = 0; i < 5; i++) await monitor.round();
  assert.deepEqual(state.sent, []);
});

test("one bad answer is no news, two are, and it says so once", async () => {
  const { monitor, state } = setup();
  state.problems = KEEPER;
  await monitor.round();
  state.problems = new Map();
  await monitor.round();
  state.problems = KEEPER;
  await monitor.round();
  assert.deepEqual(state.sent, []);
  for (let i = 0; i < 5; i++) await monitor.round();
  assert.deepEqual(state.sent, [
    "https://shop.example\nPROBLEM: Automatic payouts. It has stopped.",
  ]);
});

test("says when it works again, and then starts afresh", async () => {
  const { monitor, state } = setup();
  state.problems = KEEPER;
  for (let i = 0; i < 2; i++) await monitor.round();
  state.problems = new Map();
  for (let i = 0; i < 4; i++) await monitor.round();
  assert.deepEqual(state.sent.slice(1), [
    "https://shop.example\nWORKS AGAIN: Automatic payouts.",
  ]);
  state.problems = KEEPER;
  for (let i = 0; i < 2; i++) await monitor.round();
  assert.equal(state.sent.length, 3);
});

test("reminds after six hours", async () => {
  const { monitor, state } = setup();
  state.problems = KEEPER;
  for (let i = 0; i < 2; i++) await monitor.round();
  state.time = 6 * HOUR - 1;
  await monitor.round();
  assert.equal(state.sent.length, 1);
  state.time = 6 * HOUR;
  await monitor.round();
  assert.equal(state.sent.length, 2);
});

test("repeats a message that did not arrive", async () => {
  const { monitor, state } = setup();
  state.problems = KEEPER;
  state.isOffline = true;
  await monitor.round();
  await assert.rejects(monitor.round(), /not sent/);
  state.isOffline = false;
  await monitor.round();
  assert.equal(state.sent.length, 1);
  state.problems = new Map();
  state.isOffline = true;
  await monitor.round();
  await assert.rejects(monitor.round(), /not sent/);
  state.isOffline = false;
  await monitor.round();
  assert.match(state.sent[1] ?? "", /WORKS AGAIN/);
});

const open: Server[] = [];
afterEach(() => {
  for (const server of open.splice(0)) {
    server.close();
    server.closeAllConnections();
  }
});

async function serve(status: number, body: string) {
  const asked: string[] = [];
  const server = createServer(async (request, response) => {
    let text = "";
    for await (const chunk of request) text += chunk;
    asked.push(`${request.method} ${request.url} ${text}`);
    response.writeHead(status).end(body);
  });
  open.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  const { port } = server.address() as AddressInfo;
  return { asked, url: `http://127.0.0.1:${port}` };
}

test("reads the problems from the site, also with its 503", async () => {
  const check = (name: string, state: string) => ({ name, state, text: name });
  const { url } = await serve(
    503,
    JSON.stringify({
      checks: [
        check("a", "ok"),
        check("b", "low"),
        check("c", "broken"),
        check("d", "unknown"),
      ],
    }),
  );
  assert.deepEqual([...(await lookAt(url)).keys()], ["b", "c"]);
});

test("a site that is away or answers nonsense is a problem", async () => {
  const { url } = await serve(502, "<html>Back in a moment</html>");
  assert.match([...(await lookAt(url)).values()][0] ?? "", /answered 502/);
  assert.equal((await lookAt("http://127.0.0.1:9")).size, 1);
});

test("sends through Telegram, and its errors never show the token", async () => {
  const good = await serve(200, '{"ok":true,"result":{}}');
  await new Telegram("1:secret", good.url).send("42", "hello");
  assert.deepEqual(good.asked, [
    'POST /bot1:secret/sendMessage {"chat_id":"42","text":"hello"}',
  ]);
  const bad = await serve(400, '{"ok":false,"description":"chat not found"}');
  for (const api of [bad.url, "http://127.0.0.1:9"]) {
    await assert.rejects(
      new Telegram("1:secret", api).send("42", "hello"),
      (error: Error) => !String(error.stack).includes("secret"),
    );
  }
});

test("finds the chats that wrote to the bot", async () => {
  const from = (id: number) => ({ message: { chat: { id } } });
  const { url } = await serve(
    200,
    JSON.stringify({ ok: true, result: [from(7), from(7), {}, from(-8)] }),
  );
  assert.deepEqual(await new Telegram("1:a", url).chats(), ["7", "-8"]);
});

test("checks its settings without repeating a secret", () => {
  const SITES = "https://a.example,https://b.example";
  assert.deepEqual(loadConfig({ SITES, TELEGRAM_BOT_TOKEN: "" }), {
    sites: SITES.split(","),
  });
  assert.throws(() => loadConfig({}), /SITES/);
  assert.throws(
    () => loadConfig({ SITES, TELEGRAM_BOT_TOKEN: "hidden value" }),
    (error: Error) => !error.message.includes("hidden"),
  );
  assert.throws(
    () =>
      loadConfig({ SITES, TELEGRAM_BOT_TOKEN: "1:a", TELEGRAM_CHAT_ID: "me" }),
    /TELEGRAM_CHAT_ID/,
  );
});
