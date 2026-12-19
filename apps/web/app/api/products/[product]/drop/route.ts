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
  return new Response(null, { status: 303, headers: { Location: "/admin" } });
}
