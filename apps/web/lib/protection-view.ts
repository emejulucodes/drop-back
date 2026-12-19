import { findProduct } from "./catalogue.ts";
import { visit } from "./page.ts";
import type { Order } from "./repository.ts";
import { getChain } from "./server.ts";
import { type Protection, timeline } from "./timeline.ts";

/**
 * One protected order, as its shopper may see it. `undefined` if the visitor
 * has no such order, or if the order is not protected.
 */
export async function loadProtection(orderId: string) {
  const { store, sessionId } = await visit();
  const order = await store.order(orderId, sessionId);
  if (!order) return undefined;
  const { contracts, events, minGapSecs, token } = await getChain();
  await events.refresh();
  const protection = events.protection(order.id);
  if (!protection) return undefined;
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
    minGapSecs,
    order,
    product: findProduct(order.product),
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
 * The protections of these orders, by order ID. `undefined` if the Stellar
 * network does not answer: an order page must open without it.
 */
export async function readProtections(
  orders: Order[],
): Promise<Map<string, Protection> | undefined> {
  try {
    const { events } = await getChain();
    await events.refresh();
    const found = orders.flatMap(({ id }) => {
      const protection = events.protection(id);
      return protection ? [[id, protection] as const] : [];
    });
    return new Map(found);
  } catch (error) {
    console.error("the network did not answer:", error);
    return undefined;
  }
}
