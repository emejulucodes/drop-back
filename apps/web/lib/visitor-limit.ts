import { isIPv6 } from "node:net";

const DAY_SECS = 86_400;
const LOOPBACK = /^(::1|(::ffff:)?127\.\d+\.\d+\.\d+)$/;

/**
 * How many different things one network address may ask for in a day (UTC). New
 * sessions are free, so without this one visitor could use up what the store
 * offers everybody. It is kept in memory only, and forgotten after the day.
 */
export class VisitorLimit {
  readonly #perDay: number;
  #day = -1;
  #used = new Map<string, Set<string>>();

  constructor(perDay: number) {
    this.#perDay = perDay;
  }

  /** Asking for the same thing again is free. `now` is in Unix seconds. */
  allow(address: string | undefined, item: string, now: number): boolean {
    if (address === undefined) return true;
    const day = Math.floor(now / DAY_SECS);
    if (day !== this.#day) {
      this.#day = day;
      this.#used = new Map();
    }
    const items = this.#used.get(address) ?? new Set();
    if (items.has(item)) return true;
    if (items.size >= this.#perDay) return false;
    this.#used.set(address, items.add(item));
    return true;
  }
}

/**
 * The visitor's address, as our own nginx reports it. nginx replaces whatever
 * the visitor sent, and nothing else can reach the store. `undefined` for a
 * visitor on this same computer, which is how a local store is used: without a
 * proxy, Next.js fills in the header itself.
 */
export function addressOf(request: Request): string | undefined {
  const address = request.headers.get("x-forwarded-for")?.trim();
  if (!address || LOOPBACK.test(address)) return undefined;
  if (!isIPv6(address)) return address;
  // One connection usually gets a whole /64, so only that part counts.
  const [left = "", right] = address.split("::");
  const groups = left ? left.split(":") : [];
  if (right !== undefined) {
    const after = right ? right.split(":") : [];
    const zeros = Math.max(0, 8 - groups.length - after.length);
    groups.push(...Array(zeros).fill("0"), ...after);
  }
  return groups
    .slice(0, 4)
    .map((group) => Number.parseInt(group, 16).toString(16))
    .join(":");
}

/** The host that the visitor's browser asked for. Our nginx passes it on. */
export const hostOf = (request: Request): string =>
  request.headers.get("host") ?? "";
