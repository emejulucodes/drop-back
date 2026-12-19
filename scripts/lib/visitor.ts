import assert from "node:assert/strict";

/** The store's answer; see apps/web/lib/store.ts. */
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

/** Uses the demo store over HTTP as a browser does, keeping its cookie. */
export class StoreVisitor {
  readonly #storeUrl: string;
  #cookie = "";

  constructor(storeUrl: string) {
    this.#storeUrl = storeUrl;
  }

  /** SIMULATED checkout. Returns the path of the order's page. */
  async buy(product: string): Promise<string> {
    const body = new URLSearchParams({ product });
    const response = await this.#post("/api/orders", body, 303);
    return response.headers.get("location") ?? "";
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
