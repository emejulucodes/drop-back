import type {
  Listing,
  NewOrder,
  Order,
  ReceiptAnswer,
  ReceiptLimits,
  StoreRepository,
} from "./repository.ts";

/** The part of a `pg` pool that this needs. */
export interface Database {
  query(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[] }>;
}

const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS sessions (id text PRIMARY KEY)",
  `CREATE TABLE IF NOT EXISTS listings (
    id text PRIMARY KEY,
    session_id text NOT NULL REFERENCES sessions,
    product text NOT NULL,
    price_cents integer NOT NULL CHECK (price_cents > 0)
  )`,
  // Added after the first release.
  "ALTER TABLE listings ADD COLUMN IF NOT EXISTS dropped_at bigint",
  "CREATE INDEX IF NOT EXISTS listings_session ON listings (session_id)",
  // One copy of each product, even when two requests arrive together.
  "CREATE UNIQUE INDEX IF NOT EXISTS listings_product ON listings (session_id, product)",
  // `protection` numbers a session's protected orders 1, 2, 3. The unique rule
  // keeps the limit even when two requests arrive at the same moment.
  `CREATE TABLE IF NOT EXISTS orders (
    id text PRIMARY KEY,
    session_id text NOT NULL REFERENCES sessions,
    listing_id text NOT NULL REFERENCES listings,
    product text NOT NULL,
    price_paid_cents integer NOT NULL,
    created_at bigint NOT NULL,
    sequence bigint GENERATED ALWAYS AS IDENTITY,
    protection integer,
    UNIQUE (session_id, protection)
  )`,
  // What each day's receipts could pay out in total.
  `CREATE TABLE IF NOT EXISTS daily_promises (
    day bigint PRIMARY KEY,
    cents bigint NOT NULL
  )`,
];
const UNIQUE_VIOLATION = "23505";

export class PostgresRepository implements StoreRepository {
  readonly #database: Database;

  /** Creates any missing tables. */
  static async open(database: Database): Promise<PostgresRepository> {
    for (const statement of SCHEMA) await database.query(statement);
    return new PostgresRepository(database);
  }

  private constructor(database: Database) {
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
       VALUES ($2, $1, $3, $4) ON CONFLICT (session_id, product) DO NOTHING`,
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
}

const toOrder = (row: Record<string, unknown>): Order => ({
  id: String(row.id),
  sessionId: String(row.session_id),
  listingId: String(row.listing_id),
  product: String(row.product),
  pricePaidCents: Number(row.price_paid_cents),
  createdAt: Number(row.created_at),
});
