// Adds any missing testnet keys to .env. Existing values are never changed and
// no secret is printed.
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { Keypair } from "@stellar/stellar-sdk";

const ENV = new URL("../.env", import.meta.url);
const NAMES = [
  "ADMIN_SECRET",
  "TOKEN_ISSUER_SECRET",
  "STORE_SIGNING_SECRET",
  "RELAYER_SECRET",
  "TILL_SECRET",
  "WATCHER_1_SECRET",
  "WATCHER_2_SECRET",
  "WATCHER_3_SECRET",
];

let text = existsSync(ENV) ? readFileSync(ENV, "utf8") : "";
for (const name of NAMES) {
  const line = new RegExp(`^${name}=(.*)$`, "m");
  if (line.exec(text)?.[1]?.trim()) {
    console.log(`${name}: already set`);
    continue;
  }
  const key = Keypair.random();
  const entry = `${name}=${key.secret()}`;
  text = line.test(text)
    ? text.replace(line, entry)
    : `${text}${text && !text.endsWith("\n") ? "\n" : ""}${entry}\n`;
  console.log(`${name}: created (${key.publicKey()})`);
}
writeFileSync(ENV, text, { mode: 0o600 });
chmodSync(ENV, 0o600);
