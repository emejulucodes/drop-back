import type { Database } from "../data/database.ts";
import type { DropBackEvent, History } from "./event-index.ts";

/**
 * The contracts' events in our own database. The test network forgets them
 * after 7 days, but a protection lasts 30.
 */
export class EventHistory implements History {
  readonly #database: Database;
  /** Its `policy` contract. A new deployment starts with an empty history. */
  readonly #deployment: string;

  constructor(database: Database, deployment: string) {
    this.#database = database;
    this.#deployment = deployment;
  }

  async load() {
    const events = await this.#database.query(
      "SELECT event FROM contract_events WHERE deployment = $1 ORDER BY sequence",
      [this.#deployment],
    );
    const cursors = await this.#database.query(
      "SELECT cursor FROM contract_cursors WHERE deployment = $1",
      [this.#deployment],
    );
    const cursor = cursors.rows[0]?.cursor;
    return {
      events: events.rows.map(({ event }) => unpack(event) as DropBackEvent),
      ...(cursor !== undefined && { cursor: String(cursor) }),
    };
  }

  /** One statement: a cursor must never move past an event that was not kept. */
  async save(events: DropBackEvent[], cursor: string) {
    await this.#database.query(
      `WITH kept AS (
         INSERT INTO contract_events (deployment, id, event)
         SELECT $1, item.id, item.event::jsonb
         FROM unnest($2::text[], $3::text[])
           WITH ORDINALITY AS item (id, event, position)
         ORDER BY position
         ON CONFLICT DO NOTHING
       )
       INSERT INTO contract_cursors VALUES ($1, $4)
       ON CONFLICT (deployment) DO UPDATE SET cursor = excluded.cursor`,
      [this.#deployment, events.map(idOf), events.map(pack), cursor],
    );
  }
}

/** What happened to what. Each of these can happen once. */
function idOf(event: DropBackEvent): string {
  switch (event.name) {
    case "PolicyCreated":
      return `${event.name} ${event.protection.policyId}`;
    case "ReadingAccepted":
      return `${event.name} ${event.reading.id}`;
    default:
      return `${event.name} ${event.policyId}`;
  }
}

/** JSON has no large integers, so a bigint is kept as `{ "bigint": "7" }`. */
const pack = (event: DropBackEvent): string =>
  JSON.stringify(event, (_, value) =>
    typeof value === "bigint" ? { bigint: String(value) } : value,
  );

function unpack(value: unknown): unknown {
  if (typeof value !== "object" || value === null) return value;
  if ("bigint" in value) return BigInt(String(value.bigint));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, unpack(item)]),
  );
}
