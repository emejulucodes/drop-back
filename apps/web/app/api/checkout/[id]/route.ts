import type { Payment } from "../../../../lib/data/repository.ts";
import { keepBooks } from "../../../../lib/payments/bookkeeping.ts";
import type { PayAnswer } from "../../../../lib/payments/payments.ts";
import {
  getChain,
  getPayments,
  getStore,
  getTill,
} from "../../../../lib/server.ts";
import { sessionFrom } from "../../../../lib/session.ts";
import { bagCookie, bagFrom } from "../../../../lib/shop/bag.ts";
import type { Approval } from "../../../../lib/wallet/approval.ts";
import {
  approvalFrom,
  openWithPasskey,
} from "../../../../lib/wallet/open-orders.ts";

const MAX_BODY_LENGTH = 16_384;
const STATUS: Record<PayAnswer, number> = {
  paid: 200,
  pending: 202,
  refused: 402,
  expired: 410,
  not_found: 404,
};
type Context = { params: Promise<{ id: string }> };

/**
 * Pays an open checkout with the transfer that the shopper has approved. It
 * answers when the network has confirmed it. Asking twice pays once.
 */
export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const sessionId = sessionFrom(request.headers.get("cookie"));
  const body = parse(await request.text());
  if (!body)
    return Response.json({ error: "invalid_request" }, { status: 400 });
  if (!sessionId) return answer(request, "not_found");
  const payments = await getPayments();
  const result = await payments.pay(id, sessionId, body.approval);
  const payment = await (await getStore()).payment(id, sessionId);
  const response = answer(request, result, payment);
  if (result === "paid" && payment) {
    void keepBooks(); // pays the commission; the shopper need not wait for it
    const cookie = await savePasskey(request, body, payment).catch((error) => {
      console.error("the passkey was not saved:", error);
      return undefined; // the payment itself did succeed
    });
    if (cookie) response.headers.append("Set-Cookie", cookie["Set-Cookie"]);
  }
  return response;
}

/** How far a payment is, for a shopper who lost the answer. */
export async function GET(request: Request, context: Context) {
  const { id } = await context.params;
  const sessionId = sessionFrom(request.headers.get("cookie"));
  if (!sessionId) return answer(request, "not_found");
  const result = await (await getPayments()).status(id, sessionId);
  return answer(
    request,
    result,
    await (await getStore()).payment(id, sessionId),
    200, // the question itself was answered
  );
}

function answer(
  request: Request,
  result: PayAnswer,
  payment?: Payment,
  status = STATUS[result],
) {
  const items = payment?.items ?? [];
  const response = Response.json(
    {
      status: result,
      ...(result === "paid" && {
        page:
          items.length === 1
            ? `/orders/${items[0]?.orderId}`
            : "/orders?placed",
      }),
    },
    { status },
  );
  if (result === "paid") {
    const bag = bagFrom(request.headers.get("cookie"));
    const left = bag.filter(
      (product) => !items.some((item) => item.product === product),
    );
    if (left.length < bag.length) {
      response.headers.append("Set-Cookie", bagCookie(left));
    }
  }
  return response;
}

interface Body {
  approval: string;
  wallet: unknown;
}

function parse(body: string): Body | undefined {
  if (body.length > MAX_BODY_LENGTH) return undefined;
  try {
    const { approval, wallet } = JSON.parse(body);
    return typeof approval === "string" ? { approval, wallet } : undefined;
  } catch {
    return undefined;
  }
}

async function savePasskey(request: Request, body: Body, payment: Payment) {
  const till = getTill();
  const orderId = payment.items[0]?.orderId;
  const approval = approvalFrom(request, body.approval, body.wallet);
  if (!till || !orderId || !approval) return undefined;
  const { tokenContractId } = await getChain();
  const isThisPayment = ({ args, contractId, name }: Approval) =>
    contractId === tokenContractId &&
    name === "transfer" &&
    args[1] === till.bill(payment, tokenContractId).to;
  return isThisPayment(approval)
    ? openWithPasskey(request, approval, orderId)
    : undefined;
}
