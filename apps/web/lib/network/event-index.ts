import type { Payout, Protection, Reading } from "./timeline.ts";

/** One event of our contracts, with where and when it happened. */
export type DropBackEvent = { tx: string; at: number } & (
  | {
      name: "PolicyCreated";
      orderId: string;
      protection: Omit<Protection, "createdAt" | "tx">;
    }
  | { name: "PolicyExpired"; policyId: bigint }
  | { name: "ReadingAccepted"; reading: Omit<Reading, "tx"> }
  | {
      name: "ClaimPaid";
      policyId: bigint;
      payout: Omit<Payout, "paidAt" | "tx">;
    }
);

export interface EventPage {
  events: DropBackEvent[];
  cursor: string;
  /** False if there is more to read. */
  upToDate: boolean;
}

/** Reads the page after `cursor`, or the oldest page the network still has. */
type EventReader = (cursor?: string) => Promise<EventPage>;

/** Keeps events for longer than the network does. */
export interface History {
  load(): Promise<{ events: DropBackEvent[]; cursor?: string }>;
  /** Keeps these events, and that everything before `cursor` was read. */
  save(events: DropBackEvent[], cursor: string): Promise<void>;
}

const MIN_REFRESH_MS = 2_000;
/** While the network is away, only one visitor in this time waits for it. */
const RETRY_MS = 10_000;

/**
 * Everything that our contracts announced, kept in memory for all visitors. It
 * reads only what is new. Without a history, a restart loses what the network
 * has forgotten too.
 */
export class EventIndex {
  readonly #read: EventReader;
  readonly #history?: History;
  #loaded = false;
  readonly #byOrder = new Map<string, Protection>();
  readonly #byPolicy = new Map<bigint, Protection>();
  readonly #readings = new Map<string, Map<bigint, Reading>>();
  #cursor?: string;
  #refreshedAt = Number.NEGATIVE_INFINITY;
  #refreshing?: Promise<void>;
  #failure?: { at: number; error: unknown };

  constructor(read: EventReader, history?: History) {
    this.#read = read;
    this.#history = history;
  }

  /**
   * Visitors who ask at the same moment share one request. After a failure,
   * everything that was read before is still here.
   */
  refresh(now = Date.now()): Promise<void> {
    if (now - this.#refreshedAt < MIN_REFRESH_MS) return Promise.resolve();
    if (this.#failure && now - this.#failure.at < RETRY_MS) {
      return Promise.reject(this.#failure.error);
    }
    this.#refreshing ??= this.#readAll()
      .then(() => {
        this.#refreshedAt = now;
        this.#failure = undefined;
      })
      .catch((error) => {
        this.#failure = { at: now, error };
        throw error;
      })
      .finally(() => {
        this.#refreshing = undefined;
      });
    return this.#refreshing;
  }

  protection(orderId: string): Protection | undefined {
    return this.#byOrder.get(orderId);
  }

  readings(listingId: string): Reading[] {
    return [...(this.#readings.get(listingId)?.values() ?? [])].sort(
      (a, b) => b.observedAt - a.observedAt,
    );
  }

  /** Every protection anybody made, the newest first. */
  all(): Protection[] {
    return [...this.#byPolicy.values()].sort(
      (a, b) => b.createdAt - a.createdAt,
    );
  }

  /** The newest payouts to anybody, with what was bought. */
  payouts(count: number): (Protection & { payout: Payout })[] {
    return [...this.#byPolicy.values()]
      .flatMap((item) =>
        item.payout ? [{ ...item, payout: item.payout }] : [],
      )
      .sort((a, b) => b.payout.paidAt - a.payout.paidAt)
      .slice(0, count);
  }

  async #readAll() {
    if (this.#history && !this.#loaded) {
      const { events, cursor } = await this.#history.load();
      for (const event of events) this.#add(event);
      this.#cursor = cursor;
      this.#loaded = true;
    }
    for (;;) {
      const page = await this.#read(this.#cursor);
      if (page.events.length > 0 || page.upToDate) {
        await this.#history?.save(page.events, page.cursor);
      }
      for (const event of page.events) this.#add(event);
      this.#cursor = page.cursor;
      if (page.upToDate) return;
    }
  }

  /** Adding an event twice changes nothing. */
  #add(event: DropBackEvent) {
    const { at, tx } = event;
    if (event.name === "PolicyCreated") {
      const protection = { ...event.protection, createdAt: at, tx };
      this.#byOrder.set(event.orderId, protection);
      this.#byPolicy.set(protection.policyId, protection);
    } else if (event.name === "ReadingAccepted") {
      const { listingId, id } = event.reading;
      const known = this.#readings.get(listingId) ?? new Map();
      this.#readings.set(listingId, known.set(id, { ...event.reading, tx }));
    } else {
      // Absent if the purchase is older than the network's history.
      const protection = this.#byPolicy.get(event.policyId);
      if (!protection) return;
      if (event.name === "PolicyExpired") protection.expiredTx = tx;
      else protection.payout = { ...event.payout, paidAt: at, tx };
    }
  }
}
