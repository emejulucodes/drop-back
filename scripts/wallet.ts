// Presses "Protect this purchase" in desktop Chrome, on testnet, with a
// SIMULATED authenticator. It checks the page, the relayer and the contracts.
// It does not replace a test with a real passkey.
//
//   pnpm wallet:testnet [site]
//
// On the store of `pnpm dev -p 3200` it also tries what can go wrong, then starts
// three watchers and a keeper and waits for the payouts. On any other site it
// makes one purchase only, because each uses up part of the day's payout limit.
import assert from "node:assert/strict";
import { Client as Policy } from "@dropback/bindings/policy";
import { Keypair, scValToNative } from "@stellar/stellar-sdk";
import { Client as TokenClient } from "@stellar/stellar-sdk/contract";
import deployment from "../deploy/testnet.json" with { type: "json" };
import { Chrome } from "./lib/chrome.ts";
import { LocalServices } from "./lib/local.ts";
import { keyFromEnv, PASSPHRASE, RPC_URL, server } from "./lib/network.ts";

const SITE = process.argv[2] ?? "http://localhost:3200";
const isLocal = new URL(SITE).hostname === "localhost";
const PRODUCT = "notebook";

const BUTTON = "document.querySelector('main button.button')";
const ALERT = "document.querySelector('main [role=alert]')?.innerText";
const PROTECTED =
  "[...document.querySelectorAll('main [role=status] a')].map((a) => a.href).find((href) => href.includes('/tx/'))";

const chrome = await Chrome.start();

async function buy() {
  await chrome.open(`${SITE}/checkout/${PRODUCT}`);
  await chrome.evaluate("document.querySelector('main form').requestSubmit()");
  await chrome.until(
    "location.pathname.startsWith('/orders/') && document.readyState === 'complete'",
  );
}

/** Presses the button. The page ignores clicks until its scripts are ready. */
async function press() {
  await chrome.until(
    `${BUTTON} && Object.keys(${BUTTON}).some((key) => key.startsWith('__reactProps'))`,
  );
  await chrome.evaluate(`${BUTTON}.click()`);
  await chrome.until(`!${BUTTON} || ${BUTTON}.disabled`);
}
const outcome = async () =>
  String(await chrome.until(`${ALERT} ?? ${PROTECTED}`, 60));

async function expectProtected(name: string) {
  const started = Date.now();
  await press();
  const result = await outcome();
  assert.match(result, /\/tx\/[0-9a-f]{64}$/, name);
  const hash = result.slice(-64);
  const answer = await fetch(
    `https://horizon-testnet.stellar.org/transactions/${hash}`,
  );
  const { successful } = (await answer.json()) as { successful?: boolean };
  assert.equal(successful, true, `${name}: ${hash}`);
  const seconds = ((Date.now() - started) / 1_000).toFixed(1);
  console.log(`✓ ${name} (${seconds} s) ${hash}`);
  return hash;
}

async function expectRefused(name: string, message: RegExp) {
  await press();
  assert.match(await outcome(), message, name);
  console.log(`✓ ${name}`);
}

const NETWORK = { rpcUrl: RPC_URL, networkPassphrase: PASSPHRASE };

/** The wallet that a protection pays, as the contract recorded it. */
async function ownerOf(protectionTx: string): Promise<string> {
  const { policy } = deployment.contracts;
  const sent = await server.getTransaction(protectionTx);
  assert(sent.status === "SUCCESS" && sent.returnValue);
  const policies = new Policy({ ...NETWORK, contractId: policy.id });
  const id = scValToNative(sent.returnValue);
  return (await policies.get_policy({ id })).result.unwrap().owner;
}

async function balanceOf(id: string): Promise<bigint> {
  const token = await TokenClient.from<{
    balance(args: { id: string }): Promise<{ result: bigint }>;
  }>({ ...NETWORK, contractId: deployment.token.contract });
  return (await token.balance({ id })).result;
}

/** Lowers the price, and waits for the keeper to pay all three purchases. */
async function expectPayouts(wallet: string) {
  const keeper = Keypair.random();
  await server.fundAddress(keeper.publicKey());
  const services = new LocalServices();
  const watchers = await services.startWatchers(
    [1, 2, 3].map((n) => keyFromEnv(`WATCHER_${n}_SECRET`)),
    deployment.contracts.attest.id,
    SITE,
  );
  assert.equal(await balanceOf(wallet), 0n);
  await chrome.open(`${SITE}/admin`);
  await chrome.evaluate(
    `document.querySelector('form[action*="/${PRODUCT}/"]').requestSubmit()`,
  );
  await chrome.until("document.body.innerText.includes('Price dropped')");
  services.startKeeper(
    "keeper",
    keeper,
    deployment.contracts.claim.id,
    SITE,
    watchers,
  );
  await chrome.open(`${SITE}/protections`);
  await chrome.until(
    "document.querySelector('main').innerText.split('1.20 tUSDC paid').length === 4",
    150,
  );
  assert.equal(await balanceOf(wallet), 36_000_000n);
  console.log(`✓ 3 payouts of 1.20 tUSDC arrived in the wallet ${wallet}`);
}

let wallet = "";
await buy();
if (isLocal) {
  await chrome.block(["*/api/relay"]);
  await expectRefused("the relayer cannot be reached", /went wrong/);
  await chrome.block([]);
  wallet = await ownerOf(
    await expectProtected("trying again finishes the same wallet"),
  );
  assert.equal(await chrome.passkeyCount(), 1);

  await buy();
  await chrome.evaluate(`
    const original = navigator.credentials.get;
    navigator.credentials.get = () => {
      navigator.credentials.get = original;
      return Promise.reject(new DOMException("no", "NotAllowedError"));
    }`);
  await expectRefused("the shopper cancels", /did not confirm/);
  const second = await expectProtected("trying again with the saved wallet");
  assert.equal(await ownerOf(second), wallet);
  assert.equal(await chrome.passkeyCount(), 1);

  await buy();
  await chrome.open(await chrome.evaluate("location.href").then(String));
  await expectProtected("a third purchase");
  await buy();
  await expectRefused("a fourth purchase", /3 purchases/);
} else {
  await expectProtected("a first purchase");
}
assert.equal(await chrome.passkeyCount(), 1);
await chrome.open(`${SITE}/protections`);
const cards = "document.querySelectorAll('main section.card').length";
const expected = isLocal ? 3 : 1;
await chrome.until(`${cards} === ${expected}`);
console.log(`✓ the dashboard shows ${expected} protected`);
if (isLocal) await expectPayouts(wallet);
process.exit(0);
