import type { Passkey } from "./passkey.ts";

/** What a shop's owner decides about one product. */
export interface ShelfItem {
  product: string;
  priceCents: number;
  stock: number;
  /** Replaces the product's own name. */
  name?: string;
  /** Not for sale at the moment. */
  hidden?: true;
}

/** An item of one visitor's private shop. */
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
  /** Unix time in seconds. */
  createdAt: number;
  /** The payment's transaction. Orders from before real payments have none. */
  tx?: string;
  /** The transaction that paid the shop's commission, once it succeeded. */
  commissionTx?: string;
}

/** A checkout. It becomes orders when its one payment has succeeded. */
export interface Payment {
  /** 32 random bytes in hexadecimal. */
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

/** The test money that a wallet got from the shop. */
export interface Starter {
  wallet: string;
  /** Days since 1 January 1970, in UTC. */
  day: number;
  tx: string;
  validUntil: number;
  confirmed: boolean;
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
  /** Empty if the session is unknown. */
  listings(sessionId: string): Promise<Listing[]>;
  price(listingId: string): Promise<number | undefined>;
  /** Which product of the catalogue a listing sells. */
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
  /** Payments whose commission has not been confirmed, oldest first. */
  dueCommissions(): Promise<Payment[]>;
  /** Returns false if the payment already has a commission. */
  startCommission(id: string, commission: SentCommission): Promise<boolean>;
  /** Forgets a commission that failed. */
  clearCommission(id: string, tx: string): Promise<void>;
  finishCommission(id: string, tx: string): Promise<void>;
  /** The commissions that the pool has received, from one visitor or from all. */
  commissionTotals(
    sessionId?: string,
  ): Promise<{ count: number; stroops: bigint }>;
  /** The newest one. */
  starter(wallet: string): Promise<Starter | undefined>;
  /**
   * Returns false if the wallet has one for that day, or the day has `perDay`
   * already.
   */
  addStarter(starter: Starter, perDay: number): Promise<boolean>;
  confirmStarter(tx: string): Promise<void>;
  removeStarter(tx: string): Promise<void>;
  order(sessionId: string, orderId: string): Promise<Order | undefined>;
  /** Newest first. */
  orders(sessionId: string): Promise<Order[]>;
  /** The newest paid orders of all visitors. */
  newestOrders(count: number): Promise<Order[]>;
  /** What was paid on the network, by one visitor or by all. */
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
  /** The addresses of the wallets whose passkeys open this session. */
  wallets(sessionId: string): Promise<string[]>;
}
