import { isListingId } from "./listing.ts";

/**
 * Builds the price endpoint's response body.
 *
 * The bytes matter: zkTLS proofs and watchers read this exact text, so the key
 * order and the absence of spaces are part of the contract.
 */
export function priceBody(listingId: string, priceCents: number): string {
  if (!isListingId(listingId)) throw new RangeError("invalid listing ID");
  if (!Number.isSafeInteger(priceCents) || priceCents <= 0) {
    throw new RangeError("price must be a positive whole number of cents");
  }
  return `{"listing_id":"${listingId}","currency":"USD","price_cents":${priceCents}}`;
}
