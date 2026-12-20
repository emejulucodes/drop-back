import { getChain } from "./server.ts";
import type { Store } from "./store.ts";

export interface ShopperWallet {
  /** Usually one. A passkey lost on one device can leave a second wallet. */
  addresses: string[];
  /** What they hold together. `undefined` if the network did not answer. */
  stroops?: bigint;
}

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
    return { addresses, stroops: balances.reduce((sum, one) => sum + one) };
  } catch (error) {
    console.error("the wallet's balance:", error);
    return { addresses };
  }
}
