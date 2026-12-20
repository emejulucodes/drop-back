import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { PGlite } from "@electric-sql/pglite";
import pg from "pg";
import { type Database, migrate } from "../lib/data/database.ts";
import { MIGRATIONS } from "../lib/data/migrations.ts";
import { EventHistory } from "../lib/network/event-history.ts";
import { type DropBackEvent, EventIndex } from "../lib/network/event-index.ts";

const applied = async (database: PGlite) =>
  (
    await database.query<{ id: number; name: string }>(
      "SELECT id, name FROM schema_migrations ORDER BY id",
    )
  ).rows;

test("each migration runs once, in order", async () => {
  const database = new PGlite();
  await Promise.all([migrate(database), migrate(database)]);
  await migrate(database);
  assert.deepEqual(
    await applied(database),
    MIGRATIONS.map(([name], index) => ({ id: index + 1, name })),
  );
});

test("a migration that fails leaves nothing behind", async () => {
  const database = new PGlite();
  const good = ["good", "CREATE TABLE a (id integer);"] as const;
  const bad = ["bad", "CREATE TABLE b (id integer); SELECT 1/0;"] as const;
  await assert.rejects(migrate(database, [good, bad]));
  assert.deepEqual(await applied(database), [{ id: 1, name: "good" }]);
  await assert.rejects(database.query("SELECT * FROM b"), /does not exist/);
  const mended = ["bad", "CREATE TABLE b (id integer);"] as const;
  await migrate(database, [good, mended]);
  assert.equal((await applied(database)).length, 2);
});

const created: DropBackEvent = {
  name: "PolicyCreated",
  tx: "created",
  at: 1_000,
  orderId: "order",
  protection: {
    policyId: 7n,
    listingId: "mug-1",
    pricePaidCents: 12_000,
    capCents: 3_000,
    expiresAt: 5_000,
  },
};
const paid: DropBackEvent = {
  name: "ClaimPaid",
  tx: "claim",
  at: 1_300,
  policyId: 7n,
  payout: {
    firstReading: 1n,
    secondReading: 2n,
    stroops: 9_007_199_254_740_993n,
  },
};

async function outlivesTheStore(database: Database) {
  await migrate(database);
  const ours = randomUUID(); // a server keeps what earlier runs left
  const before = new EventIndex(
    async () => ({ events: [created], cursor: "9", upToDate: true }),
    new EventHistory(database, ours),
  );
  await before.refresh(0);

  // A new store. The network has only what came after the cursor.
  const asked: (string | undefined)[] = [];
  const after = new EventIndex(async (cursor) => {
    asked.push(cursor);
    return { events: [paid], cursor: "10", upToDate: true };
  }, new EventHistory(database, ours));
  await after.refresh(0);
  assert.deepEqual(asked, ["9"]);
  const protection = after.protection("order");
  assert.equal(protection?.createdAt, 1_000);
  assert.equal(protection?.policyId, 7n);
  assert.equal(protection?.payout?.stroops, 9_007_199_254_740_993n);

  const other = await new EventHistory(database, randomUUID()).load();
  assert.deepEqual(other, { events: [] });
}

test("a protection outlives the store and the network's memory", () =>
  outlivesTheStore(new PGlite()));

const url = process.env.TEST_DATABASE_URL;
test("the same on a database server", { skip: !url }, async () => {
  const pool = new pg.Pool({ connectionString: url });
  await outlivesTheStore(pool);
  await pool.end();
});

test("an event that could not be kept is read again", async () => {
  const database = new PGlite();
  await migrate(database);
  const history = new EventHistory(database, "ours");
  const asked: (string | undefined)[] = [];
  let fail = true;
  const index = new EventIndex(
    async (cursor) => {
      asked.push(cursor);
      return { events: [created], cursor: "9", upToDate: true };
    },
    {
      load: () => history.load(),
      save: async (events, cursor) => {
        if (fail) throw new Error("database");
        await history.save(events, cursor);
      },
    },
  );
  await assert.rejects(index.refresh(0), /database/);
  fail = false;
  await index.refresh(10_000);
  await history.save([created], "9"); // twice changes nothing
  assert.deepEqual(asked, [undefined, undefined]);
  assert.equal((await history.load()).events.length, 1);
});
