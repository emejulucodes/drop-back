// Adds tUSDC, our own test token, to the 60-second demo: into the pool, and
// optionally to the shop's account for new visitors. tUSDC has no value, and
// its issuer's key is in .env.
//
//   pnpm fund:testnet <tUSDC for the pool> [<the shop's address> <tUSDC>]
import { Client as Pool } from "@dropback/bindings/pool";
import { Asset, Operation, StrKey } from "@stellar/stellar-sdk";
import { readDeployment } from "./lib/deployment.ts";
import {
  clientOptions,
  explorer,
  keyFromEnv,
  send,
  sendOperations,
} from "./lib/network.ts";

const STROOPS_PER_TOKEN = 10_000_000n;
const [poolAmount = "", till, tillAmount = "0"] = process.argv.slice(2);
const isAmount = (text: string) => /^[1-9]\d{0,8}$/.test(text);
if (!isAmount(poolAmount) || (till && !isAmount(tillAmount))) {
  throw new Error("pnpm fund:testnet <tUSDC for the pool> [<G...> <tUSDC>]");
}
if (till && !StrKey.isValidEd25519PublicKey(till)) {
  throw new Error(`${till} is not an account address`);
}

const deployment = readDeployment();
const admin = keyFromEnv("ADMIN_SECRET");
const issuer = keyFromEnv("TOKEN_ISSUER_SECRET");
if (issuer.publicKey() !== deployment.token.issuer) {
  throw new Error("TOKEN_ISSUER_SECRET does not issue this deployment's token");
}
const asset = new Asset(deployment.token.label, issuer.publicKey());
const pay = (destination: string, amount: string) =>
  Operation.payment({ asset, amount, destination, source: issuer.publicKey() });

const { hash } = await sendOperations(
  [
    pay(admin.publicKey(), poolAmount),
    ...(till ? [pay(till, tillAmount)] : []),
  ],
  [admin, issuer],
);
console.log(`issued: ${explorer("tx", hash)}`);
const pool = new Pool({
  ...clientOptions(admin),
  contractId: deployment.contracts.pool?.id ?? "",
});
const funding = await pool.contribute({
  from: admin.publicKey(),
  amount: BigInt(poolAmount) * STROOPS_PER_TOKEN,
});
console.log(
  `${poolAmount} tUSDC to the pool: ${explorer("tx", await send(funding))}`,
);
if (till) console.log(`${tillAmount} tUSDC to the shop ${till}`);
