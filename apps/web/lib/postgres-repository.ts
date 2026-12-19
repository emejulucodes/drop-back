import type {
  Listing,
  NewOrder,
  Order,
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
  "CREATE INDEX IF NOT EXISTS listings_session ON listings (session_id)",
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

  async listings(sessionId: string): Promise<Listing[]> {
    const rows = await this.#rows(
      "SELECT id, product, price_cents FROM listings WHERE session_id = $1",
      [sessionId],
    );
    return rows.map((row) => ({
      id: String(row.id),
      product: String(row.product),
      priceCents: Number(row.price_cents),
    }));
  }

  async price(listingId: string) {
    const [row] = await this.#rows(
      "SELECT price_cents FROM listings WHERE id = $1",
      [listingId],
    );
    return row && Number(row.price_cents);
  }

  async dropPrice(sessionId: string, listingId: string, priceCents: number) {
    const rows = await this.#rows(
      `UPDATE listings SET price_cents = $3
       WHERE id = $2 AND session_id = $1 AND price_cents > $3 RETURNING id`,
      [sessionId, listingId, priceCents],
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

  async allowReceipt(sessionId: string, orderId: string, limit: number) {
    for (;;) {
      try {
        const rows = await this.#rows(
          `UPDATE orders SET protection = coalesce(protection, (
             SELECT min(free) FROM generate_series(1, $3::integer) AS free
             WHERE free NOT IN (
               SELECT protection FROM orders
               WHERE session_id = $1 AND protection IS NOT NULL
             )
           ))
           WHERE id = $2 AND session_id = $1 RETURNING protection`,
          [sessionId, orderId, limit],
        );
        return typeof rows[0]?.protection === "number";
      } catch (error) {
        // Another request took that number first. Each time this happens one
        // fewer is free, so it ends.
        if ((error as { code?: unknown }).code !== UNIQUE_VIOLATION)
          throw error;
      }
    }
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
