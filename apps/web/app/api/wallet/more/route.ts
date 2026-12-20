import {
  canTakePayments,
  getChain,
  getPayments,
  getStarterLimit,
  getStore,
} from "../../../../lib/server.ts";
import { sessionFrom } from "../../../../lib/session.ts";
import { addressOf } from "../../../../lib/shop/visitor-limit.ts";

/**
 * More test money for the visitor's wallet, at most once a day. It shares the
 * day's limits with the money that new wallets get.
 */
export async function POST(request: Request): Promise<Response> {
  if (!canTakePayments()) return answer("refused", 503);
  const sessionId = sessionFrom(request.headers.get("cookie"));
  const wallets = await (await getStore()).wallets(sessionId);
  const wallet = await poorest(wallets);
  if (!wallet) return answer("no_wallet", 404);
  const now = Date.now() / 1_000;
  if (!getStarterLimit().allow(addressOf(request), wallet, now)) {
    return answer("none_left", 429);
  }
  const result = await (await getPayments()).topUp(wallet);
  return answer(result, result === "given" ? 200 : 409);
}

/** Usually there is only one. */
async function poorest(wallets: string[]): Promise<string | undefined> {
  if (wallets.length < 2) return wallets[0];
  const chain = await getChain();
  const held = await Promise.all(
    wallets.map(async (id) => ({ id, stroops: await chain.balance(id) })),
  );
  return held.reduce((a, b) => (b.stroops < a.stroops ? b : a)).id;
}

const answer = (status: string, code: number) =>
  Response.json({ status }, { status: code });
