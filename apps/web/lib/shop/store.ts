import { randomBytes } from "node:crypto";
import { type SigningDomain, signReceipt } from "@dropback/shared/signing";
import type { Keypair } from "@stellar/stellar-sdk";
import type {
  Listing,
  Order,
  Payment,
  ReceiptAnswer,
  ShelfItem,
  StoreRepository,
} from "../data/repository.ts";
import type { Passkey } from "../wallet/passkey.ts";
import { type Product, SAMPLE_LISTING, STARTING_STOCK } from "./catalogue.ts";
import { capCents } from "./rules.ts";

const PROTECTIONS_PER_SESSION = 3;
const RECEIPT_LIFETIME_SECS = 600;
const DAY_SECS = 86_400;

export interface Offer {
  product: Product;
  priceCents: number;
  stock: number;
  hidden: boolean;
}

/** The receipt of AGENTS.md section 5.4, ready to send as JSON. */
export interface SignedReceipt {
  receipt: {
    order_id: string;
    owner: string;
    listing_id: string;
    price_paid_cents: number;
    issued_at: number;
    expires_at: number;
  };
  store_signature: string;
}

export type ReceiptRefusal =
  | Exclude<ReceiptAnswer, "allowed">
  | "price_already_lower"
  | "not_covered"
  | "pool_full";

interface StoreOptions {
  repository: StoreRepository;
  products: readonly Product[];
  /** The key whose receipts the `policy` contract accepts. */
  signer: Keypair;
  domain: SigningDomain;
  /** The most that one day's receipts may pay out, over all visitors. */
  dailyLimitCents: number;
  /** Whether the pool can still promise a payout of this many cents. */
  poolHasRoom?: (cents: number) => Promise<boolean>;
  /** Dearer purchases cannot be protected. No limit unless it is set. */
  coverUpToCents?: number;
  /** Unix time in seconds. Tests replace it. */
  now?: () => number;
}

export class Store {
  readonly #options: Required<StoreOptions>;

  constructor(options: StoreOptions) {
    this.#options = {
      coverUpToCents: Number.POSITIVE_INFINITY,
      poolHasRoom: async () => true,
      now: () => Math.floor(Date.now() / 1_000),
      ...options,
    };
  }

  async offers(sessionId?: string): Promise<Offer[]> {
    return (await this.shelf(sessionId)).filter(({ hidden }) => !hidden);
  }

  /** Everything that the owner of this shop manages. No session: the main one. */
  async shelf(sessionId?: string): Promise<Offer[]> {
    const [listings, main] = await Promise.all([
      this.#listings(sessionId),
      this.#mainItems(),
    ]);
    return this.#options.products.map((product) => {
      const item = findListing(listings, product) ?? main(product);
      return {
        product: { ...product, name: item.name ?? product.name },
        priceCents: item.priceCents,
        stock: item.stock,
        hidden: item.hidden ?? false,
      };
    });
  }

  /**
   * Changes a product in the visitor's private shop, and returns the session.
   * Watchers read the new price from then on. A first change opens the shop.
   */
  async edit(item: ShelfItem, sessionId?: string): Promise<string | undefined> {
    const { now, products, repository } = this.#options;
    const product = products.find(({ id }) => id === item.product);
    if (!product) return undefined;
    const { listings, session } = await this.#open(sessionId);
    if (!findListing(listings, product)) {
      const main = await this.#mainItems();
      await repository.addListing(session, newListing(main(product)));
    }
    await repository.editListing(session, item, now());
    return session;
  }

  /**
   * Changes what new visitors start with. Shops that are open already keep
   * their own prices. The caller checks that this is the owner.
   */
  async editMain(item: ShelfItem): Promise<boolean> {
    const { products, repository } = this.#options;
    if (!products.some(({ id }) => id === item.product)) return false;
    await repository.editMainShelf(item);
    return true;
  }

  async #mainItems(): Promise<(product: Product) => ShelfItem> {
    const items = await this.#options.repository.mainShelf();
    return ({ id, priceCents }) =>
      items.find(({ product }) => product === id) ?? {
        product: id,
        priceCents,
        stock: STARTING_STOCK,
      };
  }

  /** The visitor's private shop. Opens one if there is none. */
  async #open(sessionId?: string) {
    const { products, repository } = this.#options;
    const listings = await this.#listings(sessionId);
    if (sessionId && listings.length > 0) {
      return { listings, session: sessionId };
    }
    const session = randomId();
    const main = await this.#mainItems();
    const copies = products.map((product) => newListing(main(product)));
    await repository.createSession(session, copies);
    return { listings: copies, session };
  }

  async offer(productId: string, sessionId?: string) {
    const offers = await this.offers(sessionId);
    return offers.find(({ product }) => product.id === productId);
  }

  /**
   * What all visitors bought most in the last `days`, most first, with how
   * often. Only products that are for sale, and only real orders.
   */
  async popular(sessionId?: string, days = 7) {
    const since = this.#options.now() - days * DAY_SECS;
    const recent = await this.#options.repository.newestOrders(500);
    const bought = new Map<string, number>();
    for (const order of recent) {
      if (order.createdAt < since) break;
      bought.set(order.product, (bought.get(order.product) ?? 0) + 1);
    }
    return (await this.offers(sessionId))
      .filter(({ product, stock }) => stock > 0 && bought.has(product.id))
      .map((offer) => ({ ...offer, bought: bought.get(offer.product.id) ?? 0 }))
      .sort((a, b) => b.bought - a.bought);
  }

  /** The dearest purchase that can be protected, in cents. */
  get coverUpToCents(): number {
    return this.#options.coverUpToCents;
  }

  covers(priceCents: number): boolean {
    return priceCents <= this.#options.coverUpToCents;
  }

  async price(listingId: string): Promise<number | undefined> {
    if (listingId === SAMPLE_LISTING.id) return SAMPLE_LISTING.priceCents;
    return this.#options.repository.price(listingId);
  }

  /**
   * What the public page of a listing shows. It has the catalogue's name, because
   * a visitor's own words must not appear on a page that anyone can open.
   */
  async listing(
    listingId: string,
  ): Promise<Pick<Offer, "priceCents" | "product"> | undefined> {
    const { products, repository } = this.#options;
    const id =
      listingId === SAMPLE_LISTING.id
        ? SAMPLE_LISTING.product
        : await repository.productOf(listingId);
    const product = products.find((item) => item.id === id);
    const priceCents = await this.price(listingId);
    return product && priceCents ? { priceCents, product } : undefined;
  }

  /**
   * Opens a checkout: it fixes the prices and takes no money. A first checkout
   * starts the visitor's session with private copies of all products. Every
   * product becomes an order of its own once the payment has succeeded, because
   * each is protected and paid out on its own.
   */
  async checkout(
    productIds: string[],
    sessionId?: string,
  ): Promise<Payment | "sold_out" | undefined> {
    const { products, repository } = this.#options;
    const wanted = products.filter(({ id }) => productIds.includes(id));
    if (wanted.length === 0) return undefined;
    const offers = await this.offers(sessionId);
    const isForSale = ({ id }: Product) =>
      offers.some(({ product, stock }) => product.id === id && stock > 0);
    if (!wanted.every(isForSale)) return "sold_out";
    const main = await this.#mainItems();
    const shop = await this.#open(sessionId);
    const { session } = shop;
    let { listings } = shop;
    for (const product of wanted) {
      // The shop began to sell this after the visitor's first checkout.
      if (findListing(listings, product)) continue;
      await repository.addListing(session, newListing(main(product)));
      listings = await this.#listings(session);
    }
    return repository.createPayment({
      id: randomId(),
      sessionId: session,
      createdAt: this.#options.now(),
      items: wanted.map((product) => ({
        orderId: randomId(),
        listingId: findListing(listings, product)?.id ?? "",
      })),
    });
  }

  async payment(paymentId: string, sessionId?: string) {
    if (!sessionId) return undefined;
    return this.#options.repository.payment(sessionId, paymentId);
  }

  async dropPrice(productId: string, sessionId?: string): Promise<boolean> {
    const { products, repository } = this.#options;
    const product = products.find(({ id }) => id === productId);
    const listings = (await this.#listings(sessionId)).filter(
      (listing) => listing.product === productId,
    );
    if (!sessionId || !product || listings.length === 0) return false;
    const now = this.#options.now();
    // Older copies too, so that every order of this product follows its price.
    for (const { id } of listings) {
      await repository.dropPrice(sessionId, id, product.lowPriceCents, now);
    }
    return true;
  }

  /** When each of these orders' prices fell after the purchase, by order ID. */
  async drops(orders: Order[], sessionId?: string) {
    const listings = await this.#listings(sessionId);
    const drops = new Map<string, number>();
    for (const { createdAt, id, listingId, pricePaidCents } of orders) {
      const listing = listings.find((item) => item.id === listingId);
      if (!listing?.droppedAt || listing.droppedAt < createdAt) continue;
      if (listing.priceCents < pricePaidCents) drops.set(id, listing.droppedAt);
    }
    return drops;
  }

  async order(orderId: string, sessionId?: string) {
    if (!sessionId) return undefined;
    return this.#options.repository.order(sessionId, orderId);
  }

  async orders(sessionId?: string): Promise<Order[]> {
    return sessionId ? this.#options.repository.orders(sessionId) : [];
  }

  /** Returns the session that this passkey opens from now on. */
  async linkPasskey(passkey: Passkey, sessionId: string): Promise<string> {
    return this.#options.repository.linkPasskey(passkey, sessionId);
  }

  async passkeys(credentialId: string): Promise<Passkey[]> {
    return this.#options.repository.passkeys(credentialId);
  }

  /**
   * The visitor's wallets, by address. Without one, the visitor cannot come back
   * to these orders from another browser.
   */
  async wallets(sessionId?: string): Promise<string[]> {
    return sessionId ? this.#options.repository.wallets(sessionId) : [];
  }

  /** Signs what the shopper paid, so the contract need not trust the shopper. */
  async receipt(
    orderId: string,
    owner: string,
    sessionId?: string,
  ): Promise<SignedReceipt | ReceiptRefusal> {
    const { domain, repository, signer } = this.#options;
    const order = await this.order(orderId, sessionId);
    if (!order) return "order_not_found";
    if (!this.covers(order.pricePaidCents)) return "not_covered";
    const price = await repository.price(order.listingId);
    if (price === undefined || price < order.pricePaidCents) {
      return "price_already_lower";
    }
    // Asked first: a receipt that the contract refuses would still count.
    if (!(await this.#options.poolHasRoom(capCents(order.pricePaidCents)))) {
      return "pool_full";
    }
    const issuedAt = this.#options.now();
    const answer = await repository.allowReceipt(
      order.sessionId,
      order.id,
      capCents(order.pricePaidCents),
      {
        perSession: PROTECTIONS_PER_SESSION,
        day: Math.floor(issuedAt / DAY_SECS),
        perDayCents: this.#options.dailyLimitCents,
      },
    );
    if (answer !== "allowed") return answer;

    const expiresAt = issuedAt + RECEIPT_LIFETIME_SECS;
    const signature = signReceipt(signer, domain, {
      orderId: Uint8Array.from(Buffer.from(order.id, "hex")),
      owner,
      listingId: order.listingId,
      pricePaidCents: BigInt(order.pricePaidCents),
      issuedAt: BigInt(issuedAt),
      expiresAt: BigInt(expiresAt),
    });
    return {
      receipt: {
        order_id: order.id,
        owner,
        listing_id: order.listingId,
        price_paid_cents: order.pricePaidCents,
        issued_at: issuedAt,
        expires_at: expiresAt,
      },
      store_signature: Buffer.from(signature).toString("hex"),
    };
  }

  async #listings(sessionId?: string): Promise<Listing[]> {
    return sessionId ? this.#options.repository.listings(sessionId) : [];
  }
}

const randomId = () => randomBytes(32).toString("hex");

const newListing = (item: ShelfItem): Listing => ({
  ...item,
  id: `${item.product}-${randomBytes(8).toString("hex")}`,
});

const findListing = (listings: Listing[], product: Product) =>
  listings.find(
    (listing) => listing.product === product.id && !listing.retired,
  );
