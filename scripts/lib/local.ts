// Starts the demo store and three watchers on this computer.
import { type ChildProcess, spawn } from "node:child_process";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import type { Keypair } from "@stellar/stellar-sdk";

const STORE_PORT = 3_100;
const FIRST_WATCHER_PORT = 4_101;
const START_TIMEOUT_MS = 60_000;
const path = (relative: string) =>
  fileURLToPath(new URL(`../../${relative}`, import.meta.url));

export interface SignedPrice {
  listing_id: string;
  price_cents: number;
  observed_at: number;
  public_key: string;
  signature: string;
}

export interface LocalServices {
  watcherUrls: string[];
  stop(): void;
}

export async function startLocalServices(
  watchers: Keypair[],
  attestContractId: string,
): Promise<LocalServices> {
  const children: ChildProcess[] = [];
  // Each program gets only the settings it needs. The store never sees a
  // watcher key, and no watcher sees another watcher's key.
  const start = (
    cwd: string,
    args: string[],
    env: Record<string, string> = {},
  ) => {
    const { PATH, HOME } = process.env;
    const child = spawn(process.execPath, args, {
      cwd: path(cwd),
      env: { PATH, HOME, ...env } as unknown as NodeJS.ProcessEnv,
      stdio: ["ignore", "ignore", "inherit"],
      detached: true, // its own process group, so stop() ends its children too
    });
    children.push(child);
    return child;
  };
  const stop = () => {
    for (const { pid, exitCode } of children.splice(0)) {
      if (!pid || exitCode !== null) continue;
      try {
        process.kill(-pid, "SIGTERM");
      } catch {
        // It ended by itself in the meantime.
      }
    }
  };
  process.once("exit", stop);

  const storeUrl = `http://127.0.0.1:${STORE_PORT}`;
  const store = start("apps/web", [
    "node_modules/next/dist/bin/next",
    "dev",
    "-H",
    "127.0.0.1",
    "-p",
    String(STORE_PORT),
  ]);
  const running = watchers.map((key, index) => {
    const port = FIRST_WATCHER_PORT + index;
    const child = start("services/watcher", ["src/main.ts"], {
      WATCHER_SECRET: key.secret(),
      ATTEST_CONTRACT_ID: attestContractId,
      STORE_URL: storeUrl,
      PORT: String(port),
    });
    return { key, child, url: `http://127.0.0.1:${port}` };
  });

  await Promise.all([
    untilReady(store, `${storeUrl}/api/price/kb-7f3a`),
    ...running.map(async ({ key, child, url }) => {
      const health = JSON.parse(await untilReady(child, `${url}/health`));
      if (health.public_key !== key.publicKey()) {
        throw new Error(`${url} is a different watcher; is one still running?`);
      }
    }),
  ]);
  return { watcherUrls: running.map(({ url }) => url), stop };
}

async function untilReady(child: ChildProcess, url: string): Promise<string> {
  const deadline = Date.now() + START_TIMEOUT_MS;
  while (Date.now() < deadline) {
    if (child.exitCode !== null) {
      throw new Error(`the program for ${url} stopped while starting`);
    }
    try {
      const response = await fetch(url);
      if (response.ok) return await response.text();
    } catch {
      // Not listening yet.
    }
    await sleep(200);
  }
  throw new Error(`${url} did not become ready`);
}

/** Asks one watcher to read a price and sign what it saw. */
export async function observe(
  watcherUrl: string,
  listingId: string,
  observedAt: number,
): Promise<SignedPrice> {
  const response = await fetch(`${watcherUrl}/observe`, {
    method: "POST",
    body: JSON.stringify({ listing_id: listingId, observed_at: observedAt }),
  });
  const text = await response.text();
  if (!response.ok) throw new Error(`${watcherUrl} refused: ${text}`);
  return JSON.parse(text);
}
