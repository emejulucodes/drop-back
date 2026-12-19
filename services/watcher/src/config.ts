import { parseOrigin } from "@dropback/shared";
import type { SigningDomain } from "@dropback/shared/signing";
import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk";

export interface Config {
  key: Keypair;
  domain: SigningDomain;
  /** Origin of the store, such as https://drop-back.app */
  storeUrl: string;
  host: string;
  port: number;
}

/** Reads and checks the settings. Errors never repeat a secret. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  return {
    key: parseKey(env.WATCHER_SECRET),
    domain: {
      networkPassphrase: env.STELLAR_NETWORK_PASSPHRASE || Networks.TESTNET,
      contractId: parseContract(env.ATTEST_CONTRACT_ID),
    },
    storeUrl: parseOrigin("STORE_URL", env.STORE_URL),
    host: env.HOST || "127.0.0.1",
    port: parsePort(env.PORT || "8080"),
  };
}

function parseKey(secret = ""): Keypair {
  if (!StrKey.isValidEd25519SecretSeed(secret)) {
    throw new Error("WATCHER_SECRET must be a Stellar secret key");
  }
  return Keypair.fromSecret(secret);
}

function parseContract(id = ""): string {
  if (!StrKey.isValidContract(id)) {
    throw new Error("ATTEST_CONTRACT_ID must be a contract address");
  }
  return id;
}

function parsePort(value: string): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be between 1 and 65535");
  }
  return port;
}
