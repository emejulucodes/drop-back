import type { Order } from "./data/repository.ts";
import { type Protection, timeline } from "./network/timeline.ts";
import { visit } from "./page.ts";
import { getChain } from "./server.ts";
import { soldAs } from "./shop/catalogue.ts";
import { capCents, toStroops } from "./shop/rules.ts";

/**
 * The contracts, with their newest events. If the network does not answer, the
 * events that we know already have to do, and `isFresh` is false.
 */
export async function readEvents() {
  const chain = await getChain();
  const isFresh = await chain.events.refresh().then(
    () => true,
    (error) => {
      console.error("the network did not answer:", error);
      return false;
    },
  );
  return { ...chain, events: chain.events, isFresh };
}

/**
 * One protected order, as its shopper may see it. `undefined` if the visitor
 * has no such order, or if the order is not protected.
 */
export async function loadProtection(orderId: string) {
  const { store, sessionId } = await visit();
  const order = await store.order(orderId, sessionId);
  if (!order) return undefined;
  const { contracts, events, isFresh, minGapSecs, token } = await readEvents();
  const protection = events.protection(order.id);
  if (!protection) {
    if (!isFresh) throw new Error("this order may be protected; nobody knows");
    return undefined;
  }
  const droppedAt = (await store.drops([order], sessionId)).get(order.id);
  const steps = timeline(
    protection,
    events.readings(protection.listingId),
    minGapSecs,
    droppedAt,
  );
  const step = (name: (typeof steps)[number]["name"]) => {
    const found = steps.find((item) => item.name === name);
    return found?.state === "done" ? found : undefined;
  };
  const [first, second] = [step("first"), step("second")];
  return {
    contracts,
    current: steps.find(({ state }) => state === "current")?.name,
    droppedAt,
    first,
    isFresh,
    minGapSecs,
    order,
    product: soldAs(order),
    protection,
    /** The contract pays from the higher of the two. */
    provenCents:
      first?.priceCents !== undefined && second?.priceCents !== undefined
        ? Math.max(first.priceCents, second.priceCents)
        : undefined,
    second,
    steps,
    shopPriceCents:
      (await store.price(order.listingId)) ?? order.pricePaidCents,
    token,
  };
}

export type ProtectionView = NonNullable<
  Awaited<ReturnType<typeof loadProtection>>
>;

/**
 * The protections of these orders, by order ID. An order page must open without
 * the Stellar network, so this never fails.
 */
export async function readProtections(orders: Order[]) {
  const found = new Map<string, Protection>();
  try {
    const { events, isFresh } = await readEvents();
    for (const { id } of orders) {
      const protection = events.protection(id);
      if (protection) found.set(id, protection);
    }
    return { found, isFresh };
  } catch (error) {
    console.error("the contracts could not be read:", error);
    return { found, isFresh: false };
  }
}

/** Whether a purchase at this price still fits. The contract has the last word. */
export async function poolHasRoom(pricePaidCents: number): Promise<boolean> {
  try {
    return await (await getChain()).hasRoom(
      toStroops(capCents(pricePaidCents)),
    );
  } catch (error) {
    console.error("the pool could not be read:", error);
    return true;
  }
}
