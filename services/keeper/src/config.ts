import { parseOrigin, parsePort } from "@dropback/shared";
import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk";
import type { NetworkOptions } from "./chain.ts";

export interface Config extends NetworkOptions {
  storeUrl: string;
  /** Empty if this keeper uses only the prover. */
  watcherUrls: string[];
  proverUrl?: string;
  /** Where others may ask how it is doing. Not set: nowhere. */
  health?: { host: string; port: number };
}

/** Reads and checks the settings. Errors never repeat a secret. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const secret = env.KEEPER_SECRET ?? "";
  if (!StrKey.isValidEd25519SecretSeed(secret)) {
    throw new Error("KEEPER_SECRET must be a Stellar secret key");
  }
  const claimContractId = env.CLAIM_CONTRACT_ID ?? "";
  if (!StrKey.isValidContract(claimContractId)) {
    throw new Error("CLAIM_CONTRACT_ID must be a contract address");
  }
  const watcherUrls = (env.WATCHER_URLS || undefined)
    ?.split(",")
    .map((url) => parseOrigin("WATCHER_URLS", url.trim()));
  if (!watcherUrls && !env.PROVER_URL) {
    throw new Error("set WATCHER_URLS or PROVER_URL");
  }
  if (watcherUrls && watcherUrls.length < 2) {
    throw new Error("WATCHER_URLS must list at least two watchers");
  }
  return {
    key: Keypair.fromSecret(secret),
    claimContractId,
    rpcUrl: env.STELLAR_RPC_URL || "https://soroban-testnet.stellar.org",
    networkPassphrase: env.STELLAR_NETWORK_PASSPHRASE || Networks.TESTNET,
    storeUrl: parseOrigin("STORE_URL", env.STORE_URL),
    watcherUrls: watcherUrls ?? [],
    ...(env.PROVER_URL && {
      proverUrl: parseOrigin("PROVER_URL", env.PROVER_URL),
    }),
    ...(env.HEALTH_PORT && {
      health: {
        host: env.HEALTH_HOST || "127.0.0.1",
        port: parsePort("HEALTH_PORT", env.HEALTH_PORT),
      },
    }),
  };
}
