import pg from "pg";
import { MIGRATIONS } from "./migrations.ts";

/** The part of a `pg` pool that the store needs. */
export interface Database {
  query(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: Record<string, unknown>[] }>;
}

export async function openDatabase(url: string): Promise<Database> {
  const pool = new pg.Pool({
    connectionString: url,
    // Say that something is wrong instead of waiting for ever.
    connectionTimeoutMillis: 5_000,
    query_timeout: 30_000,
  });
  // Without this, a dropped idle connection would end the whole process.
  pool.on("error", (error) => console.error("database:", error.message));
  await migrate(pool);
  return pool;
}

/** Any number: it makes two stores that start together take turns. */
const LOCK = 7_203_417;

/**
 * Brings the database up to date. Each migration runs once, in order. It is one
 * statement together with its record, so it happens completely or not at all.
 */
export async function migrate(
  database: Database,
  migrations: readonly (readonly [name: string, sql: string])[] = MIGRATIONS,
): Promise<void> {
  // Two stores can also collide here, so the lock comes first.
  await database.query(`DO $migration$ BEGIN
    PERFORM pg_advisory_xact_lock(${LOCK});
    CREATE TABLE IF NOT EXISTS schema_migrations (
      id integer PRIMARY KEY,
      name text NOT NULL,
      applied_at timestamptz NOT NULL DEFAULT now()
    );
  END $migration$`);
  for (const [index, [name, sql]] of migrations.entries()) {
    const id = index + 1;
    await database.query(`DO $migration$ BEGIN
      PERFORM pg_advisory_xact_lock(${LOCK});
      IF NOT EXISTS (SELECT FROM schema_migrations WHERE id = ${id}) THEN
        ${sql}
        INSERT INTO schema_migrations (id, name) VALUES (${id}, '${name}');
      END IF;
    END $migration$`);
  }
}
