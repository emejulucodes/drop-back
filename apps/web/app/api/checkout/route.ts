import {
  canTakePayments,
  getChain,
  getStore,
  getTill,
} from "../../../lib/server.ts";
import { sessionCookie, sessionFrom } from "../../../lib/session.ts";
import { BAG_LIMIT } from "../../../lib/shop/bag.ts";

const MAX_BODY_LENGTH = 1_024;

/** Opens a checkout for `{ products }`, and says what to pay, and where. */
export async function POST(request: Request): Promise<Response> {
  const till = getTill();
  if (!till || !canTakePayments()) return failure("cannot_take_payments", 503);
  const products = parse(await request.text());
  if (!products) return failure("invalid_request", 400);
  const here = sessionFrom(request.headers.get("cookie"));
  const payment = await (await getStore()).checkout(products, here);
  if (!payment) return failure("no_such_product", 404);
  if (payment === "sold_out") return failure("sold_out", 409);
  const { id, items, sessionId, totalCents } = payment;
  const bill = till.bill(payment, (await getChain()).tokenContractId);
  return Response.json(
    {
      id,
      total_cents: totalCents,
      listing_ids: items.map(({ listingId }) => listingId),
      pay: { token: bill.token, to: bill.to, stroops: String(bill.stroops) },
    },
    {
      headers:
        sessionId === here ? {} : { "Set-Cookie": sessionCookie(sessionId) },
    },
  );
}

function parse(body: string): string[] | undefined {
  if (body.length > MAX_BODY_LENGTH) return undefined;
  try {
    const { products } = JSON.parse(body);
    return Array.isArray(products) && products.length <= BAG_LIMIT
      ? products.map(String)
      : undefined;
  } catch {
    return undefined;
  }
}

const failure = (error: string, status: number) =>
  Response.json({ error }, { status });
