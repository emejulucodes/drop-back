import type { Passkey } from "../wallet/passkey.ts";

export interface ShelfItem {
  product: string;
  priceCents: number;
  stock: number;
  name?: string;
  hidden?: true;
}

export interface Listing extends ShelfItem {
  id: string;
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
  /** Its name at the purchase, if the owner had changed it. */
  name?: string;
  createdAt: number;
  /** The payment's transaction. Orders from before real payments have none. */
  tx?: string;
  /** The transaction that paid the shop's commission, once it succeeded. */
  commissionTx?: string;
}

/** A checkout. It becomes orders when its one payment has succeeded. */
export interface Payment {
  id: string;
  sessionId: string;
  totalCents: number;
  items: PaymentItem[];
  createdAt: number;
  /** Its transaction, from before it is sent. Times are in Unix seconds. */
  sent?: { tx: string; validUntil: number };
  paidAt?: number;
  /** The shop's contribution to the pool, from before it is sent. */
  commission?: SentCommission & { paid: boolean };
}

export interface SentCommission {
  tx: string;
  validUntil: number;
  stroops: bigint;
}

export interface PaymentItem {
  orderId: string;
  listingId: string;
  product: string;
  name?: string;
  priceCents: number;
}

export interface NewPayment {
  id: string;
  sessionId: string;
  createdAt: number;
  items: Pick<PaymentItem, "orderId" | "listingId">[];
}

export interface Starter {
  wallet: string;
  /** Days since 1 January 1970, in UTC. */
  day: number;
  tx: string;
  validUntil: number;
  confirmed: boolean;
}

export interface ReceiptLimits {
  perSession: number;
  /** Days since 1 January 1970, in UTC. */
  day: number;
  /** The most that one day's receipts may promise, over all visitors. */
  perDayCents: number;
}

export type ReceiptAnswer =
  "allowed" | "order_not_found" | "protection_limit" | "daily_limit";

/** Somebody else's payment, sent a moment earlier, took the last one. */
export class SoldOut extends Error {}

/**
 * Where the store keeps its data. Each visitor session has private copies of
 * the products, so one visitor's price drop never affects another.
 */
export interface StoreRepository {
  createSession(sessionId: string, listings: Listing[]): Promise<void>;
  /** Does nothing if the session already has a listing of this product. */
  addListing(sessionId: string, listing: Listing): Promise<void>;
  listings(sessionId: string): Promise<Listing[]>;
  price(listingId: string): Promise<number | undefined>;
  productOf(listingId: string): Promise<string | undefined>;
  /** Returns false unless this lowers the price of the session's own listing. */
  dropPrice(
    sessionId: string,
    listingId: string,
    priceCents: number,
    at: number,
  ): Promise<boolean>;
  /**
   * Changes the session's own product. Older copies follow its price, because
   * orders were placed on them. Returns false if the session does not sell it.
   */
  editListing(sessionId: string, item: ShelfItem, at: number): Promise<boolean>;
  /** The main shop's changes to the catalogue. New visitors start with them. */
  mainShelf(): Promise<ShelfItem[]>;
  editMainShelf(item: ShelfItem): Promise<void>;
  /**
   * Fixes the listings' current prices. `undefined` unless all of them belong to
   * the session.
   */
  createPayment(payment: NewPayment): Promise<Payment | undefined>;
  payment(sessionId: string, paymentId: string): Promise<Payment | undefined>;
  /** Payments that were sent, but not confirmed yet. All visitors' by default. */
  sentPayments(sessionId?: string): Promise<Payment[]>;
  /**
   * Takes the items out of stock. Returns false if the payment already has a
   * transaction, and throws `SoldOut` if an item is gone.
   */
  startPayment(id: string, tx: string, validUntil: number): Promise<boolean>;
  /** Forgets a transaction that failed, and puts the items back. */
  clearPayment(id: string, tx: string): Promise<void>;
  /** Creates the orders. Doing it again changes nothing. */
  finishPayment(id: string, tx: string, at: number): Promise<void>;
  dueCommissions(): Promise<Payment[]>;
  startCommission(id: string, commission: SentCommission): Promise<boolean>;
  clearCommission(id: string, tx: string): Promise<void>;
  finishCommission(id: string, tx: string): Promise<void>;
  commissionTotals(
    sessionId?: string,
  ): Promise<{ count: number; stroops: bigint }>;
  starter(wallet: string): Promise<Starter | undefined>;
  /**
   * Returns false if the wallet has one for that day, or the day has `perDay`
   * already.
   */
  addStarter(starter: Starter, perDay: number): Promise<boolean>;
  confirmStarter(tx: string): Promise<void>;
  removeStarter(tx: string): Promise<void>;
  order(sessionId: string, orderId: string): Promise<Order | undefined>;
  orders(sessionId: string): Promise<Order[]>;
  newestOrders(count: number): Promise<Order[]>;
  sales(sessionId?: string): Promise<{ orders: number; cents: number }>;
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
  wallets(sessionId: string): Promise<string[]>;
}
