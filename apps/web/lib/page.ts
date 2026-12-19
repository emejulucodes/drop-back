import { headers } from "next/headers";
import { getStore } from "./server.ts";
import { sessionFrom } from "./session.ts";

/** The store and the visitor's session, for use in pages. */
export async function visit() {
  const sessionId = sessionFrom((await headers()).get("cookie"));
  return { store: await getStore(), sessionId };
}
