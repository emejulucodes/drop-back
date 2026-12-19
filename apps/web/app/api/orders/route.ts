import { BAG_LIMIT, bagCookie } from "../../../lib/bag.ts";
import type { Order } from "../../../lib/repository.ts";
import { getStore } from "../../../lib/server.ts";
import { sessionCookie, sessionFrom } from "../../../lib/session.ts";

/**
 * SIMULATED checkout: no payment is taken. Every product becomes an order of
 * its own, because each is protected and paid out on its own.
 */
export async function POST(request: Request): Promise<Response> {
  const form = await request.formData().catch(() => undefined);
  const products = [...new Set(form?.getAll("product").map(String))];
  const store = await getStore();
  const cookie = sessionFrom(request.headers.get("cookie"));
  let sessionId = cookie;
  const orders: Order[] = [];
  for (const product of products.slice(0, BAG_LIMIT)) {
    const order = await store.buy(product, sessionId);
    if (!order) continue;
    sessionId = order.sessionId;
    orders.push(order);
  }
  const [first] = orders;
  if (!first) return new Response("No such product", { status: 404 });
  const headers = new Headers({
    Location: orders.length === 1 ? `/orders/${first.id}` : "/orders?placed",
  });
  if (sessionId && sessionId !== cookie) {
    headers.append("Set-Cookie", sessionCookie(sessionId));
  }
  if (form?.has("bag")) headers.append("Set-Cookie", bagCookie([]));
  return new Response(null, { status: 303, headers });
}
