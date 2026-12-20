// Starts DropBack's programs on this computer, each as its own process.
import { type ChildProcess, spawn } from "node:child_process";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import { fileURLToPath } from "node:url";
import { Keypair } from "@stellar/stellar-sdk";
import { keyFromEnv, server } from "./network.ts";

const START_TIMEOUT_MS = 60_000;
const path = (relative: string) =>
  fileURLToPath(new URL(`../../${relative}`, import.meta.url));

/** Testnet accounts of a store. */
export interface StoreKeys {
  /** Its receipts are the ones that the `policy` contract accepts. */
  signer: Keypair;
  /** Pays the network fees of shoppers. */
  relayer: Keypair;
  /** Takes their payments. */
  till: Keypair;
}

export const storeKeysFromEnv = (): StoreKeys => ({
  signer: keyFromEnv("STORE_SIGNING_SECRET"),
  relayer: keyFromEnv("RELAYER_SECRET"),
  till: keyFromEnv("TILL_SECRET"),
});

export interface SignedPrice {
  listing_id: string;
  price_cents: number;
  observed_at: number;
  public_key: string;
  signature: string;
}

/**
 * Each program gets only the settings it needs. The store never sees a watcher
 * key, and no watcher sees another watcher's key.
 */
export class LocalServices {
  readonly #children = new Set<ChildProcess>();

  constructor() {
    process.once("exit", () => this.stop());
    // Ctrl+C alone would end this program and leave the others running.
    for (const signal of ["SIGINT", "SIGTERM"] as const) {
      process.once(signal, () => process.exit(1));
    }
  }

  async startStore(keys: StoreKeys, policyContractId: string): Promise<string> {
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    const child = this.#start(
      "apps/web",
      [
        "node_modules/next/dist/bin/next",
        "dev",
        "-H",
        "127.0.0.1",
        "-p",
        String(port),
      ],
      {
        STORE_SIGNING_SECRET: keys.signer.secret(),
        RELAYER_SECRET: keys.relayer.secret(),
        TILL_SECRET: keys.till.secret(),
        POLICY_CONTRACT_ID: policyContractId,
        DAILY_LIMIT_CENTS: "100000",
        NEXT_TELEMETRY_DISABLED: "1",
      },
    );
    await untilReady(child, `${url}/api/price/kb-7f3a`);
    return url;
  }

  startWatchers(
    keys: Keypair[],
    attestContractId: string,
    storeUrl: string,
  ): Promise<string[]> {
    return Promise.all(
      keys.map(async (key) => {
        const port = await freePort();
        const url = `http://127.0.0.1:${port}`;
        const child = this.#start("services/watcher", ["src/main.ts"], {
          WATCHER_SECRET: key.secret(),
          ATTEST_CONTRACT_ID: attestContractId,
          STORE_URL: storeUrl,
          PORT: String(port),
        });
        const health = JSON.parse(await untilReady(child, `${url}/health`));
        if (health.public_key !== key.publicKey()) {
          throw new Error(`${url} is another watcher; is one still running?`);
        }
        return url;
      }),
    );
  }

  /** Starts a keeper whose output appears here, marked with `name`. */
  startKeeper(
    name: string,
    key: Keypair,
    claimContractId: string,
    storeUrl: string,
    proofs: string[] | { proverUrl: string },
  ): ChildProcess {
    const child = this.#start("services/keeper", ["src/main.ts"], {
      KEEPER_SECRET: key.secret(),
      CLAIM_CONTRACT_ID: claimContractId,
      STORE_URL: storeUrl,
      ...(Array.isArray(proofs)
        ? { WATCHER_URLS: proofs.join(",") }
        : { PROVER_URL: proofs.proverUrl }),
    });
    echo(name, child);
    return child;
  }

  /** Starts the prover. Each proof it makes uses Reclaim quota. */
  async startProver(
    token: string,
    proofsPerDay: number,
    usageFile: string,
  ): Promise<string> {
    const port = await freePort();
    const url = `http://127.0.0.1:${port}`;
    const child = this.#start("services/prover", ["src/main.ts"], {
      RECLAIM_ORG_TOKEN: token,
      PROOFS_PER_DAY: String(proofsPerDay),
      PROOF_USAGE_FILE: usageFile,
      PORT: String(port),
    });
    echo("prover", child);
    await untilReady(child, `${url}/health`);
    return url;
  }

  /** Ends one program at once, as a crash would. */
  kill(child: ChildProcess) {
    this.#end(child, "SIGKILL");
  }

  stop() {
    for (const child of this.#children) this.#end(child, "SIGTERM");
  }

  #start(cwd: string, args: string[], env: Record<string, string> = {}) {
    const { PATH, HOME } = process.env;
    const child = spawn(process.execPath, args, {
      cwd: path(cwd),
      env: { PATH, HOME, ...env } as unknown as NodeJS.ProcessEnv,
      stdio: ["ignore", "pipe", "inherit"],
      detached: true, // its own process group, so its children end with it
    });
    child.stdout?.resume();
    this.#children.add(child);
    return child;
  }

  #end(child: ChildProcess, signal: NodeJS.Signals) {
    this.#children.delete(child);
    if (!child.pid || child.exitCode !== null) return;
    try {
      process.kill(-child.pid, signal);
    } catch {
      // It ended by itself in the meantime.
    }
  }
}

/** Shows a program's output here, marked with `name`. */
function echo(name: string, child: ChildProcess) {
  child.stdout?.on("data", (text) => {
    for (const line of String(text).trim().split("\n")) {
      console.log(`  [${name}] ${line}`);
    }
  });
}

/** A port that no program uses, so nothing has to be closed first. */
function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const probe = createServer().once("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      probe.close(() =>
        resolve(typeof address === "object" ? (address?.port ?? 0) : 0),
      );
    });
  });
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

/** Three watchers and a keeper of our own, for a store on this computer. */
export async function startWatchersAndKeeper(
  { contracts }: { contracts: Record<"attest" | "claim", { id: string }> },
  site: string,
): Promise<void> {
  const keeper = Keypair.random();
  await server.fundAddress(keeper.publicKey());
  const services = new LocalServices();
  const watchers = await services.startWatchers(
    [1, 2, 3].map((n) => keyFromEnv(`WATCHER_${n}_SECRET`)),
    contracts.attest.id,
    site,
  );
  services.startKeeper("keeper", keeper, contracts.claim.id, site, watchers);
}
