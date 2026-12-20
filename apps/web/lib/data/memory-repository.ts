import type { Passkey } from "../wallet/passkey.ts";
import {
  type Listing,
  type NewPayment,
  type Order,
  type Payment,
  type ReceiptAnswer,
  type ReceiptLimits,
  type SentCommission,
  type ShelfItem,
  SoldOut,
  type Starter,
  type StoreRepository,
} from "./repository.ts";

interface Session {
  listings: Map<string, Listing>;
  orders: Map<string, Order>;
  protectedOrders: Set<string>;
}

/** For tests and the local demo. Everything is lost on restart. */
export class MemoryRepository implements StoreRepository {
  readonly #sessions = new Map<string, Session>();
  readonly #listings = new Map<string, Listing>();
  readonly #passkeys = new Map<
    string,
    { passkey: Passkey; sessionId: string }
  >();
  readonly #payments = new Map<string, Payment>();
  readonly #starters = new Map<string, Starter>();
  readonly #main = new Map<string, ShelfItem>();
  readonly #promised = new Map<number, number>();

  async createSession(sessionId: string, listings: Listing[]) {
    const own = new Map(listings.map((item) => [item.id, { ...item }]));
    for (const listing of own.values()) this.#listings.set(listing.id, listing);
    this.#sessions.set(sessionId, {
      listings: own,
      orders: new Map(),
      protectedOrders: new Set(),
    });
  }

  async addListing(sessionId: string, listing: Listing) {
    const own = this.#sessions.get(sessionId)?.listings;
    const isSold = [...(own?.values() ?? [])].some(
      ({ product, retired }) => product === listing.product && !retired,
    );
    if (!own || isSold) return;
    const copy = { ...listing };
    own.set(copy.id, copy);
    this.#listings.set(copy.id, copy);
  }

  async listings(sessionId: string) {
    const listings = this.#sessions.get(sessionId)?.listings.values() ?? [];
    return [...listings].map((listing) => ({ ...listing }));
  }

  async price(listingId: string) {
    return this.#listings.get(listingId)?.priceCents;
  }

  async productOf(listingId: string) {
    return this.#listings.get(listingId)?.product;
  }

  async dropPrice(
    sessionId: string,
    listingId: string,
    priceCents: number,
    at: number,
  ) {
    const listing = this.#sessions.get(sessionId)?.listings.get(listingId);
    if (!listing || priceCents >= listing.priceCents) return false;
    listing.priceCents = priceCents;
    listing.droppedAt = at;
    return true;
  }

  async editListing(
    sessionId: string,
    { hidden, name, priceCents, product, stock }: ShelfItem,
    at: number,
  ) {
    const copies = [
      ...(this.#sessions.get(sessionId)?.listings.values() ?? []),
    ].filter((listing) => listing.product === product);
    for (const listing of copies) {
      if (priceCents < listing.priceCents) listing.droppedAt = at;
      listing.priceCents = priceCents;
      if (listing.retired) continue;
      listing.stock = stock;
      delete listing.name;
      delete listing.hidden;
      Object.assign(listing, name && { name }, hidden && { hidden });
    }
    return copies.length > 0;
  }

  async mainShelf() {
    return [...this.#main.values()];
  }

  async editMainShelf(item: ShelfItem) {
    this.#main.set(item.product, { ...item });
  }

  async createPayment({ items, ...payment }: NewPayment) {
    const listings = this.#sessions.get(payment.sessionId)?.listings;
    const priced = items.flatMap(({ listingId, orderId }) => {
      const listing = listings?.get(listingId);
      if (!listing) return [];
      const { name, priceCents, product } = listing;
      return [
        { orderId, listingId, product, priceCents, ...(name && { name }) },
      ];
    });
    if (items.length === 0 || priced.length < items.length) return undefined;
    const totalCents = priced.reduce((sum, item) => sum + item.priceCents, 0);
    const created = { ...payment, items: priced, totalCents };
    this.#payments.set(payment.id, created);
    return { ...created };
  }

  async payment(sessionId: string, paymentId: string) {
    const payment = this.#payments.get(paymentId);
    return payment?.sessionId === sessionId ? { ...payment } : undefined;
  }

  async sentPayments(sessionId?: string) {
    return [...this.#payments.values()].filter(
      (payment) =>
        (sessionId === undefined || payment.sessionId === sessionId) &&
        payment.sent &&
        payment.paidAt === undefined,
    );
  }

  async startPayment(id: string, tx: string, validUntil: number) {
    const payment = this.#payments.get(id);
    if (!payment || payment.sent) return false;
    const items = this.#itemsOf(payment);
    if (items.some(({ stock }) => stock < 1)) throw new SoldOut();
    for (const listing of items) listing.stock -= 1;
    payment.sent = { tx, validUntil };
    return true;
  }

  async clearPayment(id: string, tx: string) {
    const payment = this.#payments.get(id);
    if (payment?.sent?.tx !== tx || payment.paidAt !== undefined) return;
    delete payment.sent;
    for (const listing of this.#itemsOf(payment)) listing.stock += 1;
  }

  #itemsOf({ items }: Payment): Listing[] {
    return items.flatMap(
      ({ listingId }) => this.#listings.get(listingId) ?? [],
    );
  }

  async finishPayment(id: string, tx: string, at: number) {
    const payment = this.#payments.get(id);
    if (payment?.sent?.tx !== tx || payment.paidAt !== undefined) return;
    payment.paidAt = at;
    const { createdAt, items, sessionId } = payment;
    const orders = this.#sessions.get(sessionId)?.orders;
    for (const { listingId, name, orderId, priceCents, product } of items) {
      orders?.set(orderId, {
        id: orderId,
        sessionId,
        listingId,
        product,
        pricePaidCents: priceCents,
        createdAt,
        tx,
        ...(name && { name }),
      });
    }
  }

  async dueCommissions() {
    return [...this.#payments.values()].filter(
      ({ commission, paidAt }) => paidAt !== undefined && !commission?.paid,
    );
  }

  async startCommission(id: string, commission: SentCommission) {
    const payment = this.#payments.get(id);
    if (payment?.paidAt === undefined || payment.commission) return false;
    payment.commission = { ...commission, paid: false };
    return true;
  }

  async clearCommission(id: string, tx: string) {
    const payment = this.#payments.get(id);
    if (payment?.commission?.tx !== tx || payment.commission.paid) return;
    delete payment.commission;
  }

  async finishCommission(id: string, tx: string) {
    const payment = this.#payments.get(id);
    if (payment?.commission?.tx !== tx) return;
    payment.commission.paid = true;
    const orders = this.#sessions.get(payment.sessionId)?.orders;
    for (const { orderId } of payment.items) {
      const order = orders?.get(orderId);
      if (order) order.commissionTx = tx;
    }
  }

  async commissionTotals(sessionId?: string) {
    const paid = [...this.#payments.values()].flatMap((payment) =>
      payment.commission?.paid &&
      (sessionId === undefined || payment.sessionId === sessionId)
        ? [payment.commission.stroops]
        : [],
    );
    return { count: paid.length, stroops: paid.reduce((a, b) => a + b, 0n) };
  }

  async starter(wallet: string) {
    return [...this.#starters.values()]
      .filter((starter) => starter.wallet === wallet)
      .sort((a, b) => b.day - a.day)[0];
  }

  async addStarter(starter: Starter, perDay: number) {
    const today = [...this.#starters.values()].filter(
      ({ day }) => day === starter.day,
    );
    const hasOne = today.some(({ wallet }) => wallet === starter.wallet);
    if (hasOne || today.length >= perDay) return false;
    this.#starters.set(starter.tx, starter);
    return true;
  }

  async confirmStarter(tx: string) {
    const starter = this.#starters.get(tx);
    if (starter) this.#starters.set(tx, { ...starter, confirmed: true });
  }

  async removeStarter(tx: string) {
    this.#starters.delete(tx);
  }

  async order(sessionId: string, orderId: string) {
    const order = this.#sessions.get(sessionId)?.orders.get(orderId);
    return order && { ...order };
  }

  async orders(sessionId: string) {
    const orders = this.#sessions.get(sessionId)?.orders.values() ?? [];
    return [...orders].reverse();
  }

  async newestOrders(count: number) {
    // Reversed first: of two from the same second, the later one leads.
    return this.#paidOrders()
      .reverse()
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, count);
  }

  async sales(sessionId?: string) {
    const orders = this.#paidOrders().filter(
      (order) => sessionId === undefined || order.sessionId === sessionId,
    );
    const cents = orders.reduce((sum, item) => sum + item.pricePaidCents, 0);
    return { orders: orders.length, cents };
  }

  #paidOrders(): Order[] {
    return [...this.#sessions.values()].flatMap(({ orders }) =>
      [...orders.values()].filter(({ tx }) => tx !== undefined),
    );
  }

  async allowReceipt(
    sessionId: string,
    orderId: string,
    payoutCents: number,
    limits: ReceiptLimits,
  ): Promise<ReceiptAnswer> {
    const session = this.#sessions.get(sessionId);
    if (!session?.orders.has(orderId)) return "order_not_found";
    const { protectedOrders } = session;
    if (protectedOrders.has(orderId)) return "allowed";
    if (protectedOrders.size >= limits.perSession) return "protection_limit";
    const promised = (this.#promised.get(limits.day) ?? 0) + payoutCents;
    if (promised > limits.perDayCents) return "daily_limit";
    this.#promised.set(limits.day, promised);
    protectedOrders.add(orderId);
    return "allowed";
  }

  async linkPasskey(passkey: Passkey, sessionId: string) {
    const key = `${passkey.credentialId} ${passkey.publicKey}`;
    const known = this.#passkeys.get(key);
    const isFree = (await this.wallets(sessionId)).length === 0;
    this.#passkeys.set(key, { sessionId, ...known, passkey });
    if (!known) return sessionId;
    if (isFree) this.#move(sessionId, known.sessionId);
    return known.sessionId;
  }

  #move(fromId: string, toId: string) {
    const from = this.#sessions.get(fromId);
    const to = this.#sessions.get(toId);
    if (!from || !to) return;
    const sold = [...to.listings.values()].filter(({ retired }) => !retired);
    for (const listing of from.listings.values()) {
      if (sold.some(({ product }) => product === listing.product)) {
        listing.retired = true;
      }
      to.listings.set(listing.id, listing);
    }
    for (const order of from.orders.values()) {
      to.orders.set(order.id, { ...order, sessionId: toId });
    }
    for (const id of from.protectedOrders) to.protectedOrders.add(id);
    for (const payment of this.#payments.values()) {
      if (payment.sessionId === fromId) payment.sessionId = toId;
    }
    from.listings.clear();
    from.orders.clear();
    from.protectedOrders.clear();
  }

  async passkeys(credentialId: string) {
    return [...this.#passkeys.values()].flatMap(({ passkey }) =>
      passkey.credentialId === credentialId ? [passkey] : [],
    );
  }

  async wallets(sessionId: string) {
    return [...this.#passkeys.values()].flatMap((item) =>
      item.sessionId === sessionId ? [item.passkey.wallet.contractId] : [],
    );
  }
}
