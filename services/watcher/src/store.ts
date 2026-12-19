import { priceBody } from "@dropback/shared";
import { Refusal } from "./refusal.ts";

const MAX_BODY_BYTES = 1_024;

/** Reads the current price from the store's public price endpoint. */
export async function fetchPrice(
  storeUrl: string,
  listingId: string,
  timeoutMs: number,
): Promise<number> {
  const signal = AbortSignal.timeout(timeoutMs);
  try {
    const response = await fetch(`${storeUrl}/api/price/${listingId}`, {
      signal, // covers the body as well as the headers
      redirect: "error",
    });
    if (response.status === 404) throw new Refusal(404, "listing_not_found");
    if (response.status !== 200) throw new Refusal(502, "store_unavailable");
    return parsePrice(await readBody(response), listingId);
  } catch (error) {
    if (error instanceof Refusal) throw error;
    if (signal.aborted) throw new Refusal(504, "store_timeout");
    throw new Refusal(502, "store_unavailable");
  }
}

async function readBody(response: Response): Promise<string> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body ?? []) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) throw new Refusal(502, "invalid_store_response");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

/**
 * Accepts only the exact text the price endpoint is specified to return, by
 * rebuilding that text from the price and comparing the two.
 */
function parsePrice(text: string, listingId: string): number {
  const price = Number(/"price_cents":(\d{1,16})}$/.exec(text)?.[1]);
  const valid = Number.isSafeInteger(price) && price > 0;
  if (!valid || text !== priceBody(listingId, price)) {
    throw new Refusal(502, "invalid_store_response");
  }
  return price;
}
