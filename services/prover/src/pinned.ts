import { readFileSync } from "node:fs";

const PINNED = new URL("../../../deploy/zktls.json", import.meta.url);

/** What zkFetch is asked to prove. */
export interface ProofRequest {
  url: string;
  options: { method: string };
  secretOptions: { responseMatches: object[]; responseRedactions: object[] };
}

/**
 * The request for one listing, made from the very text that the `attest`
 * contract pins. A proof of anything else would be refused there.
 */
export function proofRequest(listingId: string): ProofRequest {
  const { parameters } = JSON.parse(readFileSync(PINNED, "utf8")) as {
    parameters: string[];
  };
  const { url, method, responseMatches, responseRedactions } = JSON.parse(
    parameters.join(listingId),
  );
  return {
    url,
    options: { method },
    secretOptions: { responseMatches, responseRedactions },
  };
}

/** The store whose prices the contract accepts. */
export const pinnedStore = () => new URL(proofRequest("a").url).origin;
