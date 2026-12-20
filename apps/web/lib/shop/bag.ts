import { findProduct } from "./catalogue.ts";

const NAME = "halfwatt_bag";
const MAX_AGE_SECS = 30 * 86_400;
export const BAG_LIMIT = 10;

/** The products in the visitor's bag. Unknown and repeated ones are ignored. */
export function bagFrom(cookieHeader: string | null): string[] {
  const value = cookieHeader
    ?.split(";")
    .map((part) => part.trim().split("="))
    .find(([name]) => name === NAME)?.[1];
  const ids = (value ?? "").split(".").filter((id) => findProduct(id));
  return [...new Set(ids)].slice(0, BAG_LIMIT);
}

/** It holds product names only: prices always come from the store. */
export function bagCookie(ids: string[]): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  const age = ids.length > 0 ? MAX_AGE_SECS : 0;
  return `${NAME}=${ids.join(".")}; Path=/; Max-Age=${age}; HttpOnly; SameSite=Lax${secure}`;
}
