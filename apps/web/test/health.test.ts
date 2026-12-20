import assert from "node:assert/strict";
import { test } from "node:test";
import {
  checkHealth,
  type HealthSources,
  type KeeperReport,
  parseKeeperReport,
} from "../lib/health.ts";

const USDC = 10_000_000n;
const REPORT: KeeperReport = {
  account: "keeper",
  claim_contract: "claim",
  round_age_secs: 9,
  sees_network: true,
  failed_claims: 0,
  proofs: { answering: 2, needed: 2 },
};
const POOL = {
  balance: 100n * USDC,
  reserved: 0n,
  maxExposureBps: 8_000,
  claimContract: "claim",
  token: "tUSDC",
};
const away = () => Promise.reject(new Error("simulated failure"));

async function check(change: Partial<HealthSources> = {}) {
  const health = await checkHealth({
    database: async () => "ok",
    pool: async () => POOL,
    keeper: async () => REPORT,
    accounts: ["till"],
    till: async () => 500n * USDC,
    feeMoney: async () => 9_000,
    lowPool: 10n * USDC,
    lowTill: 50n * USDC,
    now: () => 1_800_000_000,
    ...change,
  });
  const states = Object.fromEntries(
    health.checks.map(({ name, state }) => [name, state]),
  );
  return { ...health, states };
}
const keeper = (change: Partial<KeeperReport>) =>
  check({ keeper: async () => ({ ...REPORT, ...change }) });
const pool = (change: Partial<typeof POOL>) =>
  check({ pool: async () => ({ ...POOL, ...change }) });

test("everything works", async () => {
  const { checkedAt, checks, state } = await check();
  assert.equal(state, "ok");
  assert.equal(checkedAt, 1_800_000_000);
  assert.equal(checks.length, 6);
  assert(checks.every((one) => one.state === "ok"));
});

test("the pool is low before it is full", async () => {
  assert.equal((await pool({ reserved: 70n * USDC })).state, "ok");
  assert.equal((await pool({ reserved: 70n * USDC + 1n })).state, "low");
  assert.equal((await pool({ reserved: 80n * USDC })).state, "broken");
  // After a withdrawal or payouts, more than the limit can be promised.
  assert.equal((await pool({ reserved: 90n * USDC })).state, "broken");
  assert.equal((await pool({ balance: 0n })).state, "broken");
});

test("a keeper that stopped, hangs or serves other contracts", async () => {
  const name = "Automatic payouts";
  for (const { state, states } of [
    await check({ keeper: away }),
    await keeper({ round_age_secs: 301 }),
    await keeper({ claim_contract: "another" }),
    await keeper({ sees_network: false }),
    await keeper({ failed_claims: 1 }),
  ]) {
    assert.equal(state, "broken");
    assert.equal(states[name], "broken");
  }
  assert.equal((await keeper({ round_age_secs: 300 })).state, "ok");
});

test("too few watchers", async () => {
  const { states } = await keeper({ proofs: { answering: 1, needed: 2 } });
  assert.equal(states["Price checks"], "broken");
  assert.equal(states["Automatic payouts"], "ok");
});

test("without the network, the pool is unknown and not empty", async () => {
  const { state, states } = await check({ pool: away, till: away });
  assert.equal(state, "broken");
  assert.equal(states["Stellar test network"], "broken");
  assert.equal(states["The pool"], "unknown");
  assert.equal(states["The shop's accounts"], "unknown");
});

test("the database is away", async () => {
  assert.equal((await check({ database: away })).states["The shop"], "broken");
});

test("the accounts run low, the keeper's too", async () => {
  const name = "The shop's accounts";
  const poor = await check({
    feeMoney: async (account) => (account === "keeper" ? 49 : 9_000),
  });
  assert.equal(poor.states[name], "low");
  const till = await check({ till: async () => 49n * USDC });
  assert.equal(till.states[name], "low");
  assert.equal(till.state, "low");
});

test("a store without a keeper of its own does not blame one", async () => {
  const { checks, state } = await check({ keeper: undefined });
  assert.equal(state, "ok");
  assert.equal(checks.length, 4);
});

test("a strange answer is not a keeper's", () => {
  assert.deepEqual(parseKeeperReport(REPORT), REPORT);
  for (const strange of [
    undefined,
    {},
    { ...REPORT, proofs: {} },
    { ...REPORT, round_age_secs: "1" },
  ]) {
    assert.throws(() => parseKeeperReport(strange), /malformed/);
  }
});
