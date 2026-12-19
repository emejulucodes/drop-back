import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { isListingId } from "@dropback/shared";
import { type SigningDomain, signReading } from "@dropback/shared/signing";
import type { Keypair } from "@stellar/stellar-sdk";
import { Refusal } from "./refusal.ts";
import { fetchPrice } from "./store.ts";

const MAX_CLOCK_DIFFERENCE_SECS = 30;
const MAX_REQUEST_BYTES = 1_024;

export interface WatcherOptions {
  key: Keypair;
  domain: SigningDomain;
  storeUrl: string;
  storeTimeoutMs?: number;
  /** Current Unix time in seconds. Tests replace it. */
  now?: () => number;
}

/**
 * The watcher's HTTP server.
 *
 * - `POST /observe {listing_id, observed_at}` reads the price and signs it.
 * - `GET /health` shows which key and contract this watcher signs for.
 */
export function createWatcher(options: WatcherOptions): Server {
  const now = options.now ?? (() => Math.floor(Date.now() / 1_000));
  const storeTimeoutMs = options.storeTimeoutMs ?? 5_000;

  async function observe(request: IncomingMessage) {
    const { listingId, observedAt } = parseRequest(await readText(request));
    const time = now();
    if (Math.abs(observedAt - time) > MAX_CLOCK_DIFFERENCE_SECS) {
      throw new Refusal(409, "clock_mismatch", { watcher_time: time });
    }
    const price = await fetchPrice(options.storeUrl, listingId, storeTimeoutMs);
    const signature = signReading(options.key, options.domain, {
      listingId,
      priceCents: BigInt(price),
      observedAt: BigInt(observedAt),
    });
    return {
      listing_id: listingId,
      price_cents: price,
      observed_at: observedAt,
      public_key: hex(options.key.rawPublicKey()),
      signature: hex(signature),
    };
  }

  const health = () => ({
    status: "ok",
    public_key: options.key.publicKey(),
    attest_contract: options.domain.contractId,
    watcher_time: now(),
  });

  return createServer(async (request, response) => {
    try {
      const route = `${request.method} ${request.url}`;
      if (route === "GET /health") send(response, 200, health());
      else if (route === "POST /observe") {
        send(response, 200, await observe(request));
      } else throw new Refusal(404, "not_found");
    } catch (error) {
      if (error instanceof Refusal) {
        const { status, code, details } = error;
        send(response, status, { error: code, ...details });
      } else {
        console.error("observe failed:", error);
        send(response, 500, { error: "internal_error" });
      }
    }
  });
}

/** Unknown fields are refused, so nobody can think a price they send counts. */
function parseRequest(text: string) {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Refusal(400, "invalid_request");
  }
  const { listing_id, observed_at, ...extra } = Object(body);
  if (
    typeof listing_id !== "string" ||
    !Number.isSafeInteger(observed_at) ||
    Object.keys(extra).length > 0
  ) {
    throw new Refusal(400, "invalid_request");
  }
  if (!isListingId(listing_id)) throw new Refusal(400, "invalid_listing_id");
  return { listingId: listing_id, observedAt: observed_at as number };
}

async function readText(request: IncomingMessage): Promise<string> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request) {
    size += chunk.length;
    if (size <= MAX_REQUEST_BYTES) chunks.push(chunk);
  }
  if (size > MAX_REQUEST_BYTES) throw new Refusal(413, "request_too_large");
  return Buffer.concat(chunks).toString("utf8");
}

function send(response: ServerResponse, status: number, body: object) {
  response
    .writeHead(status, {
      "Content-Type": "application/json",
      "Cache-Control": "no-store",
    })
    .end(JSON.stringify(body));
}

const hex = (bytes: Uint8Array) => Buffer.from(bytes).toString("hex");
