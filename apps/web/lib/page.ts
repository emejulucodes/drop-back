import { headers } from "next/headers";
import { getOwnerAccess, getStore } from "./server.ts";
import { sessionFrom } from "./session.ts";
import { bagFrom } from "./shop/bag.ts";

/** The visitor's bag. It does not need the database. */
export const visitorBag = async () => bagFrom((await headers()).get("cookie"));

/** Whether the owner of the main shop has signed in here. */
export const isOwner = async () =>
  getOwnerAccess().isOpen((await headers()).get("cookie"), Date.now() / 1_000);

/** The store and the visitor's session and bag, for use in pages. */
export async function visit() {
  const cookie = (await headers()).get("cookie");
  return {
    store: await getStore(),
    sessionId: sessionFrom(cookie),
    bag: bagFrom(cookie),
  };
}
