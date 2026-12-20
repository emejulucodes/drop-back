import { getOwnerAccess, getStore } from "../../../../lib/server.ts";
import { sessionCookie, sessionFrom } from "../../../../lib/session.ts";
import { findProduct } from "../../../../lib/shop/catalogue.ts";
import { readShelfForm } from "../../../../lib/shop/shelf-form.ts";

/**
 * Saves a product of the owner's area: in the visitor's private shop, or in the
 * main one for its owner.
 */
export async function POST(
  request: Request,
  { params }: { params: Promise<{ product: string }> },
): Promise<Response> {
  const product = findProduct((await params).product);
  if (!product) return new Response("No such product", { status: 404 });
  const form = await request.formData().catch(() => undefined);
  if (!form) return new Response("Not a form", { status: 400 });
  const cookies = request.headers.get("cookie");
  const isMain = form.get("shop") === "main";
  if (isMain && !getOwnerAccess().isOpen(cookies, Date.now() / 1_000)) {
    return new Response("Only the owner can change the main shop", {
      status: 403,
    });
  }
  const back = (result: string, cookie?: string) => {
    const query = new URLSearchParams({ [result]: product.id });
    if (isMain) query.set("shop", "main");
    const headers = new Headers({ Location: `/admin?${query}#${product.id}` });
    if (cookie) headers.set("Set-Cookie", cookie);
    return new Response(null, { status: 303, headers });
  };
  const item = readShelfForm(product.id, form);
  if (typeof item === "string") return back(`bad_${item}`);
  if (item.name === product.name) delete item.name;
  const store = await getStore();
  if (isMain) {
    await store.editMain(item);
    return back("saved");
  }
  const here = sessionFrom(cookies);
  const session = await store.edit(item, here);
  return back(
    "saved",
    session && session !== here ? sessionCookie(session) : undefined,
  );
}
