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

/**
 * Reads a price endpoint's response, or returns `undefined` unless the text is
 * exactly what `priceBody` would produce for this listing.
 */
export function parsePriceBody(
  text: string,
  listingId: string,
): number | undefined {
  const price = Number(/"price_cents":(\d{1,16})}$/.exec(text)?.[1]);
  if (!Number.isSafeInteger(price) || price <= 0) return undefined;
  return text === priceBody(listingId, price) ? price : undefined;
}
