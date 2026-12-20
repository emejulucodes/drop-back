import { randomUUID } from "node:crypto";
import { getChallenges, getSignInLimit } from "../../../../lib/server.ts";
import { addressOf } from "../../../../lib/shop/visitor-limit.ts";

/** A random value for a passkey to sign, so that an old answer is no use. */
export async function POST(request: Request): Promise<Response> {
  const now = Date.now() / 1_000;
  if (!getSignInLimit().allow(addressOf(request), randomUUID(), now)) {
    return Response.json({ error: "visitor_limit" }, { status: 429 });
  }
  return Response.json({ challenge: getChallenges().issue(now) });
}
