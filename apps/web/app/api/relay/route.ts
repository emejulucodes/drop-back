import { randomUUID } from "node:crypto";
import { CallRefused } from "../../../lib/payments/sender.ts";
import {
  getFeePayer,
  getRelayLimit,
  policyContractId,
} from "../../../lib/server.ts";
import { addressOf } from "../../../lib/shop/visitor-limit.ts";
import { protectedOrder } from "../../../lib/wallet/approval.ts";
import {
  approvalFrom,
  openWithPasskey,
} from "../../../lib/wallet/open-orders.ts";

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
    if (body.length > MAX_BODY_LENGTH) throw new CallRefused("too long");
    const hash = await feePayer.send(body);
    const headers = await savePasskey(request, body).catch((error) => {
      console.error("the passkey was not saved:", error);
      return undefined; // the protection itself did succeed
    });
    return Response.json({ success: true, hash }, { headers });
  } catch (error) {
    if (error instanceof CallRefused) return failure(error.message, 400);
    console.error("relay:", error);
    return failure("the transaction could not be sent", 502);
  }
}

async function savePasskey(request: Request, body: string) {
  const { auth, wallet } = JSON.parse(body);
  const approval = approvalFrom(request, String(auth[0]), wallet);
  const orderId = approval && protectedOrder(approval, policyContractId());
  return orderId ? openWithPasskey(request, approval, orderId) : undefined;
}

const failure = (error: string, status: number) =>
  Response.json({ success: false, error }, { status });
