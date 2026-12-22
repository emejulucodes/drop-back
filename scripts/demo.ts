// `pnpm demo`: the whole product on Stellar testnet, from nothing. Needs only
// Node.js and pnpm. It makes new temporary accounts and its own copy of the
// contracts, so it uses no saved key and changes no file.
//
// SIMULATED: the token is tUSDC (our own test asset, because Circle's faucet
// cannot be automated), nothing is delivered, and this script plays the shopper,
// the store admin and the keeper. The payment is a real testnet transfer. All
// three watchers run on this computer.
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { Client as Attest } from "@dropback/bindings/attest";
import { Client as Claim } from "@dropback/bindings/claim";
import { Client as Policy } from "@dropback/bindings/policy";
import { Client as Pool } from "@dropback/bindings/pool";
import { centsToStroops } from "@dropback/shared";
import { Keypair, rpc } from "@stellar/stellar-sdk";
import { Client as TokenClient } from "@stellar/stellar-sdk/contract";
import { deploy } from "./lib/deploy.ts";
import { LocalServices, observe, type SignedPrice } from "./lib/local.ts";
import {
  clientOptions,
  ensureFunded,
  explorer,
  RPC_URL,
  send,
  sendExpectingFailure,
} from "./lib/network.ts";
import { giveTokens } from "./lib/till.ts";
import { StoreVisitor, transactionsIn } from "./lib/visitor.ts";

const PRODUCT = "keyboard"; // $120.00, drops to $95.00
const PAID_CENTS = 12_000n;
const LOW_CENTS = 9_500n;
const PAYOUT_CENTS = PAID_CENTS - LOW_CENTS;
const COMMISSION_CENTS = 600n; // 5% of the payment
const COMMISSION_TIMEOUT_MS = 60_000;
const FORGED_CENTS = 100n;

const startedAt = Date.now();
const results: { name: string; hash?: string }[] = [];
const heading = (text: string) => console.log(`\n== ${text}`);
function pass(name: string, hash?: string) {
  results.push({ name, hash });
  console.log(`PASS  ${name}${hash ? `\n      ${explorer("tx", hash)}` : ""}`);
}
const bytes = (hex: string) => Buffer.from(hex, "hex");
const unixNow = () => Math.floor(Date.now() / 1_000);

async function run() {
  // Readings carry this computer's time, and the contracts refuse a wrong one.
  const { headers } = await fetch(RPC_URL, { method: "POST" });
  const skew = Date.now() - Date.parse(headers.get("date") ?? "");
  assert(
    !(Math.abs(skew) > 30_000),
    `this computer's clock is ${Math.round(skew / 1_000)} seconds off`,
  );

  heading("1. New accounts and contracts on testnet");
  const [admin, issuer, shopper, anyone, store, relayer, till] = Array.from(
    { length: 7 },
    () => Keypair.random(),
  ) as [Keypair, Keypair, Keypair, Keypair, Keypair, Keypair, Keypair];
  const watchers = [1, 2, 3].map(() => Keypair.random());
  const [deployment] = await Promise.all([
    deploy(
      {
        admin,
        issuer,
        store,
        watchers: watchers.map((key) => key.publicKey()),
      },
      "pnpm demo",
    ),
    // `anyone` has no role in any contract. It sends the readings and claims.
    ensureFunded(anyone.publicKey()),
    ensureFunded(relayer.publicKey()),
    giveTokens(issuer, [
      { key: shopper, amount: "120" },
      { key: till, amount: "0" },
    ]),
  ]);
  const id = (name: string) => deployment.contracts[name]?.id ?? "";
  const asAnyone = clientOptions(anyone);
  const attest = new Attest({ ...asAnyone, contractId: id("attest") });
  const claim = new Claim({ ...asAnyone, contractId: id("claim") });
  const pool = new Pool({ ...asAnyone, contractId: id("pool") });
  const policy = new Policy({
    ...clientOptions(shopper),
    contractId: id("policy"),
  });
  const token = await TokenClient.from<{
    balance(args: { id: string }): Promise<{ result: bigint }>;
  }>({ ...asAnyone, contractId: deployment.token.contract });
  const balance = async (key = shopper) =>
    (await token.balance({ id: key.publicKey() })).result;
  pass(
    "four contracts deployed; pool funded with 1,000 tUSDC",
    deployment.transactions.fund_pool,
  );

  heading("2. Buy for $120.00 and protect the purchase");
  const services = new LocalServices();
  const storeUrl = await services.startStore(
    { signer: store, relayer, till },
    id("policy"),
  );
  const watcherUrls = await services.startWatchers(
    watchers,
    id("attest"),
    storeUrl,
  );
  const visitor = new StoreVisitor(storeUrl);
  const checkout = await visitor.checkout(PRODUCT);
  const order = await visitor.pay(checkout, shopper);
  assert.equal(await visitor.pay(checkout, shopper), order); // pays once
  assert.equal(await balance(), 0n);
  // The shop sends its commission by itself, soon after the payment.
  const deadline = Date.now() + COMMISSION_TIMEOUT_MS;
  let proofs: string[] = [];
  while (proofs.length < 2) {
    assert(Date.now() < deadline, "the shop sent no commission");
    await sleep(1_000);
    proofs = transactionsIn(await visitor.page(order));
  }
  const commission = centsToStroops(COMMISSION_CENTS);
  assert.equal(await balance(till), centsToStroops(PAID_CENTS) - commission);
  pass("the shop received exactly 120 tUSDC, once", proofs[0]);
  pass("the shop sent 6 tUSDC of it to the pool", proofs[1]);
  const signed = await visitor.receipt(order, shopper.publicKey());
  const { listing_id } = signed.receipt;
  assert.equal(signed.receipt.price_paid_cents, PAID_CENTS);
  const creation = await policy.create_policy(signed);
  const policy_id = creation.result.unwrap();
  pass("purchase protected", await send(creation));
  const { created_at } = (
    await policy.get_policy({ id: policy_id })
  ).result.unwrap();

  heading("3. The store drops the price to $95.00");
  await visitor.dropPrice(PRODUCT);
  // A reading counts only if it is newer than the policy.
  while (unixNow() <= Number(created_at)) await sleep(500);

  async function observeAll() {
    const observedAt = unixNow();
    const prices = await Promise.all(
      watcherUrls.map((url) => observe(url, listing_id, observedAt)),
    );
    for (const { price_cents } of prices) {
      assert.equal(BigInt(price_cents), LOW_CENTS);
    }
    return { observedAt, prices };
  }
  const submission = (
    observedAt: number,
    price_cents: bigint,
    prices: SignedPrice[],
  ) => ({
    listing_id,
    price_cents,
    observed_at: BigInt(observedAt),
    signatures: prices.slice(0, 2).map(({ public_key, signature }) => ({
      public_key: bytes(public_key),
      signature: bytes(signature),
    })),
  });

  const first = await observeAll();
  const firstCall = await attest.submit_watcher_reading(
    submission(first.observedAt, LOW_CENTS, first.prices),
  );
  // The watchers' real signatures, with the price changed afterwards.
  const forged = submission(first.observedAt, FORGED_CENTS, first.prices);
  await assert.rejects(
    async () => (await attest.submit_watcher_reading(forged)).result,
    /Error\(Crypto, InvalidInput\)/,
  );
  pass(
    "forged $1.00 reading rejected (this transaction failed, as it must)",
    await sendExpectingFailure(
      shopper, // not `anyone`, whose next transaction is already prepared
      firstCall,
      attest.spec.funcArgsToScVals("submit_watcher_reading", forged),
      "sceCrypto scecInvalidInput",
    ),
  );
  const first_reading = firstCall.result.unwrap();
  pass("first $95.00 reading, signed by two watchers", await send(firstCall));

  const gap = deployment.config.min_gap_secs;
  console.log(
    `      waiting ${gap} seconds (demo gap; the product rule is 24 hours)`,
  );
  while (unixNow() < first.observedAt + gap) await sleep(500);
  const second = await observeAll();
  services.stop();
  const secondCall = await attest.submit_watcher_reading(
    submission(second.observedAt, LOW_CENTS, second.prices),
  );
  const second_reading = secondCall.result.unwrap();
  pass("second $95.00 reading", await send(secondCall));

  heading("4. Claim");
  assert.equal(await balance(), 0n);
  const claimArgs = { policy_id, first_reading, second_reading };
  const claimCall = await claim.claim(claimArgs);
  const claimHash = await send(claimCall);
  assert.equal(await balance(), centsToStroops(PAYOUT_CENTS));
  pass("shopper received exactly 25 tUSDC", claimHash);

  const again = await claim.claim(claimArgs);
  assert(again.simulation && rpc.Api.isSimulationError(again.simulation));
  assert.match(again.simulation.error, /Error\(Contract, #401\)/);
  const againHash = await sendExpectingFailure(
    anyone,
    claimCall,
    claim.spec.funcArgsToScVals("claim", claimArgs),
    "contract 401", // the policy is no longer active
  );
  assert.equal(await balance(), centsToStroops(PAYOUT_CENTS));
  pass(
    "second claim rejected (this transaction failed, as it must)",
    againHash,
  );

  const { balance: left, reserved } = (await pool.exposure()).result.unwrap();
  assert.equal(
    left,
    centsToStroops(100_000n + COMMISSION_CENTS - PAYOUT_CENTS),
  );
  assert.equal(reserved, 0n);
  pass("the pool holds 981 tUSDC, and nothing is reserved");
}

let failure: unknown;
try {
  await run();
} catch (error) {
  failure = error;
}
heading("Summary");
for (const { name, hash } of results) {
  console.log(`PASS  ${name}${hash ? `\n      ${explorer("tx", hash)}` : ""}`);
}
const seconds = Math.round((Date.now() - startedAt) / 1_000);
if (failure) {
  console.error("FAIL ", failure);
  console.error(
    `\nDEMO FAILED after ${seconds} seconds. Testnet or Friendbot may be busy; it is safe to run again.`,
  );
} else {
  console.log(`\nDEMO PASSED in ${seconds} seconds.`);
}
process.exit(failure ? 1 : 0);
