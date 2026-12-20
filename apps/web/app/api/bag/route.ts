import { BAG_LIMIT, bagCookie, bagFrom } from "../../../lib/shop/bag.ts";
import { findProduct } from "../../../lib/shop/catalogue.ts";

/**
 * Adds or removes one product. A plain form goes on to the bag; a script that
 * asks for JSON stays on its page.
 */
export async function POST(request: Request): Promise<Response> {
  const form = await request.formData().catch(() => undefined);
  const add = String(form?.get("add") ?? "");
  const remove = String(form?.get("remove") ?? "");
  const bag = bagFrom(request.headers.get("cookie"));
  if (!findProduct(add || remove)) {
    return new Response("No such product", { status: 404 });
  }
  const isNew = add !== "" && !bag.includes(add);
  if (isNew && bag.length >= BAG_LIMIT) {
    return new Response("The bag is full", { status: 409 });
  }
  const next = isNew ? [...bag, add] : bag.filter((id) => id !== remove);
  const headers = { "Set-Cookie": bagCookie(next) };
  if (request.headers.get("accept")?.includes("application/json")) {
    return Response.json({ count: next.length }, { headers });
  }
  return new Response(null, {
    status: 303,
    headers: { ...headers, Location: "/bag" },
  });
}
