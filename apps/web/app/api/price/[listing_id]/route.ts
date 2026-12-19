import { isListingId, priceBody } from "@dropback/shared";
import { getStore } from "../../../../lib/server.ts";

const HEADERS = {
  "Content-Type": "application/json",
  "Cache-Control": "no-store",
};

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ listing_id: string }> },
): Promise<Response> {
  const { listing_id } = await params;
  if (!isListingId(listing_id)) {
    return new Response('{"error":"invalid_listing_id"}', {
      status: 400,
      headers: HEADERS,
    });
  }
  const price = await (await getStore()).price(listing_id);
  if (price === undefined) {
    return new Response('{"error":"listing_not_found"}', {
      status: 404,
      headers: HEADERS,
    });
  }
  return new Response(priceBody(listing_id, price), { headers: HEADERS });
}
