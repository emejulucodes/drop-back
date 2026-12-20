import { formatUsdc } from "./format.ts";

export type State = "ok" | "low" | "broken" | "unknown";

export interface Check {
  name: string;
  state: State;
  text: string;
}

export interface Health {
  /** The worst state of all checks. What nobody can tell does not count. */
  state: Exclude<State, "unknown">;
  /** Unix seconds. */
  checkedAt: number;
  checks: Check[];
}

/** What the keeper's `GET /health` answers. */
export interface KeeperReport {
  account: string;
  claim_contract: string;
  round_age_secs: number;
  sees_network: boolean;
  failed_claims: number;
  proofs: { answering: number; needed: number };
}

export interface HealthSources {
  /** Fails if the database does not answer. */
  database(): Promise<unknown>;
  pool(): Promise<{
    balance: bigint;
    reserved: bigint;
    maxExposureBps: number;
    claimContract: string;
    token: string;
  }>;
  /** `undefined` if no keeper belongs to this store. */
  keeper?: () => Promise<KeeperReport>;
  /** The shop's own accounts, and the test money in the till, in stroops. */
  accounts: string[];
  till?: () => Promise<bigint>;
  /** What an account has for network fees, in XLM. */
  feeMoney(account: string): Promise<number>;
  /** Below this, the pool is low. In stroops. */
  lowPool: bigint;
  /** The same for the till. */
  lowTill: bigint;
  now?: () => number;
}

/** A round takes 15 seconds, and longer while it sends payouts. */
const KEEPER_STOPPED_SECS = 300;
const LOW_FEE_XLM = 50;

/** Asks every part how it is. Never fails: a part that fails is a finding. */
export async function checkHealth(sources: HealthSources): Promise<Health> {
  const [database, pool, keeper] = await Promise.all([
    attempt("the database", sources.database),
    attempt("the pool", sources.pool),
    sources.keeper && attempt("the keeper", sources.keeper),
  ]);
  const checks = [
    shop(database !== undefined),
    network(pool !== undefined),
    poolCheck(pool, sources.lowPool),
    ...(sources.keeper ? payouts(keeper, pool?.claimContract) : []),
    await accounts(sources, keeper?.account, pool?.token),
  ];
  const has = (state: State) => checks.some((check) => check.state === state);
  return {
    state: has("broken") ? "broken" : has("low") ? "low" : "ok",
    checkedAt: sources.now?.() ?? Math.floor(Date.now() / 1_000),
    checks,
  };
}

const shop = (answers: boolean): Check => ({
  name: "The shop",
  ...(answers
    ? { state: "ok", text: "Open. Orders are being saved." }
    : { state: "broken", text: "The shop cannot reach its records." }),
});

const network = (answers: boolean): Check => ({
  name: "Stellar test network",
  ...(answers
    ? { state: "ok", text: "Answering." }
    : {
        state: "broken",
        text: "Not answering us. Payments and payouts wait until it does.",
      }),
});

function poolCheck(
  pool: Awaited<ReturnType<HealthSources["pool"]>> | undefined,
  low: bigint,
): Check {
  const name = "The pool";
  if (!pool) {
    return {
      name,
      state: "unknown",
      text: "We cannot see it while the network does not answer.",
    };
  }
  const most = (pool.balance * BigInt(pool.maxExposureBps)) / 10_000n;
  const room = most > pool.reserved ? most - pool.reserved : 0n;
  const left = `${formatUsdc(room)} ${pool.token}`;
  if (room === 0n) {
    return {
      name,
      state: "broken",
      text: "Full. No new purchase can be protected. Existing ones still pay.",
    };
  }
  return room < low
    ? { name, state: "low", text: `Nearly full: room for ${left} more.` }
    : { name, state: "ok", text: `Room for ${left} more.` };
}

function payouts(
  keeper: KeeperReport | undefined,
  claimContract: string | undefined,
): Check[] {
  const name = "Automatic payouts";
  const checks = "Price checks";
  const late = "Payouts wait until it runs again.";
  if (!keeper || keeper.round_age_secs > KEEPER_STOPPED_SECS) {
    return [
      { name, state: "broken", text: `Our keeper has stopped. ${late}` },
      { name: checks, state: "unknown", text: "Only the keeper can tell." },
    ];
  }
  if (claimContract && keeper.claim_contract !== claimContract) {
    return [
      { name, state: "broken", text: "Our keeper serves another contract." },
    ];
  }
  const { answering, needed } = keeper.proofs;
  return [
    !keeper.sees_network
      ? {
          name,
          state: "broken",
          text: `Our keeper cannot reach the network. ${late}`,
        }
      : keeper.failed_claims > 0
        ? {
            name,
            state: "broken",
            text: `${keeper.failed_claims} due and not sent yet. We keep trying.`,
          }
        : {
            name,
            state: "ok",
            text: `Running. Last look at all protections: ${keeper.round_age_secs} seconds ago.`,
          },
    answering >= needed
      ? { name: checks, state: "ok", text: "Enough of them answer." }
      : {
          name: checks,
          state: "broken",
          text: `${answering} of the ${needed} that a payout needs are answering.`,
        },
  ];
}

async function accounts(
  { accounts, feeMoney, lowTill, till }: HealthSources,
  keeper: string | undefined,
  token = "test money",
): Promise<Check> {
  const name = "The shop's accounts";
  const all = [...accounts, ...(keeper ? [keeper] : [])];
  const [fees, money] = await Promise.all([
    attempt("the accounts", () => Promise.all(all.map(feeMoney))),
    till && attempt("the till", till),
  ]);
  if (!fees || (till && money === undefined)) {
    return { name, state: "unknown", text: "We cannot see them right now." };
  }
  if (fees.some((xlm) => xlm < LOW_FEE_XLM)) {
    return { name, state: "low", text: "Running out of network fees." };
  }
  if (money !== undefined && money < lowTill) {
    return {
      name,
      state: "low",
      text: `Only ${formatUsdc(money)} ${token} left for new visitors.`,
    };
  }
  return { name, state: "ok", text: "Enough for fees and new visitors." };
}

async function attempt<T>(
  name: string,
  ask: () => Promise<T>,
): Promise<T | undefined> {
  try {
    return await ask();
  } catch (error) {
    const reason = error instanceof Error ? error.message : String(error);
    console.error(`health: ${name}: ${reason}`);
    return undefined;
  }
}

/** Checks the shape, so that a strange answer counts as none. */
export function parseKeeperReport(value: unknown): KeeperReport {
  const { proofs, ...report } = Object(value);
  const { answering, needed } = Object(proofs);
  const isValid =
    typeof report.account === "string" &&
    typeof report.claim_contract === "string" &&
    typeof report.sees_network === "boolean" &&
    [report.round_age_secs, report.failed_claims, answering, needed].every(
      Number.isSafeInteger,
    );
  if (!isValid) throw new Error("the keeper's answer is malformed");
  return value as KeeperReport;
}
