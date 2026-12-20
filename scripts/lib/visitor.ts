import assert from "node:assert/strict";
import { transferApproval } from "@dropback/shared/transfer";
import { authorizeEntry, type Keypair } from "@stellar/stellar-sdk";
import { PASSPHRASE, server } from "./network.ts";

/** About 10 minutes. */
const SIGNATURE_LEDGERS = 120;

/** The store's answer; see apps/web/lib/shop/store.ts. */
interface SignedReceipt {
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

/** The answer of apps/web/app/api/checkout/route.ts. */
export interface Checkout {
  id: string;
  total_cents: number;
  listing_ids: string[];
  pay: { token: string; to: string; stroops: string };
}

/** The transactions that a page links to, in its order. */
export const transactionsIn = (html: string): string[] => [
  ...new Set(
    [...html.matchAll(/\/tx\/([0-9a-f]{64})/g)].map((m) => m[1] ?? ""),
  ),
];

/** Uses the demo store over HTTP as a browser does, keeping its cookie. */
export class StoreVisitor {
  readonly #storeUrl: string;
  #cookie = "";

  constructor(storeUrl: string) {
    this.#storeUrl = storeUrl;
  }

  /** Opens a checkout, which fixes the price. No money moves. */
  async checkout(product: string): Promise<Checkout> {
    const body = JSON.stringify({ products: [product] });
    return (await this.#post("/api/checkout", body, 200)).json();
  }

  /**
   * Pays an open checkout from an ordinary account, with a real transfer.
   * Returns the path of the order's page.
   */
  async pay({ id, pay }: Checkout, payer: Keypair): Promise<string> {
    const { sequence } = await server.getLatestLedger();
    const approval = await authorizeEntry(
      transferApproval(
        { ...pay, stroops: BigInt(pay.stroops) },
        payer.publicKey(),
      ),
      payer,
      sequence + SIGNATURE_LEDGERS,
      PASSPHRASE,
    );
    const body = JSON.stringify({ approval: approval.toXdr("base64") });
    const response = await this.#post(`/api/checkout/${id}`, body, 200);
    const { page } = (await response.json()) as { page: string };
    return page;
  }

  /** Asks for a receipt and returns the arguments of `create_policy`. */
  async receipt(orderPath: string, owner: string) {
    const response = await this.#post(
      `/api${orderPath}/receipt`,
      JSON.stringify({ owner }),
      200,
    );
    const signed = (await response.json()) as SignedReceipt;
    const { receipt } = signed;
    return {
      receipt: {
        order_id: Buffer.from(receipt.order_id, "hex"),
        owner: receipt.owner,
        listing_id: receipt.listing_id,
        price_paid_cents: BigInt(receipt.price_paid_cents),
        issued_at: BigInt(receipt.issued_at),
        expires_at: BigInt(receipt.expires_at),
      },
      store_signature: Buffer.from(signed.store_signature, "hex"),
    };
  }

  /** Presses the store admin's "Drop price" button. */
  async dropPrice(product: string): Promise<void> {
    await this.#post(`/api/products/${product}/drop`, "", 303);
  }

  /** The HTML of a page, as this visitor sees it. */
  async page(path: string): Promise<string> {
    const response = await fetch(this.#storeUrl + path, {
      headers: { cookie: this.#cookie },
    });
    assert.equal(response.status, 200, `${path}: ${response.status}`);
    return response.text();
  }

  async #post(path: string, body: URLSearchParams | string, expected: number) {
    const response = await fetch(this.#storeUrl + path, {
      method: "POST",
      headers: { cookie: this.#cookie },
      body,
      redirect: "manual",
    });
    this.#cookie ||= response.headers.get("set-cookie")?.split(";")[0] ?? "";
    assert.equal(response.status, expected, `${path}: ${response.status}`);
    return response;
  }
}
