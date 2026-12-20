import { getChain } from "./server.ts";
import type { Store } from "./store.ts";
import type { ShopperWallet } from "./wallet-kind.ts";

/** The visitor's wallet, or `undefined` before their first purchase. */
export async function readWallet(
  store: Store,
  sessionId?: string,
): Promise<ShopperWallet | undefined> {
  const addresses = await store.wallets(sessionId);
  if (addresses.length === 0) return undefined;
  try {
    const chain = await getChain();
    const balances = await Promise.all(
      addresses.map((address) => chain.balance(address)),
    );
    const stroops = balances.reduce((sum, one) => sum + one);
    return { addresses, stroops, token: chain.token };
  } catch (error) {
    console.error("the wallet's balance:", error);
    return { addresses };
  }
}
