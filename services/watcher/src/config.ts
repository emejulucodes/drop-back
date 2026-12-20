import { parseOrigin, parsePort } from "@dropback/shared";
import type { SigningDomain } from "@dropback/shared/signing";
import { Keypair, Networks, StrKey } from "@stellar/stellar-sdk";

export interface Config {
  key: Keypair;
  domain: SigningDomain;
  /** Origin of the store, such as https://drop-back.app */
  storeUrl: string;
  host: string;
  port: number;
  /** The key of the AI agent, if this watcher uses one. */
  anthropicKey?: string;
}

/** Reads and checks the settings. Errors never repeat a secret. */
export function loadConfig(env: Record<string, string | undefined>): Config {
  const anthropicKey = parseAgent(env);
  return {
    ...(anthropicKey && { anthropicKey }),
    key: parseKey(env.WATCHER_SECRET),
    domain: {
      networkPassphrase: env.STELLAR_NETWORK_PASSPHRASE || Networks.TESTNET,
      contractId: parseContract(env.ATTEST_CONTRACT_ID),
    },
    storeUrl: parseOrigin("STORE_URL", env.STORE_URL),
    host: env.HOST || "127.0.0.1",
    port: parsePort("PORT", env.PORT || "8080"),
  };
}

/** A watcher that should use an agent must never quietly work without one. */
function parseAgent(env: Record<string, string | undefined>) {
  const { ANTHROPIC_API_KEY, PRICE_AGENT = "" } = env;
  if (PRICE_AGENT === "" || PRICE_AGENT === "off") return undefined;
  if (PRICE_AGENT !== "on") throw new Error("PRICE_AGENT must be on or off");
  if (!ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is needed if PRICE_AGENT is on");
  }
  return ANTHROPIC_API_KEY;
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
