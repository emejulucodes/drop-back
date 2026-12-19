import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk";
import pg from "pg";
import deployment from "../../../deploy/testnet.json" with { type: "json" };
import { visibleProducts } from "./catalogue.ts";
import { MemoryRepository } from "./memory-repository.ts";
import { PostgresRepository } from "./postgres-repository.ts";
import type { StoreRepository } from "./repository.ts";
import { Store } from "./store.ts";

// Next.js may load this file more than once in one process, so the store is
// kept where every copy finds the same one.
const shared = globalThis as { dropbackStore?: Promise<Store> };

export function getStore(): Promise<Store> {
  shared.dropbackStore ??= createStore().catch((error) => {
    shared.dropbackStore = undefined; // try again on the next request
    throw error;
  });
  return shared.dropbackStore;
}

async function createStore(): Promise<Store> {
  const { env } = process;
  const secret = env.STORE_SIGNING_SECRET ?? "";
  if (!StrKey.isValidEd25519SecretSeed(secret)) {
    throw new Error("STORE_SIGNING_SECRET must be a Stellar secret key");
  }
  return new Store({
    repository: await openRepository(env),
    products: visibleProducts(env),
    dailyLimitCents: parseDailyLimit(env.DAILY_LIMIT_CENTS),
    signer: Keypair.fromSecret(secret),
    domain: {
      networkPassphrase: env.STELLAR_NETWORK_PASSPHRASE || Networks.TESTNET,
      contractId: env.POLICY_CONTRACT_ID || deployment.contracts.policy.id,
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

async function openRepository(
  env: Record<string, string | undefined>,
): Promise<StoreRepository> {
  if (env.DATABASE_URL) {
    const pool = new pg.Pool({ connectionString: env.DATABASE_URL });
    // Without this, a dropped idle connection would end the whole process.
    pool.on("error", (error) => console.error("database:", error.message));
    return PostgresRepository.open(pool);
  }
  if (env.NODE_ENV === "production" && env.ALLOW_MEMORY_STORE !== "1") {
    throw new Error(
      "DATABASE_URL is not set. A restart would lose every listing, and protected purchases could no longer be checked.",
    );
  }
  return new MemoryRepository();
}
