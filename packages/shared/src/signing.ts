import { Address, hash, type Keypair, xdr } from "@stellar/stellar-sdk";

/** Mirrors `contracts/shared/src/signing.rs`; see docs/interfaces.md. */
export const RECEIPT_TAG = "DROPBACK_RECEIPT_V1";
export const READING_TAG = "DROPBACK_READING_V1";

export interface Receipt {
  orderId: Uint8Array;
  owner: string;
  listingId: string;
  pricePaidCents: bigint;
  issuedAt: bigint;
  expiresAt: bigint;
}

export interface WatcherMessage {
  listingId: string;
  priceCents: bigint;
  observedAt: bigint;
}

/** A signature is valid only for this network and this verifying contract. */
export interface SigningDomain {
  networkPassphrase: string;
  contractId: string;
}

const encoder = new TextEncoder();

/** Soroban struct encoding: a map whose symbol keys are in alphabetical order. */
function struct(fields: Record<string, xdr.ScVal>): xdr.ScVal {
  const entries = Object.entries(fields)
    .sort(([a], [b]) => (a < b ? -1 : 1))
    .map(
      ([key, val]) =>
        new xdr.ScMapEntry({ key: xdr.ScVal.scvSymbol(key), val }),
    );
  return xdr.ScVal.scvMap(entries);
}

function digest(
  tag: string,
  domain: SigningDomain,
  message: xdr.ScVal,
): Uint8Array {
  const envelope = xdr.ScVal.scvVec([
    xdr.ScVal.scvSymbol(tag),
    xdr.ScVal.scvBytes(hash(encoder.encode(domain.networkPassphrase))),
    new Address(domain.contractId).toScVal(),
    message,
  ]);
  return hash(envelope.toXDR());
}

export function receiptDigest(
  domain: SigningDomain,
  receipt: Receipt,
): Uint8Array {
  if (receipt.orderId.length !== 32) {
    throw new RangeError("order ID must be 32 bytes");
  }
  return digest(
    RECEIPT_TAG,
    domain,
    struct({
      order_id: xdr.ScVal.scvBytes(receipt.orderId),
      owner: new Address(receipt.owner).toScVal(),
      listing_id: xdr.ScVal.scvString(receipt.listingId),
      price_paid_cents: xdr.ScVal.scvU64(receipt.pricePaidCents),
      issued_at: xdr.ScVal.scvU64(receipt.issuedAt),
      expires_at: xdr.ScVal.scvU64(receipt.expiresAt),
    }),
  );
}

export function readingDigest(
  domain: SigningDomain,
  message: WatcherMessage,
): Uint8Array {
  return digest(
    READING_TAG,
    domain,
    struct({
      listing_id: xdr.ScVal.scvString(message.listingId),
      price_cents: xdr.ScVal.scvU64(message.priceCents),
      observed_at: xdr.ScVal.scvU64(message.observedAt),
    }),
  );
}

export function signReceipt(
  key: Keypair,
  domain: SigningDomain,
  receipt: Receipt,
): Uint8Array {
  return key.sign(receiptDigest(domain, receipt));
}

export function signReading(
  key: Keypair,
  domain: SigningDomain,
  message: WatcherMessage,
): Uint8Array {
  return key.sign(readingDigest(domain, message));
}
