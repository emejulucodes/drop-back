import type { Passkey } from "./passkey.ts";

export interface Listing {
  id: string;
  product: string;
  priceCents: number;
  /** Unix time in seconds of the last price drop, by the store's clock. */
  droppedAt?: number;
  /** No longer for sale, but orders placed on it still follow its price. */
  retired?: true;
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

export interface ReceiptLimits {
  /** Protected orders per session. */
  perSession: number;
  /** Days since 1 January 1970, in UTC. */
  day: number;
  /** The most that one day's receipts may promise, over all visitors. */
  perDayCents: number;
}

export type ReceiptAnswer =
  "allowed" | "order_not_found" | "protection_limit" | "daily_limit";

export type NewOrder = Omit<Order, "product" | "pricePaidCents">;

/**
 * Where the store keeps its data. Each visitor session has private copies of
 * the products, so one visitor's price drop never affects another.
 */
export interface StoreRepository {
  createSession(sessionId: string, listings: Listing[]): Promise<void>;
  /** Does nothing if the session already has a listing of this product. */
  addListing(sessionId: string, listing: Listing): Promise<void>;
  /** Empty if the session is unknown. */
  listings(sessionId: string): Promise<Listing[]>;
  price(listingId: string): Promise<number | undefined>;
  /** Returns false unless this lowers the price of the session's own listing. */
  dropPrice(
    sessionId: string,
    listingId: string,
    priceCents: number,
    at: number,
  ): Promise<boolean>;
  /** Records the listing's current price as the price paid. */
  createOrder(order: NewOrder): Promise<Order | undefined>;
  order(sessionId: string, orderId: string): Promise<Order | undefined>;
  /** Newest first. */
  orders(sessionId: string): Promise<Order[]>;
  /**
   * Counts the order towards both limits, or refuses it. An order that was
   * allowed before is allowed again and counts once.
   */
  allowReceipt(
    sessionId: string,
    orderId: string,
    payoutCents: number,
    limits: ReceiptLimits,
  ): Promise<ReceiptAnswer>;
  /**
   * Links a passkey to a session, and returns the session that it opens. That is
   * the passkey's first one: the orders of this session move there, unless
   * another passkey opens this session.
   */
  linkPasskey(passkey: Passkey, sessionId: string): Promise<string>;
  /**
   * The passkeys with this ID. Nobody can stop a stranger from making a key with
   * the same ID, so the caller must check which of them signed.
   */
  passkeys(credentialId: string): Promise<Passkey[]>;
  /** Whether a passkey opens this session. */
  hasPasskey(sessionId: string): Promise<boolean>;
}
