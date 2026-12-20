export interface ShopperWallet {
  /** Usually one. A passkey lost on one device can leave a second wallet. */
  addresses: string[];
  /** What they hold together. `undefined` if the network did not answer. */
  stroops?: bigint;
  /** What the money is called: `USDC` or `tUSDC`. */
  token?: string;
}

/** A shopper's own Stellar wallet is an ordinary account, which starts with G. */
export const isOwnWallet = (wallet?: ShopperWallet) =>
  wallet?.addresses.every((address) => address.startsWith("G")) ?? false;
