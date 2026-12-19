// SIMULATED: a fixed demo catalogue. Day 2 replaces it with private product
// copies for each visitor session.
const PRICES_CENTS: ReadonlyMap<string, number> = new Map([["kb-7f3a", 12000]]);

export function currentPriceCents(listingId: string): number | undefined {
  return PRICES_CENTS.get(listingId);
}
