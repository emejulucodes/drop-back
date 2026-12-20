// Makes the store's accounts ready. The till gets an account, accepts tUSDC and
// gets test money for new visitors. The relayer gets an account, so that it can
// pay network fees.
//
//   pnpm till:testnet [amount]
import { ensureFunded, explorer, keyFromEnv } from "./lib/network.ts";
import { giveTokens } from "./lib/till.ts";

const till = keyFromEnv("TILL_SECRET");
const amount = process.argv[2] ?? "1000";
await ensureFunded(keyFromEnv("RELAYER_SECRET").publicKey());
const hash = await giveTokens(keyFromEnv("TOKEN_ISSUER_SECRET"), [
  { key: till, amount },
]);
console.log(`${till.publicKey()} got ${amount} tUSDC`);
console.log(explorer("tx", hash));
