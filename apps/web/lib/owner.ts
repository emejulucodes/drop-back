import { randomBytes } from "node:crypto";

const NAME = "halfwatt_owner";
const LIFETIME_SECS = 12 * 3_600;

/**
 * Who may change the main shop. Only a passkey's own signature opens it: a
 * session cookie or a wallet address is not enough. Kept in memory, so a restart
 * signs the owner out.
 */
export class OwnerAccess {
  readonly #keys: ReadonlySet<string>;
  readonly #expiry = new Map<string, number>();

  /** The owners' public keys, as a passkey gives them. */
  constructor(publicKeys: string[]) {
    this.#keys = new Set(publicKeys);
  }

  /** The caller has checked this key's signature. `now` is in Unix seconds. */
  open(publicKey: string, now: number): string | undefined {
    if (!this.#keys.has(publicKey)) return undefined;
    for (const [token, expiry] of this.#expiry) {
      if (expiry <= now) this.#expiry.delete(token);
    }
    const token = randomBytes(32).toString("hex");
    this.#expiry.set(token, now + LIFETIME_SECS);
    return cookie(token, LIFETIME_SECS);
  }

  isOpen(cookieHeader: string | null, now: number): boolean {
    return (this.#expiry.get(tokenFrom(cookieHeader)) ?? 0) > now;
  }

  /** Ends it here and in the browser. */
  close(cookieHeader: string | null): string {
    this.#expiry.delete(tokenFrom(cookieHeader));
    return cookie("", 0);
  }
}

const tokenFrom = (cookieHeader: string | null) =>
  cookieHeader
    ?.split(";")
    .map((part) => part.trim().split("="))
    .find(([name]) => name === NAME)?.[1] ?? "";

/** Other sites cannot make the browser send it at all. */
function cookie(value: string, maxAge: number): string {
  const secure = process.env.NODE_ENV === "production" ? "; Secure" : "";
  return `${NAME}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; SameSite=Strict${secure}`;
}
