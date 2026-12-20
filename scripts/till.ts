// Makes the store's till ready: funds its account, accepts tUSDC and adds test
// money for new visitors.
//
//   pnpm till:testnet [amount]
import { explorer, keyFromEnv } from "./lib/network.ts";
import { giveTokens } from "./lib/till.ts";

const till = keyFromEnv("TILL_SECRET");
const amount = process.argv[2] ?? "1000";
const hash = await giveTokens(keyFromEnv("TOKEN_ISSUER_SECRET"), [
  { key: till, amount },
]);
console.log(`${till.publicKey()} got ${amount} tUSDC`);
console.log(explorer("tx", hash));
