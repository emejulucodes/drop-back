import type { Passkey } from "./passkey.ts";
import type {
  Listing,
  NewOrder,
  Order,
  ReceiptAnswer,
  ReceiptLimits,
  StoreRepository,
} from "./repository.ts";

interface Session {
  listings: Map<string, Listing>;
  orders: Map<string, Order>;
  protectedOrders: Set<string>;
}

/** For tests and the local demo. Everything is lost on restart. */
export class MemoryRepository implements StoreRepository {
  readonly #sessions = new Map<string, Session>();
  readonly #listings = new Map<string, Listing>();
  readonly #passkeys = new Map<
    string,
    { passkey: Passkey; sessionId: string }
  >();
  readonly #promised = new Map<number, number>();

  async createSession(sessionId: string, listings: Listing[]) {
    const own = new Map(listings.map((item) => [item.id, { ...item }]));
    for (const listing of own.values()) this.#listings.set(listing.id, listing);
    this.#sessions.set(sessionId, {
      listings: own,
      orders: new Map(),
      protectedOrders: new Set(),
    });
  }

  async addListing(sessionId: string, listing: Listing) {
    const own = this.#sessions.get(sessionId)?.listings;
    const isSold = [...(own?.values() ?? [])].some(
      ({ product, retired }) => product === listing.product && !retired,
    );
    if (!own || isSold) return;
    const copy = { ...listing };
    own.set(copy.id, copy);
    this.#listings.set(copy.id, copy);
  }

  async listings(sessionId: string) {
    const listings = this.#sessions.get(sessionId)?.listings.values() ?? [];
    return [...listings].map((listing) => ({ ...listing }));
  }

  async price(listingId: string) {
    return this.#listings.get(listingId)?.priceCents;
  }

  async dropPrice(
    sessionId: string,
    listingId: string,
    priceCents: number,
    at: number,
  ) {
    const listing = this.#sessions.get(sessionId)?.listings.get(listingId);
    if (!listing || priceCents >= listing.priceCents) return false;
    listing.priceCents = priceCents;
    listing.droppedAt = at;
    return true;
  }

  async createOrder(newOrder: NewOrder) {
    const session = this.#sessions.get(newOrder.sessionId);
    const listing = session?.listings.get(newOrder.listingId);
    if (!session || !listing) return undefined;
    const { product, priceCents: pricePaidCents } = listing;
    const order = { ...newOrder, product, pricePaidCents };
    session.orders.set(order.id, order);
    return { ...order };
  }

  async order(sessionId: string, orderId: string) {
    const order = this.#sessions.get(sessionId)?.orders.get(orderId);
    return order && { ...order };
  }

  async orders(sessionId: string) {
    const orders = this.#sessions.get(sessionId)?.orders.values() ?? [];
    return [...orders].reverse();
  }

  async allowReceipt(
    sessionId: string,
    orderId: string,
    payoutCents: number,
    limits: ReceiptLimits,
  ): Promise<ReceiptAnswer> {
    const session = this.#sessions.get(sessionId);
    if (!session?.orders.has(orderId)) return "order_not_found";
    const { protectedOrders } = session;
    if (protectedOrders.has(orderId)) return "allowed";
    if (protectedOrders.size >= limits.perSession) return "protection_limit";
    const promised = (this.#promised.get(limits.day) ?? 0) + payoutCents;
    if (promised > limits.perDayCents) return "daily_limit";
    this.#promised.set(limits.day, promised);
    protectedOrders.add(orderId);
    return "allowed";
  }

  async linkPasskey(passkey: Passkey, sessionId: string) {
    const key = `${passkey.credentialId} ${passkey.publicKey}`;
    const known = this.#passkeys.get(key);
    const isFree = !(await this.hasPasskey(sessionId));
    this.#passkeys.set(key, { sessionId, ...known, passkey });
    if (!known) return sessionId;
    if (isFree) this.#move(sessionId, known.sessionId);
    return known.sessionId;
  }

  #move(fromId: string, toId: string) {
    const from = this.#sessions.get(fromId);
    const to = this.#sessions.get(toId);
    if (!from || !to) return;
    const sold = [...to.listings.values()].filter(({ retired }) => !retired);
    for (const listing of from.listings.values()) {
      if (sold.some(({ product }) => product === listing.product)) {
        listing.retired = true;
      }
      to.listings.set(listing.id, listing);
    }
    for (const order of from.orders.values()) {
      to.orders.set(order.id, { ...order, sessionId: toId });
    }
    for (const id of from.protectedOrders) to.protectedOrders.add(id);
    from.listings.clear();
    from.orders.clear();
    from.protectedOrders.clear();
  }

  async passkeys(credentialId: string) {
    return [...this.#passkeys.values()].flatMap(({ passkey }) =>
      passkey.credentialId === credentialId ? [passkey] : [],
    );
  }

  async hasPasskey(sessionId: string) {
    return [...this.#passkeys.values()].some(
      (item) => item.sessionId === sessionId,
    );
  }
}
