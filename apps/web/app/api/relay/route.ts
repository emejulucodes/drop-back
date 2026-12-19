import { randomUUID } from "node:crypto";
import { RelayRefused } from "../../../lib/fee-payer.ts";
import { getFeePayer, getRelayLimit } from "../../../lib/server.ts";
import { addressOf } from "../../../lib/visitor-limit.ts";

const MAX_BODY_LENGTH = 16_384;

/**
 * The relayer that smart-account-kit sends a wallet's signed calls to. It
 * answers in the form that the library expects.
 */
export async function POST(request: Request): Promise<Response> {
  const feePayer = getFeePayer();
  if (!feePayer) return failure("RELAYER_SECRET is not set", 503);
  // Each call costs a fee, and others wait while it runs, so each one counts.
  const now = Date.now() / 1_000;
  if (!getRelayLimit().allow(addressOf(request), randomUUID(), now)) {
    return failure("too many transactions from this address today", 429);
  }
  try {
    const body = await request.text();
    if (body.length > MAX_BODY_LENGTH) throw new RelayRefused("too long");
    return Response.json({ success: true, hash: await feePayer.send(body) });
  } catch (error) {
    if (error instanceof RelayRefused) return failure(error.message, 400);
    console.error("relay:", error);
    return failure("the transaction could not be sent", 502);
  }
}

const failure = (error: string, status: number) =>
  Response.json({ success: false, error }, { status });
