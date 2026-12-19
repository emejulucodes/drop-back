import { getStore } from "../../../../../lib/server.ts";
import { sessionFrom } from "../../../../../lib/session.ts";

/** The demo's store admin: lowers the visitor's own copy of a product. */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ product: string }> },
): Promise<Response> {
  const { product } = await params;
  const sessionId = sessionFrom(request.headers.get("cookie"));
  const dropped = await (await getStore()).dropPrice(product, sessionId);
  if (!dropped) return new Response("No such listing", { status: 404 });
  // Back to the order page if the visitor pressed the button there.
  const order = new URL(request.url).searchParams.get("order") ?? "";
  const Location = /^[0-9a-f]{64}$/.test(order) ? `/orders/${order}` : "/admin";
  return new Response(null, { status: 303, headers: { Location } });
}
