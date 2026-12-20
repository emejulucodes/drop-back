// Puts Circle's testnet USDC into the 24-hour deployment: half of what the admin
// account holds into the pool, half to the shop's own account. Only Circle's
// faucet gives out this money, so first send it to the admin account.
//
//   pnpm fund:24h <the shop's address>
import { Client as Pool } from "@dropback/bindings/pool";
import { Operation, StrKey } from "@stellar/stellar-sdk";
import { CIRCLE_USDC } from "./lib/deploy.ts";
import { readDeployment, writeDeployment } from "./lib/deployment.ts";
import {
  clientOptions,
  explorer,
  keyFromEnv,
  send,
  sendOperations,
} from "./lib/network.ts";

const STROOPS = 10_000_000n;
const till = process.argv[2] ?? "";
if (!StrKey.isValidEd25519PublicKey(till)) {
  throw new Error("Say where the shop's account is: pnpm fund:24h G...");
}
const admin = keyFromEnv("ADMIN_SECRET");
const deployment = readDeployment("testnet-24h");
const account = await fetch(
  `https://horizon-testnet.stellar.org/accounts/${admin.publicKey()}`,
);
const { balances } = await account.json();
const held = balances.find(
  (line: { asset_code?: string; asset_issuer?: string }) =>
    line.asset_code === CIRCLE_USDC.getCode() &&
    line.asset_issuer === CIRCLE_USDC.getIssuer(),
);
// Whole dollars only, so nothing is lost in a division.
const half = BigInt(String(held?.balance ?? "0").split(".")[0] ?? "0") / 2n;
if (half === 0n) {
  throw new Error(`${admin.publicKey()} holds no USDC yet`);
}

const pool = new Pool({
  ...clientOptions(admin),
  contractId: deployment.contracts.pool?.id ?? "",
});
const funding = await pool.contribute({
  from: admin.publicKey(),
  amount: half * STROOPS,
});
const fundPool = await send(funding);
console.log(`${half} USDC to the pool: ${explorer("tx", fundPool)}`);
const { hash } = await sendOperations(
  [
    Operation.payment({
      asset: CIRCLE_USDC,
      amount: String(half),
      destination: till,
    }),
  ],
  [admin],
);
console.log(`${half} USDC to the shop: ${explorer("tx", hash)}`);
deployment.transactions.fund_pool ??= fundPool;
writeDeployment(deployment, "testnet-24h");
