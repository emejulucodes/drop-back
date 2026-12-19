// A Reclaim proof in the form our programs pass around, and as the arguments of
// `submit_zktls_reading`. Nothing here decides whether a proof is valid: the
// `attest` contract does that by rebuilding the signed message.

/** The parts we use of what zkFetch returns. */
export interface ReclaimProof {
  claimData: { owner: string; timestampS: number; context: string };
  signatures: string[];
}

/** Bytes are in hexadecimal, without `0x`. */
export interface ZkTlsReading {
  listing_id: string;
  price_cents: number;
  observed_at: number;
  owner: string;
  session_id: string;
  signature: string;
  recovery_id: number;
}

const isHex = (value: unknown, bytes: number): value is string =>
  typeof value === "string" &&
  value.length === bytes * 2 &&
  /^[0-9a-f]*$/.test(value);

/** Whether `value` has the right shape and is about this listing. */
export function isZkTlsReading(
  value: unknown,
  listingId: string,
): value is ZkTlsReading {
  const reading = Object(value) as Partial<ZkTlsReading>;
  return (
    reading.listing_id === listingId &&
    Number.isSafeInteger(reading.price_cents) &&
    Number(reading.price_cents) > 0 &&
    Number.isSafeInteger(reading.observed_at) &&
    Number(reading.observed_at) > 0 &&
    isHex(reading.owner, 20) &&
    isHex(reading.session_id, 16) &&
    isHex(reading.signature, 64) &&
    (reading.recovery_id === 0 || reading.recovery_id === 1)
  );
}

export function readReclaimProof(
  { claimData, signatures }: ReclaimProof,
  listingId: string,
): ZkTlsReading {
  const context = JSON.parse(claimData.context) as {
    extractedParameters?: { price_cents?: string };
    tee_session_id?: string;
  };
  const plain = (hex = "") => hex.replace(/^0x|-/g, "").toLowerCase();
  const signature = plain(signatures[0]);
  const reading = {
    listing_id: listingId,
    price_cents: Number(context.extractedParameters?.price_cents),
    observed_at: claimData.timestampS,
    owner: plain(claimData.owner),
    session_id: plain(context.tee_session_id),
    signature: signature.slice(0, 128),
    recovery_id: Number.parseInt(signature.slice(128), 16) - 27,
  };
  if (!isZkTlsReading(reading, listingId)) {
    throw new Error("Reclaim's answer is not a price proof");
  }
  return reading;
}

/** The arguments of `submit_zktls_reading`. */
export function zktlsSubmission(reading: ZkTlsReading) {
  return {
    listing_id: reading.listing_id,
    price_cents: BigInt(reading.price_cents),
    observed_at: BigInt(reading.observed_at),
    proof: {
      owner: Buffer.from(reading.owner, "hex"),
      session_id: Buffer.from(reading.session_id, "hex"),
      signature: Buffer.from(reading.signature, "hex"),
      recovery_id: reading.recovery_id,
    },
  };
}
