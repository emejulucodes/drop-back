// Pays, protects and gets paid with a shopper's own Stellar wallet, in desktop
// Chrome, on testnet. The extension is SIMULATED (lib/simulated-wallet.ts): this
// does not replace a test with the real Varial.
//
//   pnpm own-wallet:testnet [site of a local store]
//
// The store must use the development contracts: POLICY_CONTRACT_ID in .env set
// to the policy of deploy/dev.json, whose watcher keys are the three in .env.
import assert from "node:assert/strict";
import { Client as TokenClient } from "@stellar/stellar-sdk/contract";
import deployment from "../deploy/dev.json" with { type: "json" };
import { Chrome } from "./lib/chrome.ts";
import { startWatchersAndKeeper } from "./lib/local.ts";
import { PASSPHRASE, RPC_URL } from "./lib/network.ts";
import { SimulatedWallet } from "./lib/simulated-wallet.ts";

const SITE = process.argv[2] ?? "http://localhost:3200";
const PRODUCT = "notebook"; // $6.00, and then $4.80
const ALERT = "document.querySelector('main [role=alert]')?.innerText";
const ORDERED =
  "location.pathname.startsWith('/orders/') && document.readyState === 'complete' && location.href";
const PAY = "[data-pay=own]";

const chrome = await Chrome.start();
const wallet = new SimulatedWallet();
const address = wallet.key.publicKey();

async function press(selector: string) {
  const button = `document.querySelector('${selector}')`;
  await chrome.until(
    `${button} && Object.keys(${button}).some((key) => key.startsWith('__reactProps'))`,
  );
  await chrome.evaluate(`${button}.click()`);
}

async function expectAlert(name: string, selector: string, message: RegExp) {
  await press(selector);
  assert.match(String(await chrome.until(ALERT, 60)), message, name);
  console.log(`✓ ${name}`);
}

async function balance(): Promise<bigint> {
  const token = await TokenClient.from<{
    balance(args: { id: string }): Promise<{ result: bigint }>;
  }>({
    rpcUrl: RPC_URL,
    networkPassphrase: PASSPHRASE,
    contractId: deployment.token.contract,
  });
  return (await token.balance({ id: address })).result;
}

const checkout = () => chrome.open(`${SITE}/checkout/${PRODUCT}`);
await checkout();
await expectAlert("a browser without the wallet", PAY, /no Varial wallet/);

await wallet.install(chrome);
await checkout();
wallet.passphrase = "Public Global Stellar Network ; September 2015";
await expectAlert("a wallet on the main network", PAY, /another network/);
wallet.passphrase = PASSPHRASE;

await checkout();
wallet.declineNext = true;
await expectAlert(
  "saying no to the test money",
  PAY,
  /said no.*nothing was pa/,
);

await checkout();
await press(PAY);
const order = String(await chrome.until(`${ALERT} ?? (${ORDERED})`, 90));
assert.match(order, /\/orders\/[0-9a-f]{64}$/);
assert.equal(await balance(), 40_000_000n); // $10.00 less $6.00
const payment = String(
  await chrome.evaluate(
    "document.querySelector('[data-payment] a[href*=\"/tx/\"]').href",
  ),
);
console.log(`✓ paid from a new account ${address}: ${payment.slice(-64)}`);

wallet.declineNext = true;
await expectAlert(
  "saying no to the protection",
  "[data-protect=own]",
  /said no.*nothing was protected/,
);
await press("[data-protect=own]");
await chrome.until("document.body.innerText.includes('You are covered.')", 90);
const lines = wallet.asked.filter((type) => type === "SUBMIT_TRANSACTION");
assert.equal(lines.length, 2, "the money is accepted once, after one refusal");
console.log("✓ protected");

await chrome.forget(SITE);
await chrome.open(`${SITE}/orders`);
await press("[data-sign-in-own]");
await chrome.until(`!!document.querySelector('main a[href^="/orders/"]')`, 30);
assert.equal(await chrome.passkeyCount(), 0);
console.log("✓ the wallet opened the order in an empty browser");
await expectAlert(
  "asking for more test money on the same day",
  "[data-more-money]",
  /today/,
);

await chrome.open(order.replace("/orders/", "/protections/"));
const dropped = Date.now();
await chrome.evaluate(
  `document.querySelector('form[action*="/${PRODUCT}/"]').requestSubmit()`,
);
await startWatchersAndKeeper(deployment, SITE);
await chrome.until(
  "document.querySelector('h1')?.innerText.includes('We have sent you $1.20')",
  180,
);
assert.equal(await balance(), 52_000_000n);
const links = await chrome.evaluate(
  "[...document.querySelectorAll('main a[href*=\"/tx/\"]')].map((a) => a.href.slice(-64)).join(' ')",
);
console.log(
  `✓ 1.20 tUSDC reached the wallet after ${Math.round((Date.now() - dropped) / 1_000)} s: ${links}`,
);
process.exit(0);
