import { StrKey } from "@stellar/stellar-sdk";
import {
  canTakePayments,
  getChain,
  getPayments,
  getStarterLimit,
  getStore,
} from "../../../lib/server.ts";
import { sessionFrom } from "../../../lib/session.ts";
import { addressOf } from "../../../lib/shop/visitor-limit.ts";

/** The shop's money as CODE:ISSUER. An ordinary account must accept it first. */
export async function GET(): Promise<Response> {
  return Response.json({ asset: (await getChain()).asset });
}

/**
 * Says what the wallet of `{ checkout, wallet }` holds. A new one gets its test
 * money first. That needs an open checkout, so it is for shoppers only.
 */
export async function POST(request: Request): Promise<Response> {
  if (!canTakePayments()) return failure("cannot_take_payments", 503);
  const { checkout, wallet } = await request
    .json()
    .then(Object)
    .catch(() => ({}));
  const address = String(wallet);
  if (
    !StrKey.isValidContract(address) &&
    !StrKey.isValidEd25519PublicKey(address)
  ) {
    return failure("invalid_request", 400);
  }
  const sessionId = sessionFrom(request.headers.get("cookie"));
  const payment = await (await getStore()).payment(String(checkout), sessionId);
  if (!payment) return failure("not_found", 404);
  const now = Date.now() / 1_000;
  if (getStarterLimit().allow(addressOf(request), wallet, now)) {
    await (await getPayments()).welcome(wallet);
  }
  const stroops = await (await getChain()).balance(wallet);
  return Response.json({ stroops: String(stroops) });
}

const failure = (error: string, status: number) =>
  Response.json({ error }, { status });
