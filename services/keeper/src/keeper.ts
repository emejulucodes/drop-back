/**
 * Decides what to do next for every active policy.
 *
 * Everything it needs to carry on is on the ledger, so it can be restarted at
 * any point. Two copies can run together: the contracts accept each
 * observation once and pay each policy once.
 */

/** Times are Unix seconds, prices are US cents. */
export interface Policy {
  id: bigint;
  listingId: string;
  pricePaidCents: number;
  createdAt: number;
  expiresAt: number;
  active: boolean;
}

export interface Reading {
  id: bigint;
  priceCents: number;
  observedAt: number;
}

export interface Chain {
  readonly minGapSecs: number;
  /** How long after its end a policy can still be claimed. */
  readonly claimGraceSecs: number;
  /** `undefined` if no policy has this ID yet. */
  policy(id: bigint): Promise<Policy | undefined>;
  /** The latest 20 proven readings. */
  readings(listingId: string): Promise<Reading[]>;
  /** Claims and returns the transaction hash. */
  claim(policyId: bigint, first: bigint, second: bigint): Promise<string>;
  /** Closes an unused policy, which frees its money in the pool. */
  expire(policyId: bigint): Promise<string>;
}

/** A proven price that has not been sent to the ledger yet. */
export interface Proof {
  priceCents: number;
  observedAt: number;
  /** Sends it to `attest` and returns the transaction hash. */
  submit(): Promise<string>;
}

/** Where proofs come from: the watchers, or Reclaim through our prover. */
export interface ProofSource {
  /** The earliest time that a proof asked for now would carry. */
  clock(): number;
  prove(listingId: string): Promise<Proof>;
  /** How many of the sources answer now, and how many a proof needs. */
  answering(): Promise<{ answering: number; needed: number }>;
}

/** What others may know about this keeper. */
export interface KeeperState {
  /** When it last finished a round over every policy. */
  roundAt: number;
  /** Whether it could read the contracts in that round. */
  seesNetwork: boolean;
  /** Payouts that are due, but that the last attempt could not make. */
  failedClaims: number;
}

export interface KeeperOptions {
  chain: Chain;
  proofs: ProofSource;
  /** The store's current price. Only a hint: a proof is needed to act on it. */
  price(listingId: string): Promise<number>;
  now?: () => number;
  log?: (message: string) => void;
}

const BATCH = 10;
const DISCOVERY = "finding policies";
const CLAIM = "claim of policy";

export class Keeper {
  readonly #options: Required<KeeperOptions>;
  #nextId = 1n;
  readonly #active = new Map<bigint, Policy>();
  /** Readings seen so far, because the contract lists only the latest 20. */
  readonly #readings = new Map<string, Map<bigint, Reading>>();
  readonly #lastProblem = new Map<string, string>();
  #roundAt: number;

  constructor(options: KeeperOptions) {
    this.#options = {
      now: () => Math.floor(Date.now() / 1_000),
      log: console.log,
      ...options,
    };
    this.#roundAt = this.#options.now();
  }

  get state(): KeeperState {
    const problems = [...this.#lastProblem.keys()];
    return {
      roundAt: this.#roundAt,
      seesNetwork: !this.#lastProblem.has(DISCOVERY),
      failedClaims: problems.filter((name) => name.startsWith(CLAIM)).length,
    };
  }

  /** One round over every active policy. Never throws. */
  async tick(): Promise<void> {
    await this.#attempt(DISCOVERY, () => this.#discover());
    const listings = new Map<string, Policy[]>();
    for (const policy of this.#active.values()) {
      const group = listings.get(policy.listingId) ?? [];
      listings.set(policy.listingId, [...group, policy]);
    }
    for (const id of this.#readings.keys()) {
      if (!listings.has(id)) this.#readings.delete(id);
    }

    // Look at many listings at once, but send one transaction at a time.
    const work = [...listings];
    for (let i = 0; i < work.length; i += BATCH) {
      const batch = await Promise.all(
        work.slice(i, i + BATCH).map(async ([listingId, policies]) => ({
          listingId,
          policies,
          price: await this.#attempt(`price of ${listingId}`, () =>
            this.#options.price(listingId),
          ),
          refreshed: await this.#refresh(listingId),
        })),
      );
      for (const { listingId, policies, price, refreshed } of batch) {
        // Without the stored readings it could take one it does not need.
        if (!refreshed) continue;
        if (price !== undefined) {
          await this.#takeReading(listingId, policies, price);
        }
        for (const policy of policies) await this.#settle(policy);
      }
    }
    this.#roundAt = this.#options.now();
  }

  async #discover(): Promise<void> {
    for (;;) {
      const ids = Array.from(
        { length: BATCH },
        (_, i) => this.#nextId + BigInt(i),
      );
      const found = await Promise.all(
        ids.map((id) => this.#options.chain.policy(id)),
      );
      for (const policy of found) {
        if (!policy) return;
        if (policy.active) this.#active.set(policy.id, policy);
        this.#nextId = policy.id + 1n;
      }
    }
  }

  async #refresh(listingId: string): Promise<boolean> {
    const latest = await this.#attempt(`readings of ${listingId}`, () =>
      this.#options.chain.readings(listingId),
    );
    const known = this.#readings.get(listingId) ?? new Map();
    for (const reading of latest ?? []) known.set(reading.id, reading);
    this.#readings.set(listingId, known);
    return latest !== undefined;
  }

  /** Takes one reading if any policy on this listing needs it now. */
  async #takeReading(listingId: string, policies: Policy[], price: number) {
    const waiting = policies.filter((policy) =>
      this.#needsReading(policy, this.#options.proofs.clock()),
    );
    const highest = Math.max(...waiting.map((p) => p.pricePaidCents));
    if (price >= highest) return; // also when nothing is waiting
    await this.#attempt(`reading of ${listingId}`, async () => {
      const proof = await this.#options.proofs.prove(listingId);
      if (proof.priceCents >= highest) return;
      if (!waiting.some((p) => this.#needsReading(p, proof.observedAt))) {
        throw new Error(
          `its time, ${proof.observedAt}, is too early for every policy`,
        );
      }
      const hash = await proof.submit();
      this.#options.log(
        `reading of ${listingId} at ${proof.priceCents} cents: ${hash}`,
      );
    });
    // Even after a failure: the reading may have arrived, or come from another
    // keeper.
    await this.#refresh(listingId);
  }

  /** Whether a reading observed at `time` would help this policy. */
  #needsReading(policy: Policy, time: number): boolean {
    if (time <= policy.createdAt || time > policy.expiresAt) return false;
    const usable = this.#usable(policy);
    if (bestPair(usable, this.#options.chain.minGapSecs)) return false;
    const first = usable[0];
    return !first || time - first.observedAt >= this.#options.chain.minGapSecs;
  }

  /** Readings that the claim contract would accept for this policy, in order. */
  #usable(policy: Policy): Reading[] {
    return [...(this.#readings.get(policy.listingId)?.values() ?? [])]
      .filter(
        (reading) =>
          reading.observedAt > policy.createdAt &&
          reading.observedAt <= policy.expiresAt &&
          reading.priceCents < policy.pricePaidCents,
      )
      .sort((a, b) => a.observedAt - b.observedAt);
  }

  /** Pays the policy if it can be paid, or ends it if its time is over. */
  async #settle(policy: Policy): Promise<void> {
    const { chain, log, now } = this.#options;
    const pair = bestPair(this.#usable(policy), chain.minGapSecs);
    if (!pair && now() <= policy.expiresAt + chain.claimGraceSecs) return;
    const name = `${pair ? CLAIM : "expiry of policy"} ${policy.id}`;
    const hash = await this.#attempt(name, () =>
      pair
        ? chain.claim(policy.id, pair[0].id, pair[1].id)
        : chain.expire(policy.id),
    );
    if (hash !== undefined) {
      log(`${name}: ${hash}`);
      this.#active.delete(policy.id);
      return;
    }
    // Another keeper, or this one before a lost answer, may have closed it.
    const current = await this.#attempt(`status of policy ${policy.id}`, () =>
      chain.policy(policy.id),
    );
    if (current && !current.active) {
      log(`policy ${policy.id} is already closed`);
      this.#lastProblem.delete(name);
      this.#active.delete(policy.id);
    }
  }

  /** Runs one step. A failure is logged and left for the next round. */
  async #attempt<T>(
    name: string,
    step: () => Promise<T>,
  ): Promise<T | undefined> {
    try {
      const result = await step();
      this.#lastProblem.delete(name);
      return result;
    } catch (error) {
      const problem = error instanceof Error ? error.message : String(error);
      // The same problem every 15 seconds would bury everything else.
      if (this.#lastProblem.get(name) !== problem) {
        this.#options.log(`${name} failed, will retry: ${problem}`);
        this.#lastProblem.set(name, problem);
      }
      return undefined;
    }
  }
}

/**
 * The two readings, at least the gap apart, that pay the shopper most. The
 * contract pays from the higher price of the two. `readings` is in time order.
 */
function bestPair(
  readings: Reading[],
  minGapSecs: number,
): [Reading, Reading] | undefined {
  let best: [Reading, Reading] | undefined;
  let bestPrice = Number.POSITIVE_INFINITY;
  for (const first of readings) {
    for (const second of readings) {
      if (second.observedAt - first.observedAt < minGapSecs) continue;
      const price = Math.max(first.priceCents, second.priceCents);
      if (price < bestPrice) {
        best = [first, second];
        bestPrice = price;
      }
    }
  }
  return best;
}
