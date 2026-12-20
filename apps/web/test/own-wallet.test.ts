import assert from "node:assert/strict";
import { test } from "node:test";
import { transferApproval } from "@dropback/shared/transfer";
import {
  authorizeEntry,
  hash,
  Keypair,
  Networks,
  xdr,
} from "@stellar/stellar-sdk";
import { POST as challengeRoute } from "../app/api/passkey/challenge/route.ts";
import { POST as passkeyRoute } from "../app/api/passkey/session/route.ts";
import { POST as moreRoute } from "../app/api/wallet/more/route.ts";
import { POST as sessionRoute } from "../app/api/wallet/session/route.ts";
import { getStore } from "../lib/server.ts";
import { sessionFrom } from "../lib/session.ts";
import { readApproval } from "../lib/wallet/approval.ts";
import { signInMessage } from "../lib/wallet/wallet-message.ts";
import { HOST } from "./device.ts";
import { buy, startFakeNetwork, TOKEN } from "./shop.ts";

const network = startFakeNetwork();
const SITE = { host: HOST, networkPassphrase: Networks.TESTNET as string };

const post = (path: string, body?: object, cookie = "", host = HOST) =>
  new Request(`https://${HOST}${path}`, {
    method: "POST",
    headers: { cookie, host },
    ...(body && { body: JSON.stringify(body) }),
  });

/** A payment that `from` has to approve, signed by `key`. */
async function payment(from: Keypair, key = from) {
  const to = Keypair.random().publicKey();
  const transfer = { token: TOKEN, to, stroops: 80_000_000n };
  const entry = await authorizeEntry(
    transferApproval(transfer, from.publicKey()),
    async (_, payload) => ({
      signature: key.sign(payload),
      publicKey: key.publicKey(),
    }),
    100,
    Networks.TESTNET,
  );
  return { text: entry.toXdr("base64"), to };
}

test("an own wallet's approval names the wallet and the call", async () => {
  const wallet = Keypair.random();
  const { text, to } = await payment(wallet);
  const address = wallet.publicKey();
  assert.deepEqual(readApproval(text, undefined, SITE), {
    contractId: TOKEN,
    name: "transfer",
    args: [address, to, 80_000_000n],
    passkey: {
      credentialId: address,
      publicKey: address,
      wallet: { contractId: address },
    },
  });
});

test("nobody can pass off another person's wallet as their own", async () => {
  const victim = Keypair.random();
  const { text } = await payment(victim, Keypair.random());
  assert.equal(readApproval(text, undefined, SITE), undefined);
  const real = (await payment(victim)).text;
  const elsewhere = { ...SITE, networkPassphrase: Networks.PUBLIC };
  assert.equal(readApproval(real, undefined, elsewhere), undefined);
  // The signature of one payment does not fit another one.
  const signed = xdr.SorobanAuthorizationEntry.fromXdr(real, "base64");
  const other = xdr.SorobanAuthorizationEntry.fromXdr(
    (await payment(victim)).text,
    "base64",
  );
  const mixed = new xdr.SorobanAuthorizationEntry({
    credentials: signed.credentials,
    rootInvocation: other.rootInvocation,
  });
  assert.equal(readApproval(mixed.toXdr("base64"), undefined, SITE), undefined);
});

/** Someone whose own wallet opens the session of one order. */
async function shopper() {
  const key = Keypair.random();
  const address = key.publicKey();
  const { cookie } = await buy(["mug"]);
  await (await getStore()).linkPasskey(
    {
      credentialId: address,
      publicKey: address,
      wallet: { contractId: address },
    },
    sessionFrom(cookie) ?? "",
  );
  return { address, cookie, key };
}

async function answer(key: Keypair, { host = HOST, signer = key } = {}) {
  const asked = await challengeRoute(post("/api/passkey/challenge"));
  const { challenge } = await asked.json();
  const text = `Stellar Signed Message:\n${signInMessage(host, challenge)}`;
  const signature = signer.sign(hash(new TextEncoder().encode(text)));
  return {
    address: key.publicKey(),
    challenge,
    signature: Buffer.from(signature).toString("base64"),
  };
}

test("an own wallet opens its orders in a browser without cookies", async () => {
  const { cookie, key } = await shopper();
  const response = await sessionRoute(
    post("/api/wallet/session", await answer(key)),
  );
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("set-cookie")?.split(";")[0], cookie);
});

test("a wrong, old or repeated answer signs nobody in", async () => {
  const { address, key } = await shopper();
  const status = async (body: object) => {
    const response = await sessionRoute(post("/api/wallet/session", body));
    if (!response.ok) assert.equal(response.headers.get("set-cookie"), null);
    return response.status;
  };
  const once = await answer(key);
  assert.equal(await status(once), 200);
  assert.equal(await status(once), 400);
  assert.equal(
    await status(await answer(key, { signer: Keypair.random() })),
    403,
  );
  assert.equal(await status(await answer(key, { host: "copy.example" })), 403);
  assert.equal(await status(await answer(Keypair.random())), 404);
  assert.equal(await status({ address, challenge: 1 }), 400);
  // Nor does the route for passkeys take an address for a key.
  const asked = await challengeRoute(post("/api/passkey/challenge"));
  const { challenge } = await asked.json();
  const client = JSON.stringify({ type: "webauthn.get", challenge });
  const forged = await passkeyRoute(
    post("/api/passkey/session", {
      credentialId: address,
      authenticatorData: "",
      clientData: Buffer.from(client).toString("base64url"),
      signature: "",
    }),
  );
  assert.equal(forged.status, 403);
});

test("a passkey under a wallet's address does not catch its owner", async () => {
  const victim = Keypair.random();
  const { cookie } = await buy(["mug"]);
  await (await getStore()).linkPasskey(
    {
      credentialId: victim.publicKey(),
      publicKey: "someone-else",
      wallet: { contractId: victim.publicKey() },
    },
    sessionFrom(cookie) ?? "",
  );
  const response = await sessionRoute(
    post("/api/wallet/session", await answer(victim)),
  );
  assert.equal(response.status, 404);
});

test("more test money goes to the visitor's own wallet only", async () => {
  const { cookie } = await shopper();
  const ask = async (value: string) =>
    (await moreRoute(post("/api/wallet/more", undefined, value))).status;
  const before = network.sent.size;
  assert.equal(await ask(""), 404);
  assert.equal(await ask((await buy(["mug"])).cookie), 404, "no wallet yet");
  const paid = network.sent.size;
  assert.ok(paid > before);
  assert.equal(await ask(cookie), 200);
  assert.equal(await ask(cookie), 409, "once a day");
  assert.equal(network.sent.size, paid + 1);
});
