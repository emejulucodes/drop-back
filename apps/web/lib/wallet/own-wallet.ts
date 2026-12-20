// The shopper's own Stellar wallet: Varial, which used to be called Freighter.
// Runs in the browser only.
import {
  Asset,
  authorizeEntry,
  BASE_FEE,
  Networks,
  Operation,
  TransactionBuilder,
  type xdr,
} from "@stellar/stellar-sdk";
import { rpcServer, TESTNET_RPC_URL } from "../network/rpc.ts";
import { ShopperError } from "./shopper-error.ts";
import { signInMessage } from "./wallet-message.ts";

const TESTNET = { networkPassphrase: Networks.TESTNET };
const DECLINED = -4;
/** Friendbot answers only when the account exists, which takes a while. */
const server = () => rpcServer(TESTNET_RPC_URL, 30_000);

/** The shopper said no in the wallet's window. */
export class Declined extends Error {}

/** Only shoppers who use it have to load it. */
const load = () => import("@stellar/varial-sdk");

function checked<T extends { error?: { code: number; message: string } }>(
  answer: T,
): T {
  const { error } = answer;
  if (!error) return answer;
  if (error.code === DECLINED) throw new Declined();
  throw new ShopperError(`Your wallet answered: ${error.message}`);
}

/** Asks for the account's address. The wallet may open a window. */
export async function connectOwnWallet(): Promise<string> {
  const { getNetwork, isConnected, requestAccess } = await load();
  if (!(await isConnected()).isConnected) {
    throw new ShopperError(
      "We found no Varial wallet in this browser. Install it from varialwallet.com, switch it to Test Net, and load this page again. On a phone, use the fingerprint button instead.",
    );
  }
  const { address } = checked(await requestAccess());
  const { networkPassphrase } = checked(await getNetwork());
  if (networkPassphrase !== Networks.TESTNET) {
    throw new ShopperError(
      "Your wallet is on another network. Switch it to Test Net and try again. This shop never uses real money.",
    );
  }
  return address;
}

/**
 * An ordinary account must accept an asset before it can hold any: a "trustline".
 * The wallet signs that once. `asset` is written as CODE:ISSUER.
 */
export async function enableAsset(
  address: string,
  asset: string,
  onAsk: () => void,
): Promise<void> {
  const [code = "", issuer] = asset.split(":");
  const line = new Asset(code, issuer);
  const network = server();
  const account = await network.getAccount(address).catch(async () => {
    // A new account. Friendbot gives test XLM to anybody who asks.
    await network.fundAddress(address);
    return network.getAccount(address);
  });
  // The library says "not found" for every failure. Accepting twice is harmless.
  const accepted = await network.getTrustline(address, line).catch(() => null);
  if (accepted) return;
  onAsk();
  const transaction = new TransactionBuilder(account, {
    fee: BASE_FEE,
    ...TESTNET,
  })
    .addOperation(Operation.changeTrust({ asset: line }))
    .setTimeout(300)
    .build();
  const { signTransaction } = await load();
  const { signedTxXdr } = checked(
    await signTransaction(transaction.toXDR(), { address, ...TESTNET }),
  );
  const sent = await network.sendTransaction(
    TransactionBuilder.fromXDR(signedTxXdr, Networks.TESTNET),
  );
  const done = await network.pollTransaction(sent.hash, { attempts: 30 });
  if (done.status !== "SUCCESS") {
    throw new Error(`the trustline ended as ${done.status}`);
  }
}

/** Signs one contract call. It is no use for anything else. */
export async function approveWithOwnWallet(
  entry: xdr.SorobanAuthorizationEntry,
  address: string,
  untilLedger: number,
): Promise<xdr.SorobanAuthorizationEntry> {
  const { signAuthEntry } = await load();
  return authorizeEntry(
    entry,
    async (preimage) => {
      const { signedAuthEntry, signerAddress } = checked(
        await signAuthEntry(preimage.toXdr("base64"), { address, ...TESTNET }),
      );
      if (signerAddress !== address) {
        throw new ShopperError(
          "Your wallet changed to another account on the way. Please try again.",
        );
      }
      return new Uint8Array(Buffer.from(signedAuthEntry ?? "", "base64"));
    },
    untilLedger,
    Networks.TESTNET,
  );
}

/** Opens the orders of this wallet. `false` if it has none here. */
export async function signInWithOwnWallet(): Promise<boolean> {
  const address = await connectOwnWallet();
  const asked = await fetch("/api/passkey/challenge", { method: "POST" });
  if (!asked.ok) throw new Error(`no challenge: ${asked.status}`);
  const { challenge } = await asked.json();
  const { signMessage } = await load();
  const { signedMessage } = checked(
    await signMessage(signInMessage(location.host, challenge), {
      address,
      ...TESTNET,
    }),
  );
  const answer = await fetch("/api/wallet/session", {
    method: "POST",
    body: JSON.stringify({
      address,
      challenge,
      // Older versions of the wallet answer with bytes.
      signature:
        typeof signedMessage === "string"
          ? signedMessage
          : Buffer.from(signedMessage ?? []).toString("base64"),
    }),
  });
  if (answer.status === 404) return false;
  if (!answer.ok) throw new Error(`the sign-in: ${answer.status}`);
  return true;
}
