import { isZkTlsReading, type ZkTlsReading } from "@dropback/shared/zktls";
import type { Proof, ProofSource } from "./keeper.ts";

const PROOF_REJECTED = "Error(Contract, #313)";
/**
 * How far Reclaim's clock is assumed to be behind until a proof shows it. Six
 * proofs on 19 December 2026 were all 104 to 106 seconds behind.
 */
const ASSUMED_LAG_SECS = 120;
const STOP_AFTER_REJECTION_SECS = 3_600;
const HEALTH_MS = 3_000;

export interface ZkTlsSourceOptions {
  proverUrl: string;
  submit(reading: ZkTlsReading): Promise<string>;
  timeoutMs?: number;
  now?: () => number;
}

/** Proves a price with Reclaim, through our prover service. */
export class ZkTlsSource implements ProofSource {
  readonly #options: Required<ZkTlsSourceOptions>;
  #stoppedUntil = 0;
  #lagSecs = ASSUMED_LAG_SECS;

  constructor(options: ZkTlsSourceOptions) {
    this.#options = {
      timeoutMs: 120_000,
      now: () => Math.floor(Date.now() / 1_000),
      ...options,
    };
  }

  /** Asking too early would waste a proof: `claim` ignores prices observed before
   * the purchase was protected, by Reclaim's clock. */
  clock(): number {
    return this.#options.now() - this.#lagSecs;
  }

  async prove(listingId: string): Promise<Proof> {
    const { proverUrl, timeoutMs, now } = this.#options;
    if (now() < this.#stoppedUntil) {
      throw new Error(
        "attest refused a fresh proof, so no more are made for an hour. Has Reclaim changed its enclave software? Compare deploy/zktls.json",
      );
    }
    const response = await fetch(`${proverUrl}/prove`, {
      method: "POST",
      body: JSON.stringify({ listing_id: listingId }),
      redirect: "error",
      signal: AbortSignal.timeout(timeoutMs),
    });
    const answer: unknown = await response.json();
    if (!response.ok) {
      const { error } = Object(answer) as { error?: string };
      throw new Error(`the prover answered ${response.status} ${error}`);
    }
    if (!isZkTlsReading(answer, listingId)) {
      throw new Error("the prover gave an invalid answer");
    }
    const { clock_lag_secs } = answer as { clock_lag_secs?: unknown };
    if (Number.isSafeInteger(clock_lag_secs)) {
      this.#lagSecs = clock_lag_secs as number;
    }
    return {
      priceCents: answer.price_cents,
      observedAt: answer.observed_at,
      submit: () => this.#submit(answer),
    };
  }

  async answering() {
    const answers = await fetch(`${this.#options.proverUrl}/health`, {
      redirect: "error",
      signal: AbortSignal.timeout(HEALTH_MS),
    }).then(
      (response) => response.ok,
      () => false,
    );
    const isUsable = answers && this.#options.now() >= this.#stoppedUntil;
    return { answering: isUsable ? 1 : 0, needed: 1 };
  }

  async #submit(reading: ZkTlsReading): Promise<string> {
    try {
      return await this.#options.submit(reading);
    } catch (error) {
      // The next proof would be refused as well, and each one uses quota.
      if (String(error).includes(PROOF_REJECTED)) {
        this.#stoppedUntil = this.#options.now() + STOP_AFTER_REJECTION_SECS;
      }
      throw error;
    }
  }
}
