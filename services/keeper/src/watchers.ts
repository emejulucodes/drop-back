import { readingDigest, type SigningDomain } from "@dropback/shared/signing";
import { Keypair, StrKey } from "@stellar/stellar-sdk";
import type { Proof, ProofSource } from "./keeper.ts";

const MIN_SIGNATURES = 2;
const HEALTH_MS = 3_000;
/** Longer than a watcher's AI agent may take. */
const OBSERVE_MS = 250_000;

/** A watcher's answer. Keys and signatures are in hexadecimal. */
export interface SignedPrice {
  listing_id: string;
  price_cents: number;
  observed_at: number;
  public_key: string;
  signature: string;
}

export interface WatcherSourceOptions {
  urls: string[];
  domain: SigningDomain;
  /** The keys the `attest` contract accepts, in hexadecimal. */
  allowedKeys: string[];
  submit(signed: SignedPrice[]): Promise<string>;
  timeoutMs?: number;
  now?: () => number;
}

/** Proves a price with the signatures of two watchers that agree. */
export class WatcherSource implements ProofSource {
  readonly #options: Required<WatcherSourceOptions>;

  constructor(options: WatcherSourceOptions) {
    this.#options = {
      timeoutMs: OBSERVE_MS,
      now: () => Math.floor(Date.now() / 1_000),
      ...options,
    };
  }

  /** Watchers sign the time that this keeper gives them. */
  clock(): number {
    return this.#options.now();
  }

  async prove(listingId: string): Promise<Proof> {
    const observedAt = this.clock();
    const answers = await Promise.allSettled(
      this.#options.urls.map((url) =>
        this.#observe(url, listingId, observedAt),
      ),
    );
    // Price, then key, so one key cannot count twice.
    const byPrice = new Map<number, Map<string, SignedPrice>>();
    for (const answer of answers) {
      if (answer.status === "rejected") continue;
      const signed = answer.value;
      const agreeing = byPrice.get(signed.price_cents) ?? new Map();
      byPrice.set(signed.price_cents, agreeing.set(signed.public_key, signed));
    }
    for (const [priceCents, agreeing] of byPrice) {
      if (agreeing.size < MIN_SIGNATURES) continue;
      const signed = [...agreeing.values()].slice(0, MIN_SIGNATURES);
      return {
        priceCents,
        observedAt,
        submit: () => this.#options.submit(signed),
      };
    }
    const problems = answers.map((answer) =>
      answer.status === "rejected"
        ? (answer.reason as Error).message
        : `${answer.value.price_cents} cents`,
    );
    throw new Error(
      `fewer than ${MIN_SIGNATURES} watchers agree: ${problems.join("; ")}`,
    );
  }

  async answering() {
    const { allowedKeys, domain, urls } = this.#options;
    const keys = await Promise.allSettled(
      urls.map(async (url) => {
        const response = await fetch(`${url}/health`, {
          redirect: "error",
          signal: AbortSignal.timeout(HEALTH_MS),
        });
        const { agent, attest_contract, public_key } = Object(
          await response.json(),
        );
        const key = StrKey.decodeEd25519PublicKey(public_key);
        const isOurs =
          response.ok &&
          attest_contract === domain.contractId &&
          allowedKeys.includes(Buffer.from(key).toString("hex"));
        if (!isOurs) throw new Error(`${url} is not one of our watchers`);
        // It signs nothing while its agent cannot read the shop.
        if (agent?.works === false) throw new Error(`${url} has no agent`);
        return public_key as string;
      }),
    );
    const different = new Set(
      keys.flatMap((key) => (key.status === "fulfilled" ? [key.value] : [])),
    );
    return { answering: different.size, needed: MIN_SIGNATURES };
  }

  /** Checks the answer here, so one bad watcher cannot spoil a submission. */
  async #observe(
    url: string,
    listingId: string,
    observedAt: number,
  ): Promise<SignedPrice> {
    const response = await fetch(`${url}/observe`, {
      method: "POST",
      body: JSON.stringify({ listing_id: listingId, observed_at: observedAt }),
      redirect: "error",
      signal: AbortSignal.timeout(this.#options.timeoutMs),
    });
    if (!response.ok) {
      throw new Error(`${url} answered ${response.status}`);
    }
    const signed = (await response.json()) as SignedPrice;
    if (
      signed.listing_id !== listingId ||
      signed.observed_at !== observedAt ||
      !Number.isSafeInteger(signed.price_cents) ||
      signed.price_cents <= 0 ||
      !this.#options.allowedKeys.includes(signed.public_key) ||
      !this.#isSigned(signed)
    ) {
      throw new Error(`${url} gave an invalid answer`);
    }
    return signed;
  }

  #isSigned(signed: SignedPrice): boolean {
    const digest = readingDigest(this.#options.domain, {
      listingId: signed.listing_id,
      priceCents: BigInt(signed.price_cents),
      observedAt: BigInt(signed.observed_at),
    });
    const key = StrKey.encodeEd25519PublicKey(
      Buffer.from(signed.public_key, "hex"),
    );
    const signature = Buffer.from(signed.signature, "hex");
    return (
      signature.length === 64 &&
      Keypair.fromPublicKey(key).verify(digest, signature)
    );
  }
}
