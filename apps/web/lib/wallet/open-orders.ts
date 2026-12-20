import { getStore, networkPassphrase } from "../server.ts";
import { sessionCookie, sessionFrom } from "../session.ts";
import { hostOf } from "../shop/visitor-limit.ts";
import { type Approval, readApproval } from "./approval.ts";

export const approvalFrom = (
  request: Request,
  entry: string,
  wallet: unknown,
) =>
  readApproval(entry, wallet, {
    host: hostOf(request),
    networkPassphrase: networkPassphrase(),
  });

/**
 * From now on, the passkey that approved something for this order opens the
 * visitor's orders. If it already opens others, the visitor continues with all
 * of them, and the result is the header that says so.
 */
export async function openWithPasskey(
  request: Request,
  { passkey }: Approval,
  orderId: string,
): Promise<{ "Set-Cookie": string } | undefined> {
  const here = sessionFrom(request.headers.get("cookie"));
  const store = await getStore();
  if (!here || !(await store.order(orderId, here))) return undefined;
  const home = await store.linkPasskey(passkey, here);
  const hasMoved =
    home !== here && (await store.order(orderId, home)) !== undefined;
  return hasMoved ? { "Set-Cookie": sessionCookie(home) } : undefined;
}
