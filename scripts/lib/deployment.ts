import { readFileSync, writeFileSync } from "node:fs";

const FILE = new URL("../../deploy/testnet.json", import.meta.url);

/** The demo column of AGENTS.md section 5.2, for the contracts built so far. */
export const DEMO_CONFIG = {
  window_secs: 2_592_000,
  claim_grace_secs: 120,
  cap_bps: 2_500,
  max_exposure_bps: 8_000,
  max_reading_age_secs: 900,
  max_future_skew_secs: 60,
} as const;

export interface Deployment {
  network: "testnet";
  note: string;
  deployed_at: string;
  token: { label: string; issuer: string; contract: string };
  store_public_key: string;
  watcher_public_keys: string[];
  enabled_methods: string[];
  contracts: Record<string, { id: string; wasm_hash: string }>;
  config: typeof DEMO_CONFIG;
  transactions: Record<string, string>;
}

export const readDeployment = (): Deployment =>
  JSON.parse(readFileSync(FILE, "utf8"));

export const writeDeployment = (deployment: Deployment): void =>
  writeFileSync(FILE, `${JSON.stringify(deployment, null, 2)}\n`);
