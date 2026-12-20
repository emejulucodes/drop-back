import { rpc } from "@stellar/stellar-sdk";

export const TESTNET_RPC_URL = "https://soroban-testnet.stellar.org";

/**
 * The Stellar network, with a limit for each request. Without one, a connection
 * that hangs would keep a page, or everybody's payments, waiting for ever.
 */
export const rpcServer = (url: string, timeoutMs = 5_000) =>
  new rpc.Server(url, { timeout: timeoutMs });
