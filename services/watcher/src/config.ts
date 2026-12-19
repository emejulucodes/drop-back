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

const LOCAL_HOSTS = ["localhost", "127.0.0.1"];

/** Reads and checks the settings. Errors never repeat a secret. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  return {
    key: parseKey(env.WATCHER_SECRET),
    domain: {
      networkPassphrase: env.STELLAR_NETWORK_PASSPHRASE || Networks.TESTNET,
      contractId: parseContract(env.ATTEST_CONTRACT_ID),
    },
    storeUrl: parseStoreUrl(env.STORE_URL),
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

/** Plain HTTP could be altered on the way, so it is for local use only. */
function parseStoreUrl(value = ""): string {
  const url = URL.canParse(value) ? new URL(value) : undefined;
  const local = url?.protocol === "http:" && LOCAL_HOSTS.includes(url.hostname);
  const originOnly = url?.href === `${url?.origin}/`;
  if (!url || !originOnly || !(url.protocol === "https:" || local)) {
    throw new Error("STORE_URL must be an https address without a path");
  }
  return url.origin;
}

function parsePort(value: string): number {
  const port = Number(value);
  if (!Number.isInteger(port) || port < 1 || port > 65_535) {
    throw new Error("PORT must be between 1 and 65535");
  }
  return port;
}
