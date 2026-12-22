// Starts `next dev` with the store's own settings from the top-level .env, and
// the development contracts of deploy/dev.json. The admin and watcher keys in
// that file are not passed on.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { parseEnv } from "node:util";

const SETTINGS = [
  "STORE_SIGNING_SECRET",
  "POLICY_CONTRACT_ID",
  "OTHER_VERSION_URL",
  "DATABASE_URL",
  "COVER_UP_TO_CENTS",
  "DAILY_LIMIT_CENTS",
  "RELAYER_SECRET",
  "TILL_SECRET",
  "STARTER_CENTS",
  "STARTERS_PER_DAY",
];
const file = new URL("../../.env", import.meta.url);
const saved = existsSync(file) ? parseEnv(readFileSync(file, "utf8")) : {};
const env = { ...process.env };
for (const name of SETTINGS) env[name] ??= saved[name];
// DEVELOPMENT: the contracts of `pnpm deploy:dev`, whose watcher keys are in .env.
const dev = new URL("../../deploy/dev.json", import.meta.url);
env.POLICY_CONTRACT_ID ||= JSON.parse(
  readFileSync(dev, "utf8"),
).contracts.policy.id;
// The $120.00 item alone can pay out 30 USDC, more than the live site's limit.
env.DAILY_LIMIT_CENTS ||= "100000";

const next = spawn(
  process.execPath,
  ["node_modules/next/dist/bin/next", "dev", ...process.argv.slice(2)],
  { stdio: "inherit", env },
);
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => next.kill(signal));
}
next.on("exit", (code) => process.exit(code ?? 1));
