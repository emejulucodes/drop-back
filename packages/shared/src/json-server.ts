// The small HTTP server that the watcher and the prover share.
import {
  createServer,
  type IncomingMessage,
  type Server,
  type ServerResponse,
} from "node:http";
import { isListingId } from "./listing.ts";

const MAX_REQUEST_BYTES = 1_024;

/** A request the server turns down, with the answer the caller gets. */
export class Refusal extends Error {
  readonly status: number;
  readonly code: string;
  readonly details: Record<string, number>;

  constructor(
    status: number,
    code: string,
    details: Record<string, number> = {},
  ) {
    super(code);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

type Route = (body: string) => object | Promise<object>;

/** `routes` is keyed by method and path, such as `POST /observe`. */
export function createJsonServer(routes: Record<string, Route>): Server {
  return createServer(async (request, response) => {
    const name = `${request.method} ${request.url}`;
    try {
      const route = Object.hasOwn(routes, name) ? routes[name] : undefined;
      if (!route) throw new Refusal(404, "not_found");
      send(response, 200, await route(await readText(request)));
    } catch (error) {
      if (error instanceof Refusal) {
        const { status, code, details } = error;
        send(response, status, { error: code, ...details });
      } else {
        console.error(`${name} failed:`, error);
        send(response, 500, { error: "internal_error" });
      }
    }
  });
}

/**
 * Reads a JSON body with a valid `listing_id` and exactly the `others` fields.
 * Unknown fields are refused, so nobody can think a price they send counts.
 */
export function parseListingRequest(
  text: string,
  others: string[] = [],
): { listing_id: string } & Record<string, unknown> {
  let body: unknown;
  try {
    body = JSON.parse(text);
  } catch {
    throw new Refusal(400, "invalid_request");
  }
  const fields = Object(body);
  const expected = ["listing_id", ...others];
  if (
    typeof fields.listing_id !== "string" ||
    Object.keys(fields).length !== expected.length ||
    !expected.every((name) => Object.hasOwn(fields, name))
  ) {
    throw new Refusal(400, "invalid_request");
  }
  if (!isListingId(fields.listing_id)) {
    throw new Refusal(400, "invalid_listing_id");
  }
  return fields;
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
