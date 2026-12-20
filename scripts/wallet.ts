// Presses "Protect this purchase" in desktop Chrome, on testnet, with a
// SIMULATED authenticator. It checks the page, the relayer and the contracts.
// It does not replace a test with a real passkey.
//
//   pnpm wallet:testnet [site]
//
// On the store of `pnpm dev -p 3200` it also tries what can go wrong, then starts
// three watchers and a keeper and waits for the payouts. On any other site it
// makes one purchase only, because each uses up part of the day's payout limit,
// and waits for that site's own watchers and keeper to pay it.
//
// PHONE=1 uses the size and touch of a phone (still desktop Chrome), and
// SCREENSHOTS=folder saves a picture of the protection at every step.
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

const BUTTON = "document.querySelector('[data-protect]')";
const ALERT = "document.querySelector('main [role=alert]')?.innerText";
const PROTECTED =
  "[...document.querySelectorAll('main a')].map((a) => a.href).find((href) => href.includes('/tx/'))";
const step = (name: string) =>
  `!!document.querySelector('[data-step=${name}][data-state=done]')`;

const chrome = await Chrome.start();
if (process.env.PHONE) await chrome.likePhone();
const picture = (name: string) =>
  process.env.SCREENSHOTS &&
  chrome.screenshot(`${process.env.SCREENSHOTS}/${name}.png`);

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
  // The page notices by itself that the network has recorded it.
  await chrome.until("document.body.innerText.includes('You are covered.')");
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

/** Lowers the price, and waits for a keeper to pay every purchase. */
async function expectPayouts(wallet: string, count: number, order: string) {
  assert.equal(await balanceOf(wallet), 0n);
  await chrome.open(order.replace("/orders/", "/protections/"));
  await picture("1-protected");
  await chrome.evaluate(
    `document.querySelector('form[action*="/${PRODUCT}/"]').requestSubmit()`,
  );
  await chrome.until(step("dropped"));
  const dropped = Date.now();
  const after = () => `${Math.round((Date.now() - dropped) / 1_000)} s`;
  await picture("2-dropped");
  if (isLocal) await startWatchersAndKeeper();
  // From here the page must move by itself.
  for (const [name, file] of [
    ["first", "3-first-reading"],
    ["waiting", ""],
    ["second", "4-second-reading"],
    ["paid", "5-paid"],
  ] as const) {
    await chrome.until(step(name), 180);
    console.log(`  the page shows "${name}" after ${after()}`);
    if (name === "first") {
      const timer = "document.querySelector('[role=timer]')?.innerText";
      const seconds = async () =>
        Number(/\d+/.exec(String(await chrome.until(timer)))?.[0]);
      const left = await seconds();
      await new Promise((resolve) => setTimeout(resolve, 2_500));
      const later = await seconds();
      assert(left - later >= 1 && left <= 60, `countdown: ${left}, ${later}`);
    }
    if (file) await picture(file);
  }
  assert.match(
    String(await chrome.evaluate("document.querySelector('h1').innerText")),
    /^The price fell to \$4\.80\. We have sent you \$1\.20\.$/,
  );
  await chrome.open(`${SITE}/protections`);
  await chrome.until(
    `document.querySelector('main').innerText.split('$1.20 sent to you').length === ${count + 1}`,
    180,
  );
  assert.equal(await balanceOf(wallet), 12_000_000n * BigInt(count));
  console.log(
    `✓ 1.20 tUSDC for each purchase reached ${wallet} after ${after()}`,
  );
}

async function startWatchersAndKeeper() {
  const keeper = Keypair.random();
  await server.fundAddress(keeper.publicKey());
  const services = new LocalServices();
  const watchers = await services.startWatchers(
    [1, 2, 3].map((n) => keyFromEnv(`WATCHER_${n}_SECRET`)),
    deployment.contracts.attest.id,
    SITE,
  );
  const { claim } = deployment.contracts;
  services.startKeeper("keeper", keeper, claim.id, SITE, watchers);
}

/** Opens the orders again in a browser that has only the passkey left. */
async function signIn(orders: number) {
  const button = "document.querySelector('[data-sign-in]')";
  await chrome.open(`${SITE}/orders`);
  await chrome.until(
    `${button} && Object.keys(${button}).some((key) => key.startsWith('__reactProps'))`,
  );
  await chrome.evaluate(`${button}.click()`);
  await chrome.until(
    "!!document.querySelector('form[action=\"/api/passkey/sign-out\"]')",
  );
  const links = `new Set([...document.querySelectorAll('main a[href^="/orders/"]')].map((a) => a.href)).size`;
  await chrome.until(`${links} === ${orders}`);
  console.log(`✓ the passkey opened ${orders} orders in an empty browser`);
}

let wallet = "";
await buy();
const firstOrder = String(await chrome.evaluate("location.href"));
if (isLocal) {
  await chrome.block(["*/api/relay"]);
  await expectRefused("the relayer cannot be reached", /went wrong/i);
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

  await chrome.forget(SITE);
  await buy();
  const thirdOrder = String(await chrome.evaluate("location.href"));
  await signIn(3);
  await chrome.open(thirdOrder);
  const third = await expectProtected("a purchase made before signing in");
  assert.equal(await ownerOf(third), wallet);
  await buy();
  await expectRefused("a fourth purchase", /3 purchases/);
} else {
  wallet = await ownerOf(await expectProtected("a first purchase"));
  await chrome.forget(SITE);
  await signIn(1);
}
assert.equal(await chrome.passkeyCount(), 1);
await chrome.open(`${SITE}/protections`);
const cards = "document.querySelectorAll('[data-protection]').length";
const expected = isLocal ? 3 : 1;
await chrome.until(`${cards} === ${expected}`);
console.log(`✓ the dashboard shows ${expected} protected`);
await expectPayouts(wallet, expected, firstOrder);
process.exit(0);
