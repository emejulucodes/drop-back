import { parseRelayRequest, RelayRefused } from "../../../lib/fee-payer.ts";
import { getFeePayer, policyContractId } from "../../../lib/server.ts";

const MAX_BODY_LENGTH = 16_384;

/**
 * The relayer that smart-account-kit sends a wallet's signed calls to. It
 * answers in the form that the library expects.
 */
export async function POST(request: Request): Promise<Response> {
  const feePayer = getFeePayer();
  if (!feePayer) return failure("RELAYER_SECRET is not set", 503);
  try {
    const body = await request.text();
    if (body.length > MAX_BODY_LENGTH) throw new RelayRefused("too long");
    const call = parseRelayRequest(body, policyContractId());
    return Response.json({ success: true, hash: await feePayer.send(call) });
  } catch (error) {
    if (error instanceof RelayRefused) return failure(error.message, 400);
    console.error("relay:", error);
    return failure("the transaction could not be sent", 502);
  }
}

const failure = (error: string, status: number) =>
  Response.json({ success: false, error }, { status });
