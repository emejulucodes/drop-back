import type {
  Listing,
  NewOrder,
  Order,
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

  async createSession(sessionId: string, listings: Listing[]) {
    const own = new Map(listings.map((item) => [item.id, { ...item }]));
    for (const listing of own.values()) this.#listings.set(listing.id, listing);
    this.#sessions.set(sessionId, {
      listings: own,
      orders: new Map(),
      protectedOrders: new Set(),
    });
  }

  async listings(sessionId: string) {
    const listings = this.#sessions.get(sessionId)?.listings.values() ?? [];
    return [...listings].map((listing) => ({ ...listing }));
  }

  async price(listingId: string) {
    return this.#listings.get(listingId)?.priceCents;
  }

  async dropPrice(sessionId: string, listingId: string, priceCents: number) {
    const listing = this.#sessions.get(sessionId)?.listings.get(listingId);
    if (!listing || priceCents >= listing.priceCents) return false;
    listing.priceCents = priceCents;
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

  async allowReceipt(sessionId: string, orderId: string, limit: number) {
    const session = this.#sessions.get(sessionId);
    if (!session?.orders.has(orderId)) return false;
    const { protectedOrders } = session;
    if (protectedOrders.has(orderId)) return true;
    if (protectedOrders.size >= limit) return false;
    protectedOrders.add(orderId);
    return true;
  }
}
