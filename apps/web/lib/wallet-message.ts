import { hash, Keypair } from "@stellar/stellar-sdk";

/** What a shopper's own wallet signs to open their orders. They can read it. */
export const signInMessage = (host: string, challenge: string) =>
  `Open my orders at ${host}. This costs nothing and pays nothing.\n\nCode: ${challenge}`;

/** Wallets put this in front, so that no message can be a transaction (SEP-53). */
const PREFIX = "Stellar Signed Message:\n";

/** Whether this account signed this message. `signature` is in base64. */
export function isSignedBy(
  address: string,
  message: string,
  signature: string,
): boolean {
  try {
    return Keypair.fromPublicKey(address).verify(
      hash(new TextEncoder().encode(PREFIX + message)),
      new Uint8Array(Buffer.from(signature, "base64")),
    );
  } catch {
    return false; // not an address, or not a signature
  }
}
