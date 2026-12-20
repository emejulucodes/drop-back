import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk";
import deployment from "../../../deploy/testnet.json" with { type: "json" };
import { PRODUCTS } from "./catalogue.ts";
import { Chain } from "./chain.ts";
import { type Database, openDatabase } from "./database.ts";
import { EventHistory } from "./event-history.ts";
import { FeePayer } from "./fee-payer.ts";
import { MemoryRepository } from "./memory-repository.ts";
import { Challenges } from "./passkey.ts";
import { PostgresRepository } from "./postgres-repository.ts";
import type { StoreRepository } from "./repository.ts";
import { Store } from "./store.ts";
import { VisitorLimit } from "./visitor-limit.ts";

// Next.js may load this file more than once in one process, so the store is
// kept where every copy finds the same one.
const shared = globalThis as {
  dropbackDatabase?: Promise<Database>;
  dropbackChallenges?: Challenges;
  dropbackSignInLimit?: VisitorLimit;
  dropbackStore?: Promise<Store>;
  dropbackChain?: Promise<Chain>;
  dropbackFeePayer?: FeePayer;
  dropbackReceiptLimit?: VisitorLimit;
  dropbackRelayLimit?: VisitorLimit;
};

const RECEIPTS_PER_ADDRESS = 6;
/** A protection needs one, or two with a new wallet. The rest is for retries. */
const RELAYS_PER_ADDRESS = 24;
const SIGN_INS_PER_ADDRESS = 100;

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

export function getChallenges(): Challenges {
  shared.dropbackChallenges ??= new Challenges();
  return shared.dropbackChallenges;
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
    secret,
    policyContractId(),
    rpcUrl(),
    networkPassphrase(),
  );
  return shared.dropbackFeePayer;
}

const rpcUrl = () =>
  process.env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org";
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
    repository: await openRepository(env),
    products: PRODUCTS,
    dailyLimitCents: parseDailyLimit(env.DAILY_LIMIT_CENTS),
    coverUpToCents: parseCoverLimit(env),
    signer: Keypair.fromSecret(secret),
    domain: {
      networkPassphrase: networkPassphrase(),
      contractId: policyContractId(),
    },
  });
}

/** In US cents. 20 USDC unless it is set. */
export function parseDailyLimit(value: string | undefined): number {
  const cents = Number(value || "2000");
  if (!Number.isSafeInteger(cents) || cents < 0) {
    throw new Error("DAILY_LIMIT_CENTS must be a whole number of cents");
  }
  return cents;
}

/**
 * The dearest purchase that can be protected, in US cents. On the live site it
 * is $10.00 unless it is set, so that a few visitors cannot empty the pool.
 */
export function parseCoverLimit(
  env: Record<string, string | undefined>,
): number {
  const value = env.COVER_UP_TO_CENTS;
  if (!value) return env.NODE_ENV === "production" ? 1_000 : Infinity;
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
