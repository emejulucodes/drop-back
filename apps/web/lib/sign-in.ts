// Signing in with a passkey. Runs in the browser only.
import { IndexedDBStorage } from "smart-account-kit/storage";
import type { Assertion, Passkey, SavedWallet } from "./passkey.ts";

const TIMEOUT_MS = 60_000;

export type SignInResult = "done" | "cancelled" | "unknown" | "failed";

/**
 * Opens the visitor's orders again, and gives this browser their wallet back, so
 * that their next purchase does not create a second one.
 */
export async function signIn(): Promise<SignInResult> {
  const asked = await fetch("/api/passkey/challenge", { method: "POST" });
  if (!asked.ok) return "failed";
  const { challenge } = await asked.json();
  let assertion: Assertion;
  try {
    assertion = await approve(challenge);
  } catch (error) {
    // The browser says this when the visitor closes its window, and also when
    // the device has no passkey for this site.
    if (error instanceof Error && error.name === "NotAllowedError") {
      return "cancelled";
    }
    throw error;
  }
  const answer = await fetch("/api/passkey/session", {
    method: "POST",
    body: JSON.stringify(assertion),
  });
  if (answer.status === 404) return "unknown";
  if (!answer.ok) return "failed";
  await keepWallet(await answer.json());
  return "done";
}

// In the browser, `Buffer` does not know "base64url".
const toBase64Url = (bytes: ArrayBuffer) =>
  Buffer.from(bytes)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const fromBase64Url = (text: string) =>
  new Uint8Array(
    Buffer.from(text.replaceAll("-", "+").replaceAll("_", "/"), "base64"),
  );

async function approve(challenge: string): Promise<Assertion> {
  const credential = await navigator.credentials.get({
    publicKey: {
      challenge: fromBase64Url(challenge),
      userVerification: "required",
      timeout: TIMEOUT_MS,
    },
  });
  if (
    !(credential instanceof PublicKeyCredential) ||
    !(credential.response instanceof AuthenticatorAssertionResponse)
  ) {
    throw new Error("the browser did not answer with a passkey");
  }
  const { authenticatorData, clientDataJSON, signature } = credential.response;
  return {
    credentialId: toBase64Url(credential.rawId),
    authenticatorData: toBase64Url(authenticatorData),
    clientData: toBase64Url(clientDataJSON),
    signature: toBase64Url(signature),
  };
}

/** The library still checks on the network that this passkey opens it. */
async function keepWallet({
  credentialId,
  publicKey,
  wallet,
}: Passkey & { wallet: SavedWallet }) {
  await new IndexedDBStorage().save({
    credentialId,
    publicKey: fromBase64Url(publicKey),
    ...wallet,
    isPrimary: true,
    deploymentStatus: "deployed",
    createdAt: Date.now(),
  });
}

/** What `keepWallet` needs on another day, if this browser has all of it. */
export async function savedWallet(
  credentialId: string,
): Promise<SavedWallet | undefined> {
  const saved = await new IndexedDBStorage().get(credentialId);
  if (
    !saved?.birthWasmHash ||
    !saved.creationTransactionHash ||
    !saved.creationLedger ||
    !saved.birthConstructorArgsHash
  ) {
    return undefined;
  }
  return {
    contractId: saved.contractId,
    birthWasmHash: saved.birthWasmHash,
    creationTransactionHash: saved.creationTransactionHash,
    creationLedger: saved.creationLedger,
    birthConstructorArgsHash: saved.birthConstructorArgsHash,
  };
}
