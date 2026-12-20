import type { Server } from "node:http";
import {
  createJsonServer,
  parseListingRequest,
  Refusal,
} from "@dropback/shared/json-server";
import { type SigningDomain, signReading } from "@dropback/shared/signing";
import { fetchPrice } from "@dropback/shared/store-price";
import type { Keypair } from "@stellar/stellar-sdk";
import type { PriceAgent } from "./agent.ts";

const MAX_CLOCK_DIFFERENCE_SECS = 5;

export interface WatcherOptions {
  key: Keypair;
  domain: SigningDomain;
  storeUrl: string;
  storeTimeoutMs?: number;
  /** Reads the shop's page too. Without it, the price endpoint is enough. */
  agent?: PriceAgent;
  /** Current Unix time in seconds. Tests replace it. */
  now?: () => number;
}

/**
 * The watcher's HTTP server.
 *
 * - `POST /observe {listing_id, observed_at}` reads the price and signs it. With
 *   an agent, only if the agent reads the same price on the shop's page.
 * - `GET /health` shows which key and contract this watcher signs for.
 */
export function createWatcher(options: WatcherOptions): Server {
  const now = options.now ?? (() => Math.floor(Date.now() / 1_000));
  const storeTimeoutMs = options.storeTimeoutMs ?? 5_000;

  async function observe(body: string) {
    const { listing_id, observed_at } = parseListingRequest(body, [
      "observed_at",
    ]);
    if (!Number.isSafeInteger(observed_at)) {
      throw new Refusal(400, "invalid_request");
    }
    const observedAt = observed_at as number;
    const time = now();
    if (Math.abs(observedAt - time) > MAX_CLOCK_DIFFERENCE_SECS) {
      throw new Refusal(409, "clock_mismatch", { watcher_time: time });
    }
    const price = await fetchPrice(
      options.storeUrl,
      listing_id,
      storeTimeoutMs,
    );
    const sighting = await options.agent?.confirm(listing_id, price);
    if (sighting) {
      const { evidence } = sighting;
      // On one line, because a page wrote it.
      console.log(
        `the agent read ${price} cents for ${listing_id}: ${JSON.stringify(evidence)}`,
      );
    }
    const signature = signReading(options.key, options.domain, {
      listingId: listing_id,
      priceCents: BigInt(price),
      observedAt: BigInt(observedAt),
    });
    return {
      listing_id,
      price_cents: price,
      observed_at: observedAt,
      public_key: hex(options.key.rawPublicKey()),
      signature: hex(signature),
    };
  }

  return createJsonServer({
    "POST /observe": observe,
    "GET /health": () => ({
      status: "ok",
      public_key: options.key.publicKey(),
      attest_contract: options.domain.contractId,
      watcher_time: now(),
      agent: options.agent
        ? { model: options.agent.model, works: options.agent.works }
        : null,
    }),
  });
}

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
