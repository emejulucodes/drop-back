/**
 * The database's history. The position is the number: add new migrations at the
 * end, and never change one that has run on the live site.
 */
export const MIGRATIONS: readonly (readonly [name: string, sql: string])[] = [
  [
    // The live database had these tables before migrations were numbered.
    "sessions, listings and orders",
    `CREATE TABLE IF NOT EXISTS sessions (id text PRIMARY KEY);
    CREATE TABLE IF NOT EXISTS listings (
      id text PRIMARY KEY,
      session_id text NOT NULL REFERENCES sessions,
      product text NOT NULL,
      price_cents integer NOT NULL CHECK (price_cents > 0)
    );
    ALTER TABLE listings ADD COLUMN IF NOT EXISTS dropped_at bigint;
    CREATE INDEX IF NOT EXISTS listings_session ON listings (session_id);
    -- One protection number per order keeps a session's limit, even when two
    -- requests arrive at the same moment.
    CREATE TABLE IF NOT EXISTS orders (
      id text PRIMARY KEY,
      session_id text NOT NULL REFERENCES sessions,
      listing_id text NOT NULL REFERENCES listings,
      product text NOT NULL,
      price_paid_cents integer NOT NULL,
      created_at bigint NOT NULL,
      sequence bigint GENERATED ALWAYS AS IDENTITY,
      protection integer,
      UNIQUE (session_id, protection)
    );
    -- What each day's receipts could pay out in total.
    CREATE TABLE IF NOT EXISTS daily_promises (
      day bigint PRIMARY KEY,
      cents bigint NOT NULL
    );`,
  ],
  [
    "passkeys",
    `CREATE TABLE passkeys (
      credential_id text NOT NULL,
      public_key text NOT NULL,
      session_id text NOT NULL REFERENCES sessions,
      wallet jsonb NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY (credential_id, public_key)
    );
    CREATE INDEX passkeys_session ON passkeys (session_id);
    -- When two visits become one, an older copy of the same product stays
    -- behind the orders that were placed on it, but is no longer for sale.
    ALTER TABLE listings ADD COLUMN retired boolean NOT NULL DEFAULT false;
    DROP INDEX IF EXISTS listings_product;
    CREATE UNIQUE INDEX listings_product ON listings (session_id, product)
      WHERE NOT retired;`,
  ],
  [
    "contract events",
    `CREATE TABLE contract_events (
      deployment text NOT NULL,
      id text NOT NULL,
      event jsonb NOT NULL,
      sequence bigint GENERATED ALWAYS AS IDENTITY,
      PRIMARY KEY (deployment, id)
    );
    CREATE TABLE contract_cursors (
      deployment text PRIMARY KEY,
      cursor text NOT NULL
    );`,
  ],
  [
    "payments",
    `CREATE TABLE payments (
      id text PRIMARY KEY,
      session_id text NOT NULL REFERENCES sessions,
      items jsonb NOT NULL,
      total_cents integer NOT NULL CHECK (total_cents > 0),
      created_at bigint NOT NULL,
      tx text UNIQUE,
      valid_until bigint,
      paid_at bigint
    );
    CREATE INDEX payments_session ON payments (session_id);
    -- Empty for orders from before payments were real.
    ALTER TABLE orders ADD COLUMN payment_tx text REFERENCES payments (tx);
    -- Test money given to new wallets, once each.
    CREATE TABLE starters (
      wallet text PRIMARY KEY,
      day bigint NOT NULL,
      tx text NOT NULL UNIQUE,
      valid_until bigint NOT NULL,
      confirmed boolean NOT NULL
    );
    CREATE INDEX starters_day ON starters (day);`,
  ],
  [
    "commissions",
    `ALTER TABLE payments
      ADD COLUMN commission_tx text UNIQUE,
      ADD COLUMN commission_valid_until bigint,
      ADD COLUMN commission_stroops bigint,
      ADD COLUMN commission_paid boolean NOT NULL DEFAULT false;
    CREATE INDEX payments_due ON payments (paid_at) WHERE NOT commission_paid;`,
  ],
  [
    "stock, names and the main shop",
    `ALTER TABLE listings
      ADD COLUMN stock integer NOT NULL DEFAULT 25 CHECK (stock >= 0),
      ADD COLUMN name text,
      ADD COLUMN hidden boolean NOT NULL DEFAULT false;
    ALTER TABLE orders ADD COLUMN name text;
    -- What the owner changed in the main shop.
    CREATE TABLE main_shelf (
      product text PRIMARY KEY,
      price_cents integer NOT NULL CHECK (price_cents > 0),
      stock integer NOT NULL CHECK (stock >= 0),
      name text,
      hidden boolean NOT NULL
    );`,
  ],
  [
    "test money again on another day",
    `ALTER TABLE starters DROP CONSTRAINT starters_pkey;
    ALTER TABLE starters ADD PRIMARY KEY (wallet, day);`,
  ],
];
