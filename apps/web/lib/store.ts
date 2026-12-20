import { randomBytes } from "node:crypto";
import { type SigningDomain, signReceipt } from "@dropback/shared/signing";
import type { Keypair } from "@stellar/stellar-sdk";
import { type Product, SAMPLE_LISTING } from "./catalogue.ts";
import type { Passkey } from "./passkey.ts";
import type {
  Listing,
  Order,
  ReceiptAnswer,
  StoreRepository,
} from "./repository.ts";
import { capCents } from "./rules.ts";

const PROTECTIONS_PER_SESSION = 3;
const RECEIPT_LIFETIME_SECS = 600;
const DAY_SECS = 86_400;

/** A product as one visitor sees it. */
export interface Offer {
  product: Product;
  priceCents: number;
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
  Exclude<ReceiptAnswer, "allowed"> | "price_already_lower" | "not_covered";

export interface StoreOptions {
  repository: StoreRepository;
  products: readonly Product[];
  /** The key whose receipts the `policy` contract accepts. */
  signer: Keypair;
  domain: SigningDomain;
  /** The most that one day's receipts may pay out, over all visitors. */
  dailyLimitCents: number;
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
      now: () => Math.floor(Date.now() / 1_000),
      ...options,
    };
  }

  async offers(sessionId?: string): Promise<Offer[]> {
    const listings = await this.#listings(sessionId);
    return this.#options.products.map((product) => ({
      product,
      priceCents:
        findListing(listings, product)?.priceCents ?? product.priceCents,
    }));
  }

  async offer(productId: string, sessionId?: string) {
    const offers = await this.offers(sessionId);
    return offers.find(({ product }) => product.id === productId);
  }

  /** Whether a purchase at this price can be protected here. */
  covers(priceCents: number): boolean {
    return priceCents <= this.#options.coverUpToCents;
  }

  /** The public price, which watchers read. */
  async price(listingId: string): Promise<number | undefined> {
    if (listingId === SAMPLE_LISTING.id) return SAMPLE_LISTING.priceCents;
    return this.#options.repository.price(listingId);
  }

  /**
   * SIMULATED checkout: no payment is taken. A first purchase starts the
   * visitor's session with private copies of all products.
   */
  async buy(productId: string, sessionId?: string): Promise<Order | undefined> {
    const { products, repository } = this.#options;
    const product = products.find(({ id }) => id === productId);
    if (!product) return undefined;
    let session = sessionId;
    let listings = await this.#listings(session);
    if (!session || listings.length === 0) {
      session = randomId();
      listings = products.map(newListing);
      await repository.createSession(session, listings);
    } else if (!findListing(listings, product)) {
      // The shop began to sell this after the visitor's first purchase.
      await repository.addListing(session, newListing(product));
      listings = await this.#listings(session);
    }
    const listing = findListing(listings, product);
    if (!listing) return undefined;
    return repository.createOrder({
      id: randomId(),
      sessionId: session,
      listingId: listing.id,
      createdAt: this.#options.now(),
    });
  }

  /** Returns false if the visitor has no such listing. */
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

  /** Whether the visitor can come back with a passkey. */
  async isSaved(sessionId?: string): Promise<boolean> {
    return sessionId ? this.#options.repository.hasPasskey(sessionId) : false;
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

const newListing = ({ id, priceCents }: Product): Listing => ({
  id: `${id}-${randomBytes(8).toString("hex")}`,
  product: id,
  priceCents,
});

const findListing = (listings: Listing[], product: Product) =>
  listings.find(
    (listing) => listing.product === product.id && !listing.retired,
  );
