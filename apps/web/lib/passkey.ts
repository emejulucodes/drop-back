import {
  createHash,
  createPublicKey,
  randomBytes,
  timingSafeEqual,
  verify,
} from "node:crypto";

export interface WalletAddress {
  /** A passkey wallet's contract, or the account of a shopper's own wallet. */
  contractId: string;
}

/** What a browser needs to open a wallet again. All of it is public. */
export interface SavedWallet extends WalletAddress {
  birthWasmHash: string;
  creationTransactionHash: string;
  creationLedger: number;
  birthConstructorArgsHash: string;
}

/**
 * A passkey that has approved something here. Binary values are in base64url. A
 * shopper's own Stellar wallet is kept the same way, with its address as both ID
 * and key; no passkey's answer can match such a key.
 */
export interface Passkey {
  credentialId: string;
  /** An uncompressed P-256 point. */
  publicKey: string;
  wallet: WalletAddress;
}

/** A browser's answer to a sign-in challenge, in base64url. */
export interface Assertion {
  credentialId: string;
  authenticatorData: string;
  clientData: string;
  /** In DER, as browsers give it, or as two plain 32-byte numbers. */
  signature: string;
}

const LIFETIME_SECS = 300;
const MOST_CHALLENGES = 10_000;

/** Random values that a passkey has to sign. Each works once, for 5 minutes. */
export class Challenges {
  readonly #expiry = new Map<string, number>();

  /** `now` is in Unix seconds. */
  issue(now: number): string {
    for (const [challenge, expiry] of this.#expiry) {
      // The oldest come first, so the rest has not expired either.
      if (expiry > now && this.#expiry.size < MOST_CHALLENGES) break;
      this.#expiry.delete(challenge);
    }
    const challenge = randomBytes(32).toString("base64url");
    this.#expiry.set(challenge, now + LIFETIME_SECS);
    return challenge;
  }

  take(challenge: string, now: number): boolean {
    const expiry = this.#expiry.get(challenge);
    this.#expiry.delete(challenge);
    return expiry !== undefined && expiry > now;
  }
}

/** The challenge that this assertion says it answers. */
export function challengeOf({ clientData }: Assertion): string {
  return String(read(clientData)?.challenge);
}

const USER_PRESENT_AND_VERIFIED = 0b101;

/**
 * Whether this key signed this assertion on our own site, with the visitor's
 * fingerprint, face or screen lock. The caller checks the challenge.
 *
 * `host` is the one that the browser asked for. The browser puts its own site
 * into the signed data, so a copy of our site on another host gets nowhere.
 */
export function isValidAssertion(
  assertion: Assertion,
  publicKey: string,
  host: string,
  signatureForm: "der" | "ieee-p1363" = "der",
): boolean {
  const client = read(assertion.clientData);
  const data = Buffer.from(assertion.authenticatorData, "base64url");
  const [hostname = ""] = host.split(":");
  const site = createHash("sha256").update(hostname).digest();
  const flags = data[32] ?? 0;
  const isOurs =
    client?.type === "webauthn.get" &&
    (client.origin === `https://${host}` ||
      (hostname === "localhost" && client.origin === `http://${host}`)) &&
    data.length >= 37 &&
    timingSafeEqual(data.subarray(0, 32), site) &&
    (flags & USER_PRESENT_AND_VERIFIED) === USER_PRESENT_AND_VERIFIED;
  if (!isOurs) return false;
  const point = Buffer.from(publicKey, "base64url");
  const signed = Buffer.concat([
    data,
    createHash("sha256")
      .update(Buffer.from(assertion.clientData, "base64url"))
      .digest(),
  ]);
  try {
    const key = createPublicKey({
      format: "jwk",
      key: {
        kty: "EC",
        crv: "P-256",
        x: point.subarray(1, 33).toString("base64url"),
        y: point.subarray(33, 65).toString("base64url"),
      },
    });
    const signature = Buffer.from(assertion.signature, "base64url");
    return verify(
      "sha256",
      signed,
      { key, dsaEncoding: signatureForm },
      signature,
    );
  } catch {
    return false; // not a key, or not a signature
  }
}

function read(clientData: string): Record<string, unknown> | undefined {
  try {
    return Object(JSON.parse(Buffer.from(clientData, "base64url").toString()));
  } catch {
    return undefined;
  }
}

const HASH = /^[0-9a-f]{64}$/;

/** Reads the wallet that a browser sends with its protection. */
export function parseWallet(value: unknown): SavedWallet | undefined {
  const {
    contractId,
    birthWasmHash,
    creationTransactionHash,
    creationLedger,
    birthConstructorArgsHash,
  } = Object(value);
  const hashes = [
    birthWasmHash,
    creationTransactionHash,
    birthConstructorArgsHash,
  ];
  const valid =
    /^C[A-Z2-7]{55}$/.test(String(contractId)) &&
    Number.isSafeInteger(creationLedger) &&
    hashes.every((hash) => typeof hash === "string" && HASH.test(hash));
  if (!valid) return undefined;
  return {
    contractId: String(contractId),
    birthWasmHash,
    creationTransactionHash,
    creationLedger,
    birthConstructorArgsHash,
  };
}
