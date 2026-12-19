export interface Listing {
  id: string;
  product: string;
  priceCents: number;
}

export interface Order {
  /** 32 random bytes in hexadecimal; also the receipt's order ID. */
  id: string;
  sessionId: string;
  listingId: string;
  product: string;
  pricePaidCents: number;
  /** Unix time in seconds. */
  createdAt: number;
}

export type NewOrder = Omit<Order, "product" | "pricePaidCents">;

/**
 * Where the store keeps its data. Each visitor session has private copies of
 * the products, so one visitor's price drop never affects another.
 */
export interface StoreRepository {
  createSession(sessionId: string, listings: Listing[]): Promise<void>;
  /** Empty if the session is unknown. */
  listings(sessionId: string): Promise<Listing[]>;
  price(listingId: string): Promise<number | undefined>;
  /** Returns false unless this lowers the price of the session's own listing. */
  dropPrice(
    sessionId: string,
    listingId: string,
    priceCents: number,
  ): Promise<boolean>;
  /** Records the listing's current price as the price paid. */
  createOrder(order: NewOrder): Promise<Order | undefined>;
  order(sessionId: string, orderId: string): Promise<Order | undefined>;
  /** Newest first. */
  orders(sessionId: string): Promise<Order[]>;
  /**
   * Gives the order one of the session's `limit` protections. Returns true
   * again for an order that already has one.
   */
  allowReceipt(
    sessionId: string,
    orderId: string,
    limit: number,
  ): Promise<boolean>;
}
