import type { Database } from "./database.ts";
import type { Passkey, SavedWallet } from "./passkey.ts";
import type {
  Listing,
  NewOrder,
  Order,
  ReceiptAnswer,
  ReceiptLimits,
  StoreRepository,
} from "./repository.ts";

const UNIQUE_VIOLATION = "23505";

export class PostgresRepository implements StoreRepository {
  readonly #database: Database;

  /** The database must be up to date: see `migrate`. */
  constructor(database: Database) {
    this.#database = database;
  }

  async #rows(text: string, values: unknown[]) {
    return (await this.#database.query(text, values)).rows;
  }

  async createSession(sessionId: string, listings: Listing[]) {
    await this.#rows(
      `WITH session AS (INSERT INTO sessions VALUES ($1) RETURNING id)
       INSERT INTO listings (id, session_id, product, price_cents)
       SELECT item.id, session.id, item.product, item.price_cents
       FROM session, unnest($2::text[], $3::text[], $4::integer[])
         AS item (id, product, price_cents)`,
      [
        sessionId,
        listings.map((listing) => listing.id),
        listings.map((listing) => listing.product),
        listings.map((listing) => listing.priceCents),
      ],
    );
  }

  async addListing(sessionId: string, listing: Listing) {
    await this.#rows(
      `INSERT INTO listings (id, session_id, product, price_cents)
       VALUES ($2, $1, $3, $4) 
       ON CONFLICT (session_id, product) WHERE NOT retired DO NOTHING`,
      [sessionId, listing.id, listing.product, listing.priceCents],
    );
  }

  async listings(sessionId: string): Promise<Listing[]> {
    const rows = await this.#rows(
      "SELECT * FROM listings WHERE session_id = $1 ORDER BY id",
      [sessionId],
    );
    return rows.map((row) => ({
      id: String(row.id),
      product: String(row.product),
      priceCents: Number(row.price_cents),
      ...(row.dropped_at !== null && { droppedAt: Number(row.dropped_at) }),
      ...(row.retired === true && { retired: true as const }),
    }));
  }

  async price(listingId: string) {
    const [row] = await this.#rows(
      "SELECT price_cents FROM listings WHERE id = $1",
      [listingId],
    );
    return row && Number(row.price_cents);
  }

  async dropPrice(
    sessionId: string,
    listingId: string,
    priceCents: number,
    at: number,
  ) {
    const rows = await this.#rows(
      `UPDATE listings SET price_cents = $3, dropped_at = $4
       WHERE id = $2 AND session_id = $1 AND price_cents > $3 RETURNING id`,
      [sessionId, listingId, priceCents, at],
    );
    return rows.length === 1;
  }

  async createOrder(order: NewOrder) {
    const rows = await this.#rows(
      `INSERT INTO orders
         (id, session_id, listing_id, product, price_paid_cents, created_at)
       SELECT $1, session_id, id, product, price_cents, $4
       FROM listings WHERE id = $3 AND session_id = $2 RETURNING *`,
      [order.id, order.sessionId, order.listingId, order.createdAt],
    );
    return rows.map(toOrder)[0];
  }

  async order(sessionId: string, orderId: string) {
    const rows = await this.#rows(
      "SELECT * FROM orders WHERE id = $2 AND session_id = $1",
      [sessionId, orderId],
    );
    return rows.map(toOrder)[0];
  }

  async orders(sessionId: string) {
    const rows = await this.#rows(
      "SELECT * FROM orders WHERE session_id = $1 ORDER BY sequence DESC",
      [sessionId],
    );
    return rows.map(toOrder);
  }

  async allowReceipt(
    sessionId: string,
    orderId: string,
    payoutCents: number,
    limits: ReceiptLimits,
  ): Promise<ReceiptAnswer> {
    for (;;) {
      const before = await this.#protections(sessionId, orderId);
      if (!before) return "order_not_found";
      if (before.protected) return "allowed";
      if (before.used >= limits.perSession) return "protection_limit";
      try {
        if (await this.#protect(sessionId, orderId, payoutCents, limits)) {
          return "allowed";
        }
        // Refused. Another request may have changed the answer since `before`.
        const after = await this.#protections(sessionId, orderId);
        if (after?.protected) return "allowed";
        const full = after && after.used >= limits.perSession;
        return full ? "protection_limit" : "daily_limit";
      } catch (error) {
        // Another of the visitor's orders took that number first, and the whole
        // statement was undone. Look again; each time, one fewer is free.
        if ((error as { code?: unknown }).code !== UNIQUE_VIOLATION)
          throw error;
      }
    }
  }

  async #protections(sessionId: string, orderId: string) {
    const [row] = await this.#rows(
      `SELECT protection IS NOT NULL AS protected, (
         SELECT count(*) FROM orders
         WHERE session_id = $1 AND protection IS NOT NULL
       ) AS used
       FROM orders WHERE id = $2 AND session_id = $1`,
      [sessionId, orderId],
    );
    return row && { protected: row.protected === true, used: Number(row.used) };
  }

  /**
   * One statement, so the day's total and the order change together or not at
   * all. Locking the order first means two requests for it count once.
   */
  async #protect(
    sessionId: string,
    orderId: string,
    payoutCents: number,
    { perSession, day, perDayCents }: ReceiptLimits,
  ): Promise<boolean> {
    const rows = await this.#rows(
      `WITH own AS (
         SELECT id FROM orders
         WHERE id = $2 AND session_id = $1 AND protection IS NULL
           AND $6::bigint > (
             SELECT count(*) FROM orders
             WHERE session_id = $1 AND protection IS NOT NULL
           )
         FOR UPDATE
       ), promise AS (
         INSERT INTO daily_promises AS total (day, cents)
         SELECT $4::bigint, $3::bigint FROM own WHERE $3::bigint <= $5::bigint
         ON CONFLICT (day) DO UPDATE SET cents = total.cents + excluded.cents
           WHERE total.cents + excluded.cents <= $5::bigint
         RETURNING day
       )
       UPDATE orders SET protection = (
         SELECT count(*) + 1 FROM orders
         WHERE session_id = $1 AND protection IS NOT NULL
       )
       FROM own, promise WHERE orders.id = own.id RETURNING orders.id`,
      [sessionId, orderId, payoutCents, day, perDayCents, perSession],
    );
    return rows.length === 1;
  }

  async linkPasskey(
    { credentialId, publicKey, wallet }: Passkey,
    sessionId: string,
  ) {
    // Asked first: the new link itself would make the session look taken.
    const isFree = !(await this.hasPasskey(sessionId));
    const [row] = await this.#rows(
      `INSERT INTO passkeys (credential_id, public_key, session_id, wallet)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (credential_id, public_key) DO UPDATE SET wallet = $4
       RETURNING session_id`,
      [credentialId, publicKey, sessionId, JSON.stringify(wallet)],
    );
    const home = String(row?.session_id);
    if (isFree && home !== sessionId) await this.#move(sessionId, home);
    return home;
  }

  /** One statement, so an order is never without its listing. */
  async #move(from: string, to: string) {
    await this.#rows(
      `WITH moved AS (
         UPDATE listings SET session_id = $2, retired = retired OR EXISTS (
           SELECT FROM listings AS own WHERE own.session_id = $2
             AND own.product = listings.product AND NOT own.retired
         )
         WHERE session_id = $1
       )
       UPDATE orders SET session_id = $2, protection = protection + (
         SELECT coalesce(max(protection), 0) FROM orders WHERE session_id = $2
       )
       WHERE session_id = $1`,
      [from, to],
    );
  }

  async passkeys(credentialId: string) {
    const rows = await this.#rows(
      "SELECT * FROM passkeys WHERE credential_id = $1",
      [credentialId],
    );
    return rows.map((row) => ({
      credentialId,
      publicKey: String(row.public_key),
      wallet: row.wallet as SavedWallet,
    }));
  }

  async hasPasskey(sessionId: string) {
    const rows = await this.#rows(
      "SELECT FROM passkeys WHERE session_id = $1 LIMIT 1",
      [sessionId],
    );
    return rows.length === 1;
  }
}

const toOrder = (row: Record<string, unknown>): Order => ({
  id: String(row.id),
  sessionId: String(row.session_id),
  listingId: String(row.listing_id),
  product: String(row.product),
  pricePaidCents: Number(row.price_paid_cents),
  createdAt: Number(row.created_at),
});
