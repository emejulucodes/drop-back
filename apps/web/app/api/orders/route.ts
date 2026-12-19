import { getStore } from "../../../lib/server.ts";
import { sessionCookie, sessionFrom } from "../../../lib/session.ts";

/** SIMULATED checkout: records an order. No payment is taken. */
export async function POST(request: Request): Promise<Response> {
  const form = await request.formData().catch(() => undefined);
  const sessionId = sessionFrom(request.headers.get("cookie"));
  const store = await getStore();
  const order = await store.buy(String(form?.get("product")), sessionId);
  if (!order) return new Response("No such product", { status: 404 });
  const headers = new Headers({ Location: `/orders/${order.id}` });
  if (order.sessionId !== sessionId) {
    headers.set("Set-Cookie", sessionCookie(order.sessionId));
  }
  return new Response(null, { status: 303, headers });
}
