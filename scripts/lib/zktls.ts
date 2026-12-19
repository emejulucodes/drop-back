// Turns a Reclaim proof into the arguments of `submit_zktls_reading`, and reads
// the text that the contract pins.
import { readFileSync } from "node:fs";

/** The parts we use of what zkFetch returns. */
export interface SavedProof {
  claimData: { owner: string; timestampS: number; context: string };
  signatures: [string];
}

interface SignedContext {
  extractedParameters: { price_cents: string };
  tee_session_id: string;
}

const PINNED = new URL("../../deploy/zktls.json", import.meta.url);

export function zktlsSettings() {
  const { verifier, parameters, provider, context } = JSON.parse(
    readFileSync(PINNED, "utf8"),
  ) as {
    verifier: string;
    parameters: string[];
    provider: string[];
    context: string[];
  };
  return { verifier, parameters, provider, context };
}

const bytes = (hex: string) => Buffer.from(hex.replace(/^0x|-/g, ""), "hex");

/** The contract checks every value, so nothing here needs to be trusted. */
export function submissionOf(
  { claimData, signatures }: SavedProof,
  listing_id = "kb-7f3a",
) {
  const context = JSON.parse(claimData.context) as SignedContext;
  const signature = bytes(signatures[0]);
  return {
    listing_id,
    price_cents: BigInt(context.extractedParameters.price_cents),
    observed_at: BigInt(claimData.timestampS),
    proof: {
      owner: bytes(claimData.owner),
      session_id: bytes(context.tee_session_id),
      signature: signature.subarray(0, 64),
      recovery_id: (signature[64] as number) - 27,
    },
  };
}
