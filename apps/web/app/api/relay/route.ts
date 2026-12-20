import { randomUUID } from "node:crypto";
import { readApproval } from "../../../lib/approval.ts";
import { RelayRefused } from "../../../lib/fee-payer.ts";
import {
  getFeePayer,
  getRelayLimit,
  getStore,
  networkPassphrase,
  policyContractId,
} from "../../../lib/server.ts";
import { sessionCookie, sessionFrom } from "../../../lib/session.ts";
import { addressOf, hostOf } from "../../../lib/visitor-limit.ts";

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
    const hash = await feePayer.send(body);
    const headers = await savePasskey(request, body).catch((error) => {
      console.error("the passkey was not saved:", error);
      return undefined; // the protection itself did succeed
    });
    return Response.json({ success: true, hash }, { headers });
  } catch (error) {
    if (error instanceof RelayRefused) return failure(error.message, 400);
    console.error("relay:", error);
    return failure("the transaction could not be sent", 502);
  }
}

/**
 * From now on, the passkey that protected this order opens the visitor's
 * orders. If it already opens others, the visitor continues with all of them.
 */
async function savePasskey(request: Request, body: string) {
  const approval = readApproval(body, {
    host: hostOf(request),
    networkPassphrase: networkPassphrase(),
    policyContractId: policyContractId(),
  });
  const here = sessionFrom(request.headers.get("cookie"));
  const store = await getStore();
  if (!approval || !here || !(await store.order(approval.orderId, here))) {
    return undefined;
  }
  const home = await store.linkPasskey(approval.passkey, here);
  const hasMoved =
    home !== here && (await store.order(approval.orderId, home)) !== undefined;
  return hasMoved ? { "Set-Cookie": sessionCookie(home) } : undefined;
}

const failure = (error: string, status: number) =>
  Response.json({ success: false, error }, { status });
