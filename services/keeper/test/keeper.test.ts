import assert from "node:assert/strict";
import { test } from "node:test";
import {
  type Chain,
  Keeper,
  type Policy,
  type ProofSource,
  type Reading,
} from "../src/keeper.ts";

const START = 1_800_000_000;
const WINDOW = 2_592_000;
const GAP = 60;
const CAP = 3_000;
const GRACE = 120;

/**
 * TEST DOUBLE for the four contracts. It applies the same claim rules, so a
 * keeper that breaks one is refused here as it would be on the network. The
 * real contracts are used by `pnpm e2e:testnet`.
 */
class FakeNetwork implements Chain, ProofSource {
  time = START;
  readonly minGapSecs = GAP;
  readonly claimGraceSecs = GRACE;
  readonly policies: (Policy & { paidCents: number })[] = [];
  readonly stored: (Reading & { listingId: string })[] = [];
  readonly prices = new Map<string, number>();
  /** What the watchers see, if it differs from the store's answer. */
  provenPrice?: number;
  refusedClaims = 0;
  /** How far the proofs' clock is behind, and what the source believes. */
  lag = 0;
  assumedLag = 0;
  proofsAsked = 0;
  /** Names of calls that throw, once each, before or after taking effect. */
  readonly failBefore = new Set<string>();
  readonly failAfter = new Set<string>();

  answering = async () => ({ answering: 2, needed: 2 });

  #fail(set: Set<string>, name: string) {
    if (set.delete(name)) throw new Error(`simulated failure in ${name}`);
  }

  protect(listingId: string, pricePaidCents: number) {
    this.policies.push({
      id: BigInt(this.policies.length + 1),
      listingId,
      pricePaidCents,
      createdAt: this.time,
      expiresAt: this.time + WINDOW,
      active: true,
      paidCents: 0,
    });
    return this.policies[this.policies.length - 1] as Policy & {
      paidCents: number;
    };
  }

  async policy(id: bigint) {
    await null;
    this.#fail(this.failBefore, "policy");
    const found = this.policies[Number(id) - 1];
    return found && { ...found };
  }

  async readings(listingId: string) {
    await null;
    this.#fail(this.failBefore, `readings ${listingId}`);
    return this.stored
      .filter((reading) => reading.listingId === listingId)
      .reverse()
      .slice(0, 20);
  }

  async claim(policyId: bigint, first: bigint, second: bigint) {
    await null; // both keepers decide before either claim lands
    this.#fail(this.failBefore, "claim");
    const policy = this.policies[Number(policyId) - 1];
    const a = this.stored[Number(first) - 1];
    const b = this.stored[Number(second) - 1];
    assert(policy && a && b);
    const highest = Math.max(a.priceCents, b.priceCents);
    const valid =
      policy.active &&
      [a, b].every(
        (r) =>
          r.listingId === policy.listingId &&
          r.observedAt > policy.createdAt &&
          r.observedAt <= policy.expiresAt,
      ) &&
      b.observedAt - a.observedAt >= GAP &&
      highest < policy.pricePaidCents;
    if (!valid) {
      this.refusedClaims += 1;
      throw new Error("claim refused");
    }
    policy.active = false;
    policy.paidCents += Math.min(policy.pricePaidCents - highest, CAP);
    this.#fail(this.failAfter, "claim");
    return "hash";
  }

  expired = 0;

  async expire(policyId: bigint) {
    await null;
    this.#fail(this.failBefore, "expire");
    const policy = this.policies[Number(policyId) - 1];
    assert(policy?.active, "only an active policy can expire");
    assert(this.time > policy.expiresAt + GRACE, "too early to expire");
    policy.active = false;
    this.expired += 1;
    return "hash";
  }

  readonly price = async (listingId: string) => {
    this.#fail(this.failBefore, `price ${listingId}`);
    const price = this.prices.get(listingId);
    if (price === undefined) throw new Error("no such listing");
    return price;
  };

  clock() {
    return this.time - this.assumedLag;
  }

  async prove(listingId: string) {
    this.proofsAsked += 1;
    this.#fail(this.failBefore, "prove");
    const priceCents = this.provenPrice ?? (await this.price(listingId));
    const observedAt = this.time - this.lag;
    this.assumedLag = this.lag; // measured by the prover
    return {
      priceCents,
      observedAt,
      submit: async () => {
        await null;
        this.#fail(this.failBefore, "submit");
        const used = this.stored.some(
          (r) =>
            r.listingId === listingId &&
            r.priceCents === priceCents &&
            r.observedAt === observedAt,
        );
        if (used) throw new Error("reading already used");
        const id = BigInt(this.stored.length + 1);
        this.stored.push({ id, listingId, priceCents, observedAt });
        this.#fail(this.failAfter, "submit");
        return "hash";
      },
    };
  }

  keeper() {
    return new Keeper({
      chain: this,
      proofs: this,
      price: this.price,
      now: () => this.time,
      log: () => {},
    });
  }

  /** Runs every keeper together every 15 seconds. */
  async run(seconds: number, keepers: () => Keeper[]) {
    for (let passed = 0; passed < seconds; passed += 15) {
      this.time += 15;
      await Promise.all(keepers().map((keeper) => keeper.tick()));
    }
  }
}

/** A $120.00 purchase whose price then drops to $95.00. */
function dropped() {
  const net = new FakeNetwork();
  const policy = net.protect("kb-1", 12_000);
  net.prices.set("kb-1", 9_500);
  return { net, policy };
}

test("takes two readings a gap apart, then claims", async () => {
  const { net, policy } = dropped();
  const keeper = net.keeper();
  await net.run(15, () => [keeper]);
  assert.equal(net.stored.length, 1);
  await net.run(45, () => [keeper]);
  assert.equal(net.stored.length, 1, "no extra readings while waiting");
  assert.equal(policy.active, true);
  await net.run(15, () => [keeper]);
  assert.equal(net.stored.length, 2);
  assert.equal(policy.paidCents, 2_500);
  await net.run(300, () => [keeper]);
  assert.equal(net.stored.length, 2, "nothing more after paying");
  assert.equal(net.refusedClaims, 0);
});

test("does nothing while the price is not below the price paid", async () => {
  for (const price of [12_000, 15_000]) {
    const { net, policy } = dropped();
    net.prices.set("kb-1", price);
    const keeper = net.keeper();
    await net.run(300, () => [keeper]);
    assert.equal(net.stored.length, 0);
    assert.equal(net.proofsAsked, 0, "watchers are left alone");
    assert.equal(policy.active, true);
  }
});

test("does not submit a proven price that is not lower", async () => {
  const { net } = dropped();
  net.provenPrice = 12_000;
  const keeper = net.keeper();
  await net.run(150, () => [keeper]);
  assert.equal(net.stored.length, 0);
});

test("finds policies created while it is running", async () => {
  const net = new FakeNetwork();
  const keeper = net.keeper();
  await net.run(30, () => [keeper]);
  const policies = Array.from({ length: 25 }, (_, i) => {
    net.prices.set(`mug-${i}`, 500);
    return net.protect(`mug-${i}`, 600);
  });
  await net.run(90, () => [keeper]);
  assert.deepEqual(
    policies.map((policy) => policy.paidCents),
    policies.map(() => 100),
  );
});

test("survives a restart before every step", async () => {
  const { net, policy } = dropped();
  await net.run(150, () => [net.keeper()]);
  assert.equal(net.stored.length, 2);
  assert.equal(policy.paidCents, 2_500);
  assert.equal(net.refusedClaims, 0);
});

test("recovers when any step fails or its answer is lost", async () => {
  const failures: ["failBefore" | "failAfter", string][] = [
    ["failBefore", "price kb-1"],
    ["failBefore", "readings kb-1"],
    ["failBefore", "prove"],
    ["failBefore", "submit"],
    ["failAfter", "submit"],
    ["failBefore", "claim"],
    ["failAfter", "claim"],
  ];
  for (const restart of [false, true]) {
    for (const [when, step] of failures) {
      const { net, policy } = dropped();
      net[when].add(step);
      const keeper = net.keeper();
      await net.run(180, () => [restart ? net.keeper() : keeper]);
      const name = `${when} ${step}, restart ${restart}`;
      assert.equal(net[when].size, 0, `${name} never happened`);
      assert.equal(net.stored.length, 2, name);
      assert.equal(policy.paidCents, 2_500, name);
    }
  }
});

test("claims after a restart even if the price went back up", async () => {
  const { net, policy } = dropped();
  net.failBefore.add("claim");
  await net.run(75, () => [net.keeper()]);
  assert.equal(net.stored.length, 2);
  assert.equal(policy.active, true);
  net.prices.set("kb-1", 12_000);
  await net.run(15, () => [net.keeper()]);
  assert.equal(policy.paidCents, 2_500);
});

test("two keepers running together pay once", async () => {
  const { net, policy } = dropped();
  const keepers = [net.keeper(), net.keeper()];
  await net.run(300, () => keepers);
  assert.equal(policy.paidCents, 2_500);
  assert.equal(net.stored.length, 2);
  assert.equal(net.refusedClaims, 1, "both tried; the contract allowed one");
});

test("one pair of readings serves every policy on a listing", async () => {
  const { net, policy } = dropped();
  const second = net.protect("kb-1", 10_000);
  const below = net.protect("kb-1", 9_500);
  const keeper = net.keeper();
  await net.run(150, () => [keeper]);
  assert.equal(net.stored.length, 2);
  assert.deepEqual([policy.paidCents, second.paidCents], [2_500, 500]);
  assert.equal(below.active, true);
});

test("a later policy does not use readings from before it", async () => {
  const { net, policy } = dropped();
  const keeper = net.keeper();
  await net.run(45, () => [keeper]); // first reading at +15
  const later = net.protect("kb-1", 12_000);
  await net.run(30, () => [keeper]); // second reading at +75
  assert.equal(policy.paidCents, 2_500);
  assert.equal(later.active, true);
  await net.run(60, () => [keeper]);
  assert.equal(later.paidCents, 2_500);
  // +60 is the later policy's own first reading, taken as soon as possible.
  assert.deepEqual(
    net.stored.map((reading) => reading.observedAt - START),
    [15, 60, 75, 120],
  );
});

test("uses the pair of readings that pays the shopper most", async () => {
  const { net, policy } = dropped();
  const at = (offset: number, priceCents: number) =>
    net.stored.push({
      id: BigInt(net.stored.length + 1),
      listingId: "kb-1",
      priceCents,
      observedAt: START + offset,
    });
  at(1, 11_000);
  at(70, 10_000);
  at(140, 9_800);
  at(199, 9_000); // only 59 seconds after the one before
  net.time = START + 200;
  await net.keeper().tick();
  assert.equal(policy.paidCents, 2_000);
});

test("a problem with one listing does not stop another", async () => {
  const { net } = dropped(); // kb-1 will have no price at all
  net.prices.delete("kb-1");
  const other = net.protect("mug-1", 600);
  net.prices.set("mug-1", 500);
  const keeper = net.keeper();
  await net.run(150, () => [keeper]);
  assert.equal(other.paidCents, 100);
});

test("takes no reading outside the protection period", async () => {
  const { net, policy } = dropped();
  await net.keeper().tick(); // the same second the policy was created
  assert.equal(net.stored.length, 0);
  net.time = START + WINDOW;
  const keeper = net.keeper();
  await keeper.tick(); // the last valid second
  assert.equal(net.stored.length, 1);
  await net.run(300, () => [keeper]);
  assert.equal(net.stored.length, 1);
  assert.equal(policy.paidCents, 0);
  assert.equal(net.expired, 1, "one reading cannot pay, so it is closed");
});

test("never claims with a reading from after the period", async () => {
  const { net, policy } = dropped();
  for (const observedAt of [policy.expiresAt - 10, policy.expiresAt + 60]) {
    net.stored.push({
      id: BigInt(net.stored.length + 1),
      listingId: "kb-1",
      priceCents: 9_500,
      observedAt,
    });
  }
  net.time = policy.expiresAt + 60;
  const keeper = net.keeper();
  await net.run(60, () => [keeper]);
  assert.equal(net.refusedClaims, 0);
});

test("takes no reading while it cannot see the stored ones", async () => {
  const { net } = dropped();
  await net.run(15, () => [net.keeper()]);
  net.failBefore.add("readings kb-1");
  await net.run(15, () => [net.keeper()]);
  assert.equal(net.failBefore.size, 0);
  assert.equal(net.stored.length, 1);
});

test("remembers a first reading that left the latest 20", async () => {
  const { net, policy } = dropped();
  const keeper = net.keeper();
  await net.run(15, () => [keeper]);
  for (let i = 0; i < 25; i += 1) {
    net.stored.push({
      id: BigInt(net.stored.length + 1),
      listingId: "kb-1",
      priceCents: 12_000 + i,
      observedAt: net.time,
    });
  }
  await net.run(60, () => [keeper]);
  assert.equal(policy.paidCents, 2_500);
});

/** As with Reclaim: proofs carry a time behind ours, and each one costs quota. */
async function runWithSlowClock(lag: number, assumed: number) {
  const network = new FakeNetwork();
  network.lag = lag;
  network.assumedLag = assumed;
  const policy = network.protect("a", 12_000);
  network.prices.set("a", 9_500);
  const keepers = [network.keeper()];
  await network.run(600, () => keepers);
  assert.equal(policy.paidCents, 2_500);
  return network;
}

test("with a proof clock that runs behind, two proofs are enough", async () => {
  const network = await runWithSlowClock(105, 120);
  assert.equal(network.proofsAsked, 2);
  assert.equal(network.stored.length, 2);
  assert.equal(network.refusedClaims, 0);
});

test("a proof clock further behind than assumed wastes one proof, not many", async () => {
  const network = await runWithSlowClock(300, 120);
  assert.equal(network.proofsAsked, 3);
  assert.equal(network.stored.length, 2, "the useless one is not submitted");
});

test("an unused protection is closed after its grace period, once", async () => {
  const network = new FakeNetwork();
  const policy = network.protect("a", 12_000);
  network.prices.set("a", 12_000);
  const keepers = [network.keeper(), network.keeper()];
  await network.run(60, () => keepers);
  network.time = policy.expiresAt + GRACE - 15;
  await network.run(15, () => keepers);
  assert.equal(policy.active, true, "a claim is still possible now");
  network.failBefore.add("expire");
  await network.run(60, () => keepers);
  assert.equal(policy.active, false, "its money stays reserved for ever");
  assert.equal(network.expired, 1);
  assert.equal(policy.paidCents, 0);
});

test("a payout that is still possible comes before closing", async () => {
  const network = new FakeNetwork();
  const policy = network.protect("a", 12_000);
  for (const secondsBefore of [100, 10]) {
    network.stored.push({
      id: BigInt(network.stored.length + 1),
      listingId: "a",
      priceCents: 9_500,
      observedAt: policy.expiresAt - secondsBefore,
    });
  }
  network.prices.set("a", 9_500);
  network.time = policy.expiresAt + GRACE + 60;
  const keepers = [network.keeper()];
  await network.run(30, () => keepers);
  assert.equal(policy.paidCents, 2_500);
  assert.equal(network.expired, 0);
});

test("reports its last round, the network and payouts that failed", async () => {
  const { net } = dropped();
  const keeper = net.keeper();
  assert.deepEqual(keeper.state, {
    roundAt: START,
    seesNetwork: true,
    failedClaims: 0,
  });
  net.failBefore.add("policy");
  await net.run(15, () => [keeper]);
  assert.equal(keeper.state.seesNetwork, false);
  assert.equal(keeper.state.roundAt, START + 15);
  await net.run(60, () => [keeper]);
  net.failBefore.add("claim");
  await net.run(15, () => [keeper]);
  assert.equal(keeper.state.failedClaims, 1);
  await net.run(15, () => [keeper]);
  assert.deepEqual(keeper.state, {
    roundAt: net.time,
    seesNetwork: true,
    failedClaims: 0,
  });
});

test("a payout that another keeper made is no failure", async () => {
  const { net } = dropped();
  const keeper = net.keeper();
  await net.run(60, () => [keeper]);
  net.failAfter.add("claim");
  await net.run(30, () => [keeper]);
  assert.equal(keeper.state.failedClaims, 0);
});
