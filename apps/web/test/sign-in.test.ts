import assert from "node:assert/strict";
import { test } from "node:test";
import { Keypair } from "@stellar/stellar-sdk";
import { POST as ordersRoute } from "../app/api/orders/route.ts";
import { POST as challengeRoute } from "../app/api/passkey/challenge/route.ts";
import { POST as sessionRoute } from "../app/api/passkey/session/route.ts";
import { POST as signOutRoute } from "../app/api/passkey/sign-out/route.ts";
import { getStore } from "../lib/server.ts";
import { sessionFrom } from "../lib/session.ts";
import { device, HOST, WALLET } from "./device.ts";

process.env.STORE_SIGNING_SECRET = Keypair.random().secret();
process.env.POLICY_CONTRACT_ID =
  "CCCMTC22FOGEBKR22TUHQVELSW6YPLSWBH7EQLS5QTCSGZGKP5RFT7NG";

const post = (path: string, body?: string, cookie = "", host = HOST) =>
  new Request(`https://${HOST}${path}`, {
    method: "POST",
    headers: { cookie, host },
    ...(body !== undefined && { body }),
  });
const cookieOf = (response: Response) =>
  response.headers.get("set-cookie")?.split(";")[0] ?? "";

async function buy(cookie = "") {
  const form = new Request(`https://${HOST}/api/orders`, {
    method: "POST",
    headers: { cookie, "content-type": "application/x-www-form-urlencoded" },
    body: "product=mug",
  });
  return cookieOf(await ordersRoute(form)) || cookie;
}
async function challenge(): Promise<string> {
  const response = await challengeRoute(post("/api/passkey/challenge"));
  return (await response.json()).challenge;
}
const ordersOf = async (cookie: string) =>
  (await getStore()).orders(sessionFrom(cookie));

/** Someone whose passkey opens the session of one order. */
async function shopper() {
  const { approve, publicKey } = device();
  const cookie = await buy();
  const credentialId = publicKey.slice(0, 20);
  await (await getStore()).linkPasskey(
    { credentialId, publicKey, wallet: WALLET },
    sessionFrom(cookie) ?? "",
  );
  const answer = async (options: Parameters<typeof approve>[0] = {}) =>
    JSON.stringify({
      ...approve({ challenge: await challenge(), ...options }),
      credentialId,
    });
  return { answer, cookie, credentialId, publicKey };
}

test("a passkey opens the orders in a browser without cookies", async () => {
  const { answer, cookie, credentialId, publicKey } = await shopper();
  const response = await sessionRoute(
    post("/api/passkey/session", await answer()),
  );
  assert.equal(response.status, 200);
  assert.equal(cookieOf(response), cookie);
  assert.match(response.headers.get("set-cookie") ?? "", /HttpOnly; SameSite/);
  assert.deepEqual(await response.json(), {
    credentialId,
    publicKey,
    wallet: WALLET,
  });
});

test("orders made before signing in come along", async () => {
  const { answer, cookie } = await shopper();
  const visit = await buy();
  const response = await sessionRoute(
    post("/api/passkey/session", await answer(), visit),
  );
  assert.equal(cookieOf(response), cookie);
  assert.equal((await ordersOf(cookie)).length, 2);
  assert.equal((await ordersOf(visit)).length, 0);
});

test("a wrong, old or repeated answer signs nobody in", async () => {
  const { answer } = await shopper();
  const status = async (body: string) => {
    const response = await sessionRoute(post("/api/passkey/session", body));
    if (!response.ok) assert.equal(response.headers.get("set-cookie"), null);
    return response.status;
  };
  const once = await answer();
  assert.equal(await status(once), 200);
  assert.equal(await status(once), 400);
  assert.equal(await status(await answer({ challenge: "invented" })), 400);
  assert.equal(
    await status(await answer({ origin: "https://copy.example" })),
    403,
  );
  const other = JSON.parse(await (await shopper()).answer());
  const mixed = { ...JSON.parse(await answer()), signature: other.signature };
  assert.equal(await status(JSON.stringify(mixed)), 403);
  const unknown = { ...JSON.parse(await answer()), credentialId: "nobody" };
  assert.equal(await status(JSON.stringify(unknown)), 404);
  for (const body of ["", "null", "{}", "x".repeat(9_000)]) {
    assert.equal(await status(body), 400);
  }
});

test("signing out needs a way back", async () => {
  const { cookie } = await shopper();
  const leave = (value: string) =>
    signOutRoute(post("/api/passkey/sign-out", undefined, value));
  const saved = await leave(cookie);
  assert.equal(saved.headers.get("location"), "/orders");
  assert.match(saved.headers.get("set-cookie") ?? "", /=; Path=\/; Max-Age=0/);
  assert.equal((await leave(await buy())).headers.get("set-cookie"), null);
});
