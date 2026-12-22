// Pays and presses "Protect this purchase" in desktop Chrome, on testnet, with a
// SIMULATED authenticator. It checks the page, the relayer and the contracts.
// It does not replace a test with a real passkey.
//
//   pnpm wallet:testnet [site]
//
// On the store of `pnpm dev -p 3200` it also tries what can go wrong, then starts
// three watchers and a keeper and waits for the payouts. That store must use the
// development contracts: POLICY_CONTRACT_ID in .env set to the policy of
// deploy/dev.json, whose watcher keys are the three in .env. On any other site it
// makes one purchase only, because each uses up part of the day's payout limit,
// and waits for that site's own watchers and keeper to pay it. On
// https://24h.drop-back.app it waits only for the first reading.
//
// PHONE=1 uses the size and touch of a phone (still desktop Chrome), and
// SCREENSHOTS=folder saves a picture of the protection at every step.
import assert from "node:assert/strict";
import { Client as Policy } from "@dropback/bindings/policy";
import { scValToNative } from "@stellar/stellar-sdk";
import { Client as TokenClient } from "@stellar/stellar-sdk/contract";
import dev from "../deploy/dev.json" with { type: "json" };
import live from "../deploy/testnet.json" with { type: "json" };
import day from "../deploy/testnet-24h.json" with { type: "json" };
import { Chrome } from "./lib/chrome.ts";
import { startWatchersAndKeeper } from "./lib/local.ts";
import {
  clientOptions,
  keyFromEnv,
  PASSPHRASE,
  RPC_URL,
  send,
  server,
} from "./lib/network.ts";

const SITE = process.argv[2] ?? "http://localhost:3200";
const isLocal = new URL(SITE).hostname === "localhost";
// On the 24-hour version the second reading comes a day later, so this run
// stops at the first one.
const isDay = new URL(SITE).hostname.startsWith("24h.");
const deployment = isLocal ? dev : isDay ? day : live;
// PRODUCT=keyboard buys the $120.00 keyboard instead, PRODUCT=pencil the $4.00
// pencil. Prices are the catalogue's, before and after "Lower the price".
const PRICES = {
  notebook: [600, 480],
  keyboard: [12_000, 9_500],
  pencil: [400, 320], // within the $4.00 that the 24-hour shop gives
} as const;
const PRODUCT = (process.env.PRODUCT ?? "notebook") as keyof typeof PRICES;
assert(PRICES[PRODUCT], `PRODUCT must be one of ${Object.keys(PRICES)}`);
const [PAID_CENTS, LOW_CENTS] = PRICES[PRODUCT];
const dollars = (cents: number) => (cents / 100).toFixed(2);
const PAYOUT = dollars(PAID_CENTS - LOW_CENTS);

const BUTTON = "document.querySelector('[data-protect]')";
const PAY = "document.querySelector('[data-pay]')";
const ALERT = "document.querySelector('main [role=alert]')?.innerText";
const links = (where: string) =>
  `[...document.querySelectorAll('main a')].filter((a) => a.href.includes('/tx/') && ${where}a.closest('[data-payment]')).map((a) => a.href)[0]`;
const PAYMENT = links("");
const PROTECTED = links("!");
const step = (name: string) =>
  `!!document.querySelector('[data-step=${name}][data-state=done]')`;

const chrome = await Chrome.start();
if (process.env.PHONE) await chrome.likePhone();
const picture = (name: string) =>
  process.env.SCREENSHOTS &&
  chrome.screenshot(`${process.env.SCREENSHOTS}/${name}.png`);

const ORDERED =
  "location.pathname.startsWith('/orders/') && document.readyState === 'complete' && location.href";

/** Pays at the checkout with the passkey, and returns the order's address. */
async function buy(name = "a payment", trouble?: string): Promise<string> {
  const started = Date.now();
  await chrome.open(`${SITE}/checkout/${PRODUCT}`);
  if (trouble) await chrome.evaluate(trouble);
  await press(PAY);
  const result = String(await chrome.until(`${ALERT} ?? (${ORDERED})`, 90));
  assert.match(result, /\/orders\/[0-9a-f]{64}$/, name);
  const hash = String(await chrome.evaluate(PAYMENT)).slice(-64);
  await expectSuccess(name, hash);
  const seconds = ((Date.now() - started) / 1_000).toFixed(1);
  console.log(`✓ ${name} (${seconds} s) ${hash}`);
  payments.add(hash);
  return result;
}
const payments = new Set<string>();

async function expectUnpaid(name: string, message: RegExp) {
  await chrome.open(`${SITE}/checkout/${PRODUCT}`);
  await press(PAY);
  assert.match(String(await chrome.until(ALERT, 90)), message, name);
  console.log(`✓ ${name}`);
}

async function expectSuccess(name: string, hash: string) {
  const answer = await fetch(
    `https://horizon-testnet.stellar.org/transactions/${hash}`,
  );
  const { successful } = (await answer.json()) as { successful?: boolean };
  assert.equal(successful, true, `${name}: ${hash}`);
}

/** Presses a button. The page ignores clicks until its scripts are ready. */
async function press(button = BUTTON) {
  await chrome.until(
    `${button} && Object.keys(${button}).some((key) => key.startsWith('__reactProps'))`,
  );
  await chrome.evaluate(`${button}.click()`);
  await chrome.until(`!${button} || ${button}.disabled`);
}
const outcome = async () =>
  String(await chrome.until(`${ALERT} ?? ${PROTECTED}`, 60));

async function expectProtected(name: string) {
  const started = Date.now();
  await press();
  const result = await outcome();
  assert.match(result, /\/tx\/[0-9a-f]{64}$/, name);
  const hash = result.slice(-64);
  await expectSuccess(name, hash);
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

interface Token {
  balance(args: { id: string }): Promise<{ result: bigint }>;
  transfer(args: {
    from: string;
    to: string;
    amount: bigint;
  }): Promise<Parameters<typeof send>[0]>;
}

async function balanceOf(id: string): Promise<bigint> {
  const token = await TokenClient.from<Token>({
    ...NETWORK,
    contractId: deployment.token.contract,
  });
  return (await token.balance({ id })).result;
}

/** More test money than the shop gives, so that this run can buy more. */
async function topUp(to: string) {
  const issuer = keyFromEnv("TOKEN_ISSUER_SECRET");
  const token = await TokenClient.from<Token>({
    ...clientOptions(issuer),
    contractId: deployment.token.contract,
  });
  const from = issuer.publicKey();
  await send(await token.transfer({ from, to, amount: 200_000_000n }));
}

/** The next time the page asks for the passkey, the shopper says no. */
const cancelNext = () =>
  chrome.evaluate(`
    const ask = navigator.credentials.get;
    navigator.credentials.get = () => {
      navigator.credentials.get = ask;
      return Promise.reject(new DOMException("no", "NotAllowedError"));
    }`);

/** Lowers the price, and waits for a keeper to pay every purchase. */
async function expectPayouts(wallet: string, count: number, order: string) {
  const before = await balanceOf(wallet);
  await chrome.open(order.replace("/orders/", "/protections/"));
  await picture("1-protected");
  await chrome.evaluate(
    `document.querySelector('form[action*="/${PRODUCT}/"]').requestSubmit()`,
  );
  await chrome.until(step("dropped"));
  const dropped = Date.now();
  const after = () => `${Math.round((Date.now() - dropped) / 1_000)} s`;
  await picture("2-dropped");
  if (isLocal) await startWatchersAndKeeper(deployment, SITE);
  // From here the page must move by itself.
  for (const [name, file] of [
    ["first", "3-first-reading"],
    ["waiting", ""],
    ["second", "4-second-reading"],
    ["paid", "5-paid"],
  ] as const) {
    await chrome.until(step(name), 180);
    console.log(`  the page shows "${name}" after ${after()}`);
    if (name === "first" && isDay) {
      await picture(file);
      console.log("✓ the first reading; the second is due in 24 hours");
      return;
    }
    if (name === "first") {
      const timer = "document.querySelector('[role=timer]')?.innerText";
      const seconds = async () =>
        Number(/\d+/.exec(String(await chrome.until(timer)))?.[0]);
      // The AI watchers can take longer than the gap; then the wait is over.
      if ((await chrome.until(timer)) === "any moment now") {
        console.log("  the gap had passed before the first reading");
      } else {
        const left = await seconds();
        await new Promise((resolve) => setTimeout(resolve, 2_500));
        const later = await seconds();
        assert(left - later >= 1 && left <= 60, `countdown: ${left}, ${later}`);
      }
    }
    if (file) await picture(file);
  }
  assert.equal(
    String(await chrome.evaluate("document.querySelector('h1').innerText")),
    `The price fell to $${dollars(LOW_CENTS)}. We have sent you $${PAYOUT}.`,
  );
  await chrome.open(`${SITE}/protections`);
  await chrome.until(
    `document.querySelector('main').innerText.split('$${PAYOUT} sent to you').length === ${count + 1}`,
    180,
  );
  assert.equal(
    (await balanceOf(wallet)) - before,
    BigInt(PAID_CENTS - LOW_CENTS) * 100_000n * BigInt(count),
  );
  console.log(
    `✓ ${PAYOUT} tUSDC for each purchase reached ${wallet} after ${after()}`,
  );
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

/** A payment or a protection that the page could only report as lost. */
const CONNECTION = /lost the connection|went wrong/i;
let wallet = "";
let firstOrder = "";
if (isLocal) {
  await chrome.block(["*/api/relay"]);
  await expectUnpaid("the relayer cannot be reached", CONNECTION);
  await chrome.block([]);
  firstOrder = await buy("trying again finishes the same wallet, and pays");
  assert.equal(await chrome.passkeyCount(), 1);
  wallet = await ownerOf(await expectProtected("the first protection"));
  assert.equal(await balanceOf(wallet), 40_000_000n); // $10.00 less $6.00

  await chrome.open(`${SITE}/checkout/${PRODUCT}`);
  const refusal = "document.querySelector('[data-too-dear]')?.innerText";
  assert.match(String(await chrome.until(refusal)), /holds \$4\.00 of test/);
  console.log("✓ a wallet without enough money is not asked to pay");
  await topUp(wallet);
  await chrome.open(`${SITE}/checkout/${PRODUCT}`);
  await cancelNext();
  await press(PAY);
  assert.match(String(await chrome.until(ALERT)), /nothing was paid/);
  console.log("✓ the shopper cancels the payment");
  await buy("trying again after that");
  await cancelNext();
  await expectRefused("the shopper cancels the protection", /did not confirm/);
  const second = await expectProtected("trying again with the saved wallet");
  assert.equal(await ownerOf(second), wallet);
  assert.equal(await chrome.passkeyCount(), 1);

  await chrome.forget(SITE);
  await signIn(2);
  await buy("a payment after signing in, from the same wallet");
  const third = await expectProtected("a protection after signing in");
  assert.equal(await ownerOf(third), wallet);

  // The answer gets lost on the way back, after the network took the payment.
  // The page must find the payment by itself, and not pay again.
  const before = await balanceOf(wallet);
  const lostAnswer = `
    const original = window.fetch;
    window.fetch = async (url, options) => {
      const answer = await original(url, options);
      const isPayment = String(url).includes("/api/checkout/") && options?.method === "POST";
      if (!isPayment) return answer;
      window.fetch = original;
      throw new TypeError("the test lost the answer");
    }`;
  await buy("a lost answer: the page finds the payment by itself", lostAnswer);
  assert.equal(before - (await balanceOf(wallet)), 60_000_000n);
  await expectRefused("a fourth protection", /3 purchases/);
  assert.equal(payments.size, 4, "every order has its own payment");
} else {
  firstOrder = await buy("a first payment");
  wallet = await ownerOf(await expectProtected("a first protection"));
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
