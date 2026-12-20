import { getStore } from "../../../../lib/server.ts";
import { endedSessionCookie, sessionFrom } from "../../../../lib/session.ts";

/** Without a passkey there would be no way back, so then it does nothing. */
export async function POST(request: Request): Promise<Response> {
  const headers = new Headers({ Location: "/orders" });
  const sessionId = sessionFrom(request.headers.get("cookie"));
  const wallets = await (await getStore()).wallets(sessionId);
  if (wallets.length > 0) {
    headers.set("Set-Cookie", endedSessionCookie());
  }
  return new Response(null, { status: 303, headers });
}
