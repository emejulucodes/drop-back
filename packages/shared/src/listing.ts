const LISTING_ID = /^[a-z0-9-]{1,40}$/;

/** Listing IDs go into URLs and signed messages, so nothing else is allowed. */
export function isListingId(value: string): boolean {
  return LISTING_ID.test(value);
}
