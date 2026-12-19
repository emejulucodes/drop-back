import { headers } from "next/headers";
import { bagFrom } from "./bag.ts";
import { getStore } from "./server.ts";
import { sessionFrom } from "./session.ts";

/** The visitor's bag. It does not need the database. */
export const visitorBag = async () => bagFrom((await headers()).get("cookie"));

/** The store and the visitor's session and bag, for use in pages. */
export async function visit() {
  const cookie = (await headers()).get("cookie");
  return {
    store: await getStore(),
    sessionId: sessionFrom(cookie),
    bag: bagFrom(cookie),
  };
}
