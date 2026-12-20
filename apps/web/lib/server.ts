import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk";
import deployment from "../../../deploy/testnet.json" with { type: "json" };
import { type Database, openDatabase } from "./data/database.ts";
import { MemoryRepository } from "./data/memory-repository.ts";
import { PostgresRepository } from "./data/postgres-repository.ts";
import type { StoreRepository } from "./data/repository.ts";
import {
  checkHealth,
  type Health,
  type HealthSources,
  parseKeeperReport,
} from "./health.ts";
import { Chain } from "./network/chain.ts";
import { EventHistory } from "./network/event-history.ts";
import { rpcServer, TESTNET_RPC_URL } from "./network/rpc.ts";
import { Commissions } from "./payments/commissions.ts";
import { FeePayer } from "./payments/fee-payer.ts";
import { type PaymentNetwork, Payments } from "./payments/payments.ts";
import { Sender } from "./payments/sender.ts";
import { Till } from "./payments/till.ts";
import { PRODUCTS } from "./shop/catalogue.ts";
import { OwnerAccess } from "./shop/owner.ts";
import { capCents, toStroops } from "./shop/rules.ts";
import { Store } from "./shop/store.ts";
import { VisitorLimit } from "./shop/visitor-limit.ts";
import { Challenges } from "./wallet/passkey.ts";

// Next.js may load this file more than once in one process, so the store is
// kept where every copy finds the same one.
const shared = globalThis as {
  dropbackHealth?: { until: number; health: Promise<Health> };
  dropbackDatabase?: Promise<Database>;
  dropbackChallenges?: Challenges;
  dropbackSignInLimit?: VisitorLimit;
  dropbackRepository?: Promise<StoreRepository>;
  dropbackPayments?: Promise<Payments>;
  dropbackOwnerAccess?: OwnerAccess;
  dropbackCommissions?: Promise<Commissions>;
  dropbackTill?: Till;
  dropbackStarterLimit?: VisitorLimit;
  dropbackStore?: Promise<Store>;
  dropbackChain?: Promise<Chain>;
  dropbackFeePayer?: FeePayer;
  dropbackReceiptLimit?: VisitorLimit;
  dropbackRelayLimit?: VisitorLimit;
};

const RECEIPTS_PER_ADDRESS = 6;
/** A purchase and its protection need two or three. The rest is for retries. */
const RELAYS_PER_ADDRESS = 36;
const SIGN_INS_PER_ADDRESS = 100;
/** New wallets that get test money, so that one visitor cannot take it all. */
const STARTERS_PER_ADDRESS = 3;

export function getReceiptLimit(): VisitorLimit {
  shared.dropbackReceiptLimit ??= new VisitorLimit(RECEIPTS_PER_ADDRESS);
  return shared.dropbackReceiptLimit;
}

export function getRelayLimit(): VisitorLimit {
  shared.dropbackRelayLimit ??= new VisitorLimit(RELAYS_PER_ADDRESS);
  return shared.dropbackRelayLimit;
}

export function getSignInLimit(): VisitorLimit {
  shared.dropbackSignInLimit ??= new VisitorLimit(SIGN_INS_PER_ADDRESS);
  return shared.dropbackSignInLimit;
}

export function getStarterLimit(): VisitorLimit {
  shared.dropbackStarterLimit ??= new VisitorLimit(STARTERS_PER_ADDRESS);
  return shared.dropbackStarterLimit;
}

export function getChallenges(): Challenges {
  shared.dropbackChallenges ??= new Challenges();
  return shared.dropbackChallenges;
}

/** Nobody can change the main shop unless OWNER_PASSKEYS is set. */
export function getOwnerAccess(): OwnerAccess {
  shared.dropbackOwnerAccess ??= new OwnerAccess(
    (process.env.OWNER_PASSKEYS ?? "").split(",").filter(Boolean),
  );
  return shared.dropbackOwnerAccess;
}

/** `undefined` if this store keeps everything in memory. */
async function getDatabase(): Promise<Database | undefined> {
  const url = process.env.DATABASE_URL;
  if (!url) return undefined;
  shared.dropbackDatabase ??= openDatabase(url).catch((error) => {
    shared.dropbackDatabase = undefined; // try again on the next request
    throw error;
  });
  return shared.dropbackDatabase;
}

export function getStore(): Promise<Store> {
  shared.dropbackStore ??= createStore().catch((error) => {
    shared.dropbackStore = undefined; // try again on the next request
    throw error;
  });
  return shared.dropbackStore;
}

/** The contracts that this store's receipts are for. */
export function getChain(): Promise<Chain> {
  shared.dropbackChain ??= connectChain().catch((error) => {
    shared.dropbackChain = undefined; // try again on the next request
    throw error;
  });
  return shared.dropbackChain;
}

async function connectChain(): Promise<Chain> {
  const database = await getDatabase();
  return Chain.connect({
    policyContractId: policyContractId(),
    networkPassphrase: networkPassphrase(),
    rpcUrl: rpcUrl(),
    ...(database && {
      history: new EventHistory(database, policyContractId()),
    }),
  });
}

/** Pays shoppers' network fees. `undefined` if RELAYER_SECRET is not set. */
export function getFeePayer(): FeePayer | undefined {
  const secret = process.env.RELAYER_SECRET;
  if (!secret) return undefined;
  shared.dropbackFeePayer ??= new FeePayer(
    new Sender(secret, rpcUrl(), networkPassphrase()),
    policyContractId(),
  );
  return shared.dropbackFeePayer;
}

/** The shop's own money. `undefined` if TILL_SECRET is not set. */
export function getTill(): Till | undefined {
  const secret = process.env.TILL_SECRET;
  if (!secret) return undefined;
  shared.dropbackTill ??= new Till(
    new Sender(secret, rpcUrl(), networkPassphrase()),
  );
  return shared.dropbackTill;
}

/** Whether this store has the two accounts that a payment needs. */
export const canTakePayments = () =>
  getTill() !== undefined && getFeePayer() !== undefined;

export function getPayments(): Promise<Payments> {
  shared.dropbackPayments ??= createPayments().catch((error) => {
    shared.dropbackPayments = undefined; // try again on the next request
    throw error;
  });
  return shared.dropbackPayments;
}

async function createPayments(): Promise<Payments> {
  return new Payments({
    repository: await getRepository(),
    network: await paymentNetwork(),
    starterCents: starterCents(),
    startersPerDay: wholeNumber("STARTERS_PER_DAY", 50),
  });
}

export function getCommissions(): Promise<Commissions> {
  shared.dropbackCommissions ??= createCommissions().catch((error) => {
    shared.dropbackCommissions = undefined; // try again on the next request
    throw error;
  });
  return shared.dropbackCommissions;
}

async function createCommissions(): Promise<Commissions> {
  const till = getTill();
  if (!till) throw new Error("commissions need TILL_SECRET");
  const { pool } = (await getChain()).contracts;
  return new Commissions(await getRepository(), {
    contribute: (stroops, onSigned) => till.contribute(pool, stroops, onSigned),
    outcome: (tx, validUntil) => till.outcome(tx, validUntil),
  });
}

/** Visitors within this time share one look, so that nobody can make us busy. */
const HEALTH_MS = 10_000;

export function getHealth(now = Date.now()): Promise<Health> {
  if (!shared.dropbackHealth || now >= shared.dropbackHealth.until) {
    const health = checkHealth(healthSources());
    shared.dropbackHealth = { until: now + HEALTH_MS, health };
  }
  return shared.dropbackHealth.health;
}

function healthSources(): HealthSources {
  const { KEEPER_URL } = process.env;
  const server = rpcServer(rpcUrl());
  const till = getTill();
  const secrets = [process.env.RELAYER_SECRET, process.env.TILL_SECRET];
  return {
    database: async () => (await getDatabase())?.query("SELECT 1") ?? "memory",
    pool: async () => {
      const chain = await getChain();
      return {
        ...(await chain.pool()),
        claimContract: chain.contracts.claim,
        token: chain.token,
      };
    },
    ...(KEEPER_URL && {
      keeper: async () => {
        const response = await fetch(`${KEEPER_URL}/health`, {
          redirect: "error",
          signal: AbortSignal.timeout(6_000),
        });
        return parseKeeperReport(await response.json());
      },
    }),
    accounts: secrets.flatMap((secret) =>
      secret ? [Keypair.fromSecret(secret).publicKey()] : [],
    ),
    ...(till && {
      till: async () => (await getChain()).balance(till.address),
    }),
    feeMoney: async (account) =>
      Number((await server.getAccountEntry(account)).balance) / 10_000_000,
    // Room for four of the dearest purchases that the live site protects.
    lowPool: toStroops(
      wholeNumber("LOW_POOL_CENTS", 4 * capCents(LIVE_COVER_CENTS)),
    ),
    // Most of a gift comes straight back as a payment, so two are enough.
    lowTill: toStroops(2 * starterCents()),
  };
}

/** Creates the orders of payments whose answer never reached the visitor. */
export async function finishPayments(sessionId?: string): Promise<void> {
  if (!sessionId || !canTakePayments()) return;
  try {
    await (await getPayments()).finishOpen(sessionId);
  } catch (error) {
    console.error("open payments:", error); // the next visit tries again
  }
}

/** The test money that a new wallet gets. $10.00 unless it is set. */
export const starterCents = () => wholeNumber("STARTER_CENTS", 1_000);

async function paymentNetwork(): Promise<PaymentNetwork> {
  const feePayer = getFeePayer();
  const till = getTill();
  if (!feePayer || !till) {
    throw new Error("payments need RELAYER_SECRET and TILL_SECRET");
  }
  const { tokenContractId: token } = await getChain();
  return {
    pay: (payment, approval, onSigned) =>
      feePayer.pay(till.bill(payment, token), approval, onSigned),
    give: (wallet, cents, onSigned) =>
      till.give({ token, to: wallet, stroops: toStroops(cents) }, onSigned),
    outcome: (tx, validUntil) => feePayer.outcome(tx, validUntil),
  };
}

const rpcUrl = () => process.env.STELLAR_RPC_URL || TESTNET_RPC_URL;
export const policyContractId = () =>
  process.env.POLICY_CONTRACT_ID || deployment.contracts.policy.id;
export const networkPassphrase = () =>
  process.env.STELLAR_NETWORK_PASSPHRASE || Networks.TESTNET;

async function createStore(): Promise<Store> {
  const { env } = process;
  const secret = env.STORE_SIGNING_SECRET ?? "";
  if (!StrKey.isValidEd25519SecretSeed(secret)) {
    throw new Error("STORE_SIGNING_SECRET must be a Stellar secret key");
  }
  return new Store({
    repository: await getRepository(),
    products: PRODUCTS,
    dailyLimitCents: parseDailyLimit(env.DAILY_LIMIT_CENTS),
    coverUpToCents: parseCoverLimit(env),
    poolHasRoom: async (cents) => (await getChain()).hasRoom(toStroops(cents)),
    signer: Keypair.fromSecret(secret),
    domain: {
      networkPassphrase: networkPassphrase(),
      contractId: policyContractId(),
    },
  });
}

export function getRepository(): Promise<StoreRepository> {
  shared.dropbackRepository ??= openRepository(process.env).catch((error) => {
    shared.dropbackRepository = undefined; // try again on the next request
    throw error;
  });
  return shared.dropbackRepository;
}

/** In US cents. 20 USDC unless it is set. */
export const parseDailyLimit = (value: string | undefined) =>
  parseWholeNumber("DAILY_LIMIT_CENTS", value, 2_000);

const wholeNumber = (name: string, normal: number) =>
  parseWholeNumber(name, process.env[name], normal);

function parseWholeNumber(
  name: string,
  value: string | undefined,
  normal: number,
): number {
  const number = value ? Number(value) : normal;
  if (!Number.isSafeInteger(number) || number < 0) {
    throw new Error(`${name} must be a whole number`);
  }
  return number;
}

const LIVE_COVER_CENTS = 1_000;

/**
 * The dearest purchase that can be protected, in US cents. On the live site it
 * is $10.00 unless it is set, so that a few visitors cannot empty the pool.
 */
export function parseCoverLimit(
  env: Record<string, string | undefined>,
): number {
  const value = env.COVER_UP_TO_CENTS;
  if (!value)
    return env.NODE_ENV === "production" ? LIVE_COVER_CENTS : Infinity;
  const cents = Number(value);
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new Error("COVER_UP_TO_CENTS must be a whole number of cents");
  }
  return cents;
}

async function openRepository(
  env: Record<string, string | undefined>,
): Promise<StoreRepository> {
  const database = await getDatabase();
  if (database) return new PostgresRepository(database);
  if (env.NODE_ENV === "production" && env.ALLOW_MEMORY_STORE !== "1") {
    throw new Error(
      "DATABASE_URL is not set. A restart would lose every listing, and protected purchases could no longer be checked.",
    );
  }
  return new MemoryRepository();
}
