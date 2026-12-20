import type { Database } from "./database.ts";
import type { Passkey, SavedWallet } from "./passkey.ts";
import type {
  Listing,
  NewPayment,
  Order,
  Payment,
  PaymentItem,
  ReceiptAnswer,
  ReceiptLimits,
  SentCommission,
  Starter,
  StoreRepository,
} from "./repository.ts";

const UNIQUE_VIOLATION = "23505";
const ORDERS = `
  SELECT orders.*, payments.commission_tx FROM orders
  LEFT JOIN payments ON payments.tx = orders.payment_tx
    AND payments.commission_paid`;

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

  async createPayment({ id, sessionId, createdAt, items }: NewPayment) {
    const rows = await this.#rows(
      `INSERT INTO payments (id, session_id, created_at, items, total_cents)
       SELECT $1, $2, $3::bigint,
         jsonb_agg(jsonb_build_object(
           'orderId', item.order_id, 'listingId', listings.id,
           'product', listings.product, 'priceCents', listings.price_cents
         ) ORDER BY item.position),
         sum(listings.price_cents)
       FROM unnest($4::text[], $5::text[])
         WITH ORDINALITY AS item (order_id, listing_id, position)
       JOIN listings ON listings.id = item.listing_id
         AND listings.session_id = $2
       HAVING count(*) > 0 AND count(*) = cardinality($4::text[])
       RETURNING *`,
      [
        id,
        sessionId,
        createdAt,
        items.map((item) => item.orderId),
        items.map((item) => item.listingId),
      ],
    );
    return rows.map(toPayment)[0];
  }

  async payment(sessionId: string, paymentId: string) {
    const rows = await this.#rows(
      "SELECT * FROM payments WHERE id = $2 AND session_id = $1",
      [sessionId, paymentId],
    );
    return rows.map(toPayment)[0];
  }

  async sentPayments(sessionId?: string) {
    const rows = await this.#rows(
      `SELECT * FROM payments
       WHERE ($1::text IS NULL OR session_id = $1)
         AND tx IS NOT NULL AND paid_at IS NULL`,
      [sessionId ?? null],
    );
    return rows.map(toPayment);
  }

  async startPayment(id: string, tx: string, validUntil: number) {
    const rows = await this.#rows(
      `UPDATE payments SET tx = $2, valid_until = $3
       WHERE id = $1 AND tx IS NULL RETURNING id`,
      [id, tx, validUntil],
    );
    return rows.length === 1;
  }

  async clearPayment(id: string, tx: string) {
    await this.#rows(
      `UPDATE payments SET tx = NULL, valid_until = NULL
       WHERE id = $1 AND tx = $2 AND paid_at IS NULL`,
      [id, tx],
    );
  }

  /** One statement: there is never a payment without its orders. */
  async finishPayment(id: string, tx: string, at: number) {
    await this.#rows(
      `WITH paid AS (
         UPDATE payments SET paid_at = $3
         WHERE id = $1 AND tx = $2 AND paid_at IS NULL RETURNING *
       )
       INSERT INTO orders (
         id, session_id, listing_id, product, price_paid_cents, created_at,
         payment_tx
       )
       SELECT item."orderId", paid.session_id, item."listingId", item.product,
         item."priceCents", paid.created_at, paid.tx
       FROM paid, jsonb_to_recordset(paid.items) AS item (
         "orderId" text, "listingId" text, product text, "priceCents" integer
       )`,
      [id, tx, at],
    );
  }

  async dueCommissions() {
    const rows = await this.#rows(
      `SELECT * FROM payments
       WHERE paid_at IS NOT NULL AND NOT commission_paid ORDER BY paid_at`,
      [],
    );
    return rows.map(toPayment);
  }

  async startCommission(
    id: string,
    { stroops, tx, validUntil }: SentCommission,
  ) {
    const rows = await this.#rows(
      `UPDATE payments SET commission_tx = $2, commission_valid_until = $3,
         commission_stroops = $4
       WHERE id = $1 AND paid_at IS NOT NULL AND commission_tx IS NULL
       RETURNING id`,
      [id, tx, validUntil, String(stroops)],
    );
    return rows.length === 1;
  }

  async clearCommission(id: string, tx: string) {
    await this.#rows(
      `UPDATE payments SET commission_tx = NULL, commission_valid_until = NULL,
         commission_stroops = NULL
       WHERE id = $1 AND commission_tx = $2 AND NOT commission_paid`,
      [id, tx],
    );
  }

  async finishCommission(id: string, tx: string) {
    await this.#rows(
      `UPDATE payments SET commission_paid = true
       WHERE id = $1 AND commission_tx = $2`,
      [id, tx],
    );
  }

  async commissionTotals() {
    const [row] = await this.#rows(
      `SELECT count(*) AS count, coalesce(sum(commission_stroops), 0) AS stroops
       FROM payments WHERE commission_paid`,
      [],
    );
    return {
      count: Number(row?.count),
      stroops: BigInt(String(row?.stroops)),
    };
  }

  async starter(wallet: string): Promise<Starter | undefined> {
    const [row] = await this.#rows("SELECT * FROM starters WHERE wallet = $1", [
      wallet,
    ]);
    return (
      row && {
        wallet,
        day: Number(row.day),
        tx: String(row.tx),
        validUntil: Number(row.valid_until),
        confirmed: row.confirmed === true,
      }
    );
  }

  /** Requests at the same moment can pass the day's limit by a few. */
  async addStarter(starter: Starter, perDay: number) {
    const { confirmed, day, tx, validUntil, wallet } = starter;
    const rows = await this.#rows(
      `INSERT INTO starters (wallet, day, tx, valid_until, confirmed)
       SELECT $1, $2::bigint, $3, $4::bigint, $5::boolean
       WHERE (SELECT count(*) FROM starters WHERE day = $2::bigint) < $6::bigint
       ON CONFLICT DO NOTHING RETURNING wallet`,
      [wallet, day, tx, validUntil, confirmed, perDay],
    );
    return rows.length === 1;
  }

  async confirmStarter(wallet: string) {
    await this.#rows("UPDATE starters SET confirmed = true WHERE wallet = $1", [
      wallet,
    ]);
  }

  async removeStarter(wallet: string, tx: string) {
    await this.#rows("DELETE FROM starters WHERE wallet = $1 AND tx = $2", [
      wallet,
      tx,
    ]);
  }

  async order(sessionId: string, orderId: string) {
    const rows = await this.#rows(
      `${ORDERS} WHERE orders.id = $2 AND orders.session_id = $1`,
      [sessionId, orderId],
    );
    return rows.map(toOrder)[0];
  }

  async orders(sessionId: string) {
    const rows = await this.#rows(
      `${ORDERS} WHERE orders.session_id = $1 ORDER BY orders.sequence DESC`,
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
    const isFree = (await this.wallets(sessionId)).length === 0;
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
       ), moved_payments AS (
         UPDATE payments SET session_id = $2 WHERE session_id = $1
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

  async wallets(sessionId: string) {
    const rows = await this.#rows(
      `SELECT wallet->>'contractId' AS id FROM passkeys
       WHERE session_id = $1 ORDER BY created_at`,
      [sessionId],
    );
    return rows.map(({ id }) => String(id));
  }
}

const toOrder = (row: Record<string, unknown>): Order => ({
  id: String(row.id),
  sessionId: String(row.session_id),
  listingId: String(row.listing_id),
  product: String(row.product),
  pricePaidCents: Number(row.price_paid_cents),
  createdAt: Number(row.created_at),
  ...(row.payment_tx !== null && { tx: String(row.payment_tx) }),
  ...(row.commission_tx !== null && {
    commissionTx: String(row.commission_tx),
  }),
});

const toPayment = (row: Record<string, unknown>): Payment => ({
  id: String(row.id),
  sessionId: String(row.session_id),
  totalCents: Number(row.total_cents),
  items: row.items as PaymentItem[],
  createdAt: Number(row.created_at),
  ...(row.tx !== null && {
    sent: { tx: String(row.tx), validUntil: Number(row.valid_until) },
  }),
  ...(row.paid_at !== null && { paidAt: Number(row.paid_at) }),
  ...(row.commission_tx !== null && {
    commission: {
      tx: String(row.commission_tx),
      validUntil: Number(row.commission_valid_until),
      stroops: BigInt(String(row.commission_stroops)),
      paid: row.commission_paid === true,
    },
  }),
});
