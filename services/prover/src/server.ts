import type { Server } from "node:http";
import {
  createJsonServer,
  parseListingRequest,
  Refusal,
} from "@dropback/shared/json-server";
import { fetchPrice } from "@dropback/shared/store-price";
import {
  type ReclaimProof,
  readReclaimProof,
  type ZkTlsReading,
} from "@dropback/shared/zktls";
import type { Quota } from "./quota.ts";

/**
 * A proof this recent is given again instead of making another. It must stay
 * below the minimum gap between readings (60 seconds in the demo), or a keeper
 * could get its first reading back when it needs the second.
 */
const REUSE_SECS = 45;
/** Keepers ask every 15 seconds. Without a pause, a fault would use all quota. */
const PAUSE_AFTER_FAILURE_SECS = 300;

/** With how far Reclaim's clock was behind ours when the proof arrived. */
type TimedProof = ZkTlsReading & { clock_lag_secs: number };

export interface ProverOptions {
  /** The store that the contract pins. */
  storeUrl: string;
  quota: Quota;
  /** Makes one proof of the listing's price. Uses quota. */
  makeProof(listingId: string): Promise<ReclaimProof>;
  /** Current Unix time in seconds. Tests replace it. */
  now?: () => number;
  log?: (message: string) => void;
}

/**
 * The prover's HTTP server.
 *
 * - `POST /prove {listing_id}` returns a Reclaim proof of the current price.
 * - `GET /health` shows how many proofs are left today.
 */
export function createProver(options: ProverOptions): Server {
  const { storeUrl, quota, makeProof, log = console.log } = options;
  const now = options.now ?? (() => Math.floor(Date.now() / 1_000));
  const recent = new Map<string, { madeAt: number; proof: TimedProof }>();
  let running: { listingId: string; proof: Promise<TimedProof> } | undefined;
  let pausedUntil = 0;

  async function make(listingId: string): Promise<TimedProof> {
    // Costs nothing, and finds an unknown listing or a store that is down.
    await fetchPrice(storeUrl, listingId, 5_000);
    quota.take(now());
    const started = Date.now();
    const seconds = () => ((Date.now() - started) / 1_000).toFixed(1);
    try {
      const reading = readReclaimProof(await makeProof(listingId), listingId);
      const madeAt = now();
      const proof = {
        ...reading,
        clock_lag_secs: madeAt - reading.observed_at,
      };
      log(
        `proof of ${listingId} at ${proof.price_cents} cents: ${seconds()} seconds, Reclaim's clock ${proof.clock_lag_secs} seconds behind, ${quota.left(now())} left today`,
      );
      recent.set(listingId, { madeAt, proof });
      return proof;
    } catch (error) {
      pausedUntil = now() + PAUSE_AFTER_FAILURE_SECS;
      const reason = error instanceof Error ? error.message : String(error);
      log(`proof of ${listingId} failed after ${seconds()} seconds: ${reason}`);
      throw new Refusal(502, "proof_failed");
    }
  }

  async function prove(body: string): Promise<TimedProof> {
    const { listing_id: listingId } = parseListingRequest(body);
    if (running?.listingId === listingId) return running.proof;
    if (running) throw new Refusal(429, "busy");
    const time = now();
    for (const [id, { madeAt }] of recent) {
      if (time - madeAt >= REUSE_SECS) recent.delete(id);
    }
    const last = recent.get(listingId);
    if (last) return last.proof;
    if (time < pausedUntil) {
      throw new Refusal(429, "paused", { retry_after: pausedUntil - time });
    }
    running = { listingId, proof: make(listingId) };
    try {
      return await running.proof;
    } finally {
      running = undefined;
    }
  }

  return createJsonServer({
    "POST /prove": prove,
    "GET /health": () => ({
      status: "ok",
      store: storeUrl,
      proofs_left_today: quota.left(now()),
      paused_seconds: Math.max(0, pausedUntil - now()),
    }),
  });
}
