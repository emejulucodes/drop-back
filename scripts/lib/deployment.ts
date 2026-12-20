import { readFileSync, writeFileSync } from "node:fs";

const fileOf = (name: string) =>
  new URL(`../../deploy/${name}.json`, import.meta.url);

/** Times in seconds. */
export interface Config {
  window_secs: number;
  min_gap_secs: number;
  claim_grace_secs: number;
  cap_bps: number;
  max_exposure_bps: number;
  max_reading_age_secs: number;
  max_future_skew_secs: number;
}

/** The demo column of AGENTS.md section 5.2. */
export const DEMO_CONFIG: Config = {
  window_secs: 2_592_000,
  min_gap_secs: 60,
  claim_grace_secs: 120,
  cap_bps: 2_500,
  max_exposure_bps: 8_000,
  max_reading_age_secs: 900,
  max_future_skew_secs: 60,
};

/** The product-rule column: one day between the two checks. */
export const PRODUCT_CONFIG: Config = {
  ...DEMO_CONFIG,
  min_gap_secs: 86_400,
  claim_grace_secs: 86_400,
};

export interface Deployment {
  network: "testnet";
  note: string;
  deployed_at: string;
  token: { label: string; issuer: string; contract: string };
  store_public_key: string;
  watcher_public_keys: string[];
  enabled_methods: string[];
  contracts: Record<string, { id: string; wasm_hash: string }>;
  config: Config;
  transactions: Record<string, string>;
}

export const readDeployment = (name = "testnet"): Deployment =>
  JSON.parse(readFileSync(fileOf(name), "utf8"));

export const writeDeployment = (
  deployment: Deployment,
  name = "testnet",
): void =>
  writeFileSync(fileOf(name), `${JSON.stringify(deployment, null, 2)}\n`);
