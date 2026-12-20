import { StrKey } from "@stellar/stellar-sdk";
import { getReceiptLimit, getStore } from "../../../../../lib/server.ts";
import { sessionFrom } from "../../../../../lib/session.ts";
import type { ReceiptRefusal } from "../../../../../lib/shop/store.ts";
import { addressOf } from "../../../../../lib/shop/visitor-limit.ts";

const MAX_BODY_LENGTH = 1_024;
const STATUS: Record<ReceiptRefusal, number> = {
  order_not_found: 404,
  price_already_lower: 409,
  not_covered: 409,
  pool_full: 409,
  protection_limit: 429,
  daily_limit: 429,
};
const json = (body: object, status = 200) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

/**
 * Signs a receipt for the visitor's own order. The only thing the caller
 * chooses is `owner`, the address that will be paid.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
): Promise<Response> {
  const owner = parseOwner(await request.text());
  if (!owner) return json({ error: "invalid_request" }, 400);
  const { id } = await params;
  const sessionId = sessionFrom(request.headers.get("cookie"));
  const store = await getStore();
  const isOwnOrder = (await store.order(id, sessionId)) !== undefined;
  const now = Date.now() / 1_000;
  if (isOwnOrder && !getReceiptLimit().allow(addressOf(request), id, now)) {
    return json({ error: "visitor_limit" }, 429);
  }
  const result = await store.receipt(id, owner, sessionId);
  return typeof result === "string"
    ? json({ error: result }, STATUS[result])
    : json(result);
}

/** Refuses unknown fields, so nobody can think a price they send counts. */
function parseOwner(text: string): string | undefined {
  if (text.length > MAX_BODY_LENGTH) return undefined;
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    return undefined;
  }
  const { owner, ...extra } = Object(body);
  const valid =
    typeof owner === "string" &&
    (StrKey.isValidEd25519PublicKey(owner) || StrKey.isValidContract(owner));
  return valid && Object.keys(extra).length === 0 ? owner : undefined;
}
