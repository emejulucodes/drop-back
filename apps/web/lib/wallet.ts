// Paying and protecting with the shopper's wallet. Runs in the browser only.
import { Client as Policies } from "@dropback/bindings/policy";
import { type Transfer, transferApproval } from "@dropback/shared/transfer";
import { Networks, type xdr } from "@stellar/stellar-sdk";
import {
  IndexedDBStorage,
  SmartAccountKit,
  type TransactionResult,
} from "smart-account-kit";
import {
  type Checkout,
  checkoutStatus,
  openCheckout,
  sendPayment,
} from "./checkout.ts";
import { formatUsd, formatUsdc } from "./format.ts";
import {
  approveWithOwnWallet,
  connectOwnWallet,
  Declined,
  enableAsset,
} from "./own-wallet.ts";
import type { SavedWallet } from "./passkey.ts";
import { rpcServer, TESTNET_RPC_URL } from "./rpc.ts";
import { ShopperError } from "./shopper-error.ts";
import { savedWallet } from "./sign-in.ts";
import type { SignedReceipt } from "./store.ts";
import { WALLET_WASM_HASH, WEBAUTHN_VERIFIER } from "./wallet-config.ts";

const NETWORK = {
  rpcUrl: TESTNET_RPC_URL,
  networkPassphrase: Networks.TESTNET,
};

const network = () => rpcServer(NETWORK.rpcUrl, 20_000);

const RELAY_URL = "/api/relay";
/**
 * The only rule of a wallet that this app makes: its passkey may approve
 * anything. Without this, the library searches for rules one request at a time.
 * The wallet checks the number, so a wrong one is refused.
 */
const PASSKEY_RULE = 0;
/** About 10 minutes. The store's receipt does not last longer either. */
const SIGNATURE_LEDGERS = 120;

const POOL_FULL =
  "Everything in the pool is promised to other shoppers right now. Nothing was protected. You can try again later, as long as the price has not fallen.";

/** A passkey wallet that we create, or the shopper's own Stellar wallet. */
export type WalletKind = "passkey" | "own";
export type Progress =
  | "wallet"
  | "creating"
  /** An own wallet has to accept the shop's money first, once. */
  | "enabling"
  | "approval"
  | "sending";
type OnProgress = (progress: Progress) => void;

/**
 * Protects an order and returns the transaction's hash. Creates the wallet
 * first if this browser has none. It is safe to call again after a failure.
 */
export function protectOrder(
  orderId: string,
  policyContractId: string,
  kind: WalletKind,
  onProgress: OnProgress,
): Promise<string> {
  return openers[kind](
    "protected",
    onProgress,
    (owner) => prepareCall(orderId, owner, policyContractId),
    async ({ approval, func, latestLedger }, { approve, saved }) => {
      const approved = await approve(approval, latestLedger);
      onProgress("sending");
      return send(func, approved, await saved());
    },
  );
}

/**
 * Pays for products and returns the page to show. `totalCents` is what the
 * shopper sees; a different price is never charged. It is safe to call again
 * after a failure: it first finds out what became of the last attempt.
 */
export async function payForProducts(
  products: string[],
  totalCents: number,
  kind: WalletKind,
  onProgress: OnProgress,
): Promise<string> {
  const checkout = await openCheckout(products, totalCents);
  const before = await checkoutStatus(checkout);
  if (before) return before;
  const { pay } = checkout;
  const transfer = { ...pay, stroops: BigInt(pay.stroops) };
  return openers[kind](
    "paid",
    onProgress,
    (owner) => preparePayment(checkout, transfer, owner),
    async ({ approval, latestLedger }, { approve, saved }) => {
      const approved = await approve(approval, latestLedger);
      onProgress("sending");
      const text = approved.toXdr("base64");
      return sendPayment(checkout, text, await saved());
    },
  );
}

interface OpenWallet {
  approve(
    entry: xdr.SorobanAuthorizationEntry,
    latestLedger: number,
  ): Promise<xdr.SorobanAuthorizationEntry>;
  /** What another browser needs to open this wallet. */
  saved(): Promise<SavedWallet | undefined>;
}

/**
 * Opens or creates this browser's wallet and lets it act. `prepare` gets the
 * wallet's address and runs while the network still creates the wallet.
 */
async function withPasskey<T>(
  what: string,
  onProgress: OnProgress,
  prepare: (owner: string) => Promise<T>,
  act: (prepared: T, wallet: OpenWallet) => Promise<string>,
): Promise<string> {
  const kit = new SmartAccountKit({
    ...NETWORK,
    accountWasmHash: WALLET_WASM_HASH,
    webauthnVerifierAddress: WEBAUTHN_VERIFIER,
    relayerUrl: `${location.origin}${RELAY_URL}`,
    rpName: "DropBack",
    storage: new IndexedDBStorage(),
    // It finds wallets made in other browsers. Our own sign-in does that.
    indexerUrl: false,
  });
  try {
    let early: { owner: string; result: Promise<T> } | undefined;
    // The address of a new wallet is known before the network has it.
    kit.events.once("credentialCreated", ({ credential }) => {
      onProgress("creating");
      const owner = credential.contractId;
      early = { owner, result: prepare(owner) };
      early.result.catch(() => {}); // reported below, after the wallet's result
    });
    onProgress("wallet");
    const owner = await openWallet(kit);
    const prepared = await (early?.owner === owner
      ? early.result
      : prepare(owner));
    return await act(prepared, {
      approve(entry, latestLedger) {
        onProgress("approval");
        return kit.signAuthEntry(entry, {
          contextRuleIds: [PASSKEY_RULE],
          expiration: latestLedger + SIGNATURE_LEDGERS,
        });
      },
      async saved() {
        return kit.credentialId ? savedWallet(kit.credentialId) : undefined;
      },
    });
  } catch (error) {
    if (wasCancelled(error)) {
      throw new ShopperError(
        `Your device did not confirm the passkey, so nothing was ${what}.`,
      );
    }
    throw error;
  }
}

/** The same with the shopper's own wallet. It asks them in its own window. */
async function withOwnWallet<T>(
  what: string,
  onProgress: OnProgress,
  prepare: (owner: string) => Promise<T>,
  act: (prepared: T, wallet: OpenWallet) => Promise<string>,
): Promise<string> {
  onProgress("wallet");
  try {
    const owner = await connectOwnWallet();
    await enableAsset(owner, await readAsset(), () => onProgress("enabling"));
    return await act(await prepare(owner), {
      approve(entry, latestLedger) {
        onProgress("approval");
        return approveWithOwnWallet(
          entry,
          owner,
          latestLedger + SIGNATURE_LEDGERS,
        );
      },
      // Its address is in the approval, and that is all it takes.
      saved: async () => undefined,
    });
  } catch (error) {
    if (error instanceof Declined) {
      throw new ShopperError(
        `You said no in your wallet, so nothing was ${what}.`,
      );
    }
    throw error;
  }
}

const openers = { passkey: withPasskey, own: withOwnWallet };

async function readAsset(): Promise<string> {
  const response = await fetch("/api/wallet");
  if (!response.ok) throw new Error(`the shop's money: ${response.status}`);
  return (await response.json()).asset;
}

/** Makes sure that the wallet has the money, and says what it must sign. */
async function preparePayment(
  checkout: Checkout,
  transfer: Transfer,
  owner: string,
) {
  const [balance, { sequence: latestLedger }] = await Promise.all([
    readBalance(checkout.id, owner),
    network().getLatestLedger(),
  ]);
  if (balance < transfer.stroops) {
    throw new ShopperError(
      `Your wallet holds $${formatUsdc(balance)} of test money, and this costs ${formatUsd(checkout.totalCents)}. Nothing was paid. Choose something cheaper, or get more test money under My orders.`,
    );
  }
  return { approval: transferApproval(transfer, owner), latestLedger };
}

/** What the wallet holds. The shop gives a new one its test money first. */
async function readBalance(checkout: string, wallet: string): Promise<bigint> {
  const response = await fetch("/api/wallet", {
    method: "POST",
    body: JSON.stringify({ checkout, wallet }),
  });
  if (!response.ok) throw new Error(`the wallet's balance: ${response.status}`);
  return BigInt((await response.json()).stroops);
}

interface ProtectionCall {
  func: xdr.HostFunction;
  /** What the wallet has to sign. */
  approval: xdr.SorobanAuthorizationEntry;
  latestLedger: number;
}

/** Gets the receipt, and asks the network what `create_policy` needs. */
async function prepareCall(
  orderId: string,
  owner: string,
  policyContractId: string,
): Promise<ProtectionCall> {
  const signed = await requestReceipt(orderId, owner);
  const policies = new Policies({
    ...NETWORK,
    contractId: policyContractId,
    server: network(),
  });
  const { built, simulation, simulationData } = await askContract(() =>
    policies.create_policy(signed),
  );
  const operation = built?.operations[0];
  const [approval, ...others] = simulationData.result.auth;
  if (
    operation?.type !== "invokeHostFunction" ||
    !simulation ||
    !approval ||
    others.length > 0
  ) {
    throw new Error("create_policy needs something other than one approval");
  }
  const { latestLedger } = simulation;
  return { func: operation.func, approval, latestLedger };
}

/** The `policy` contract's refusals that a shopper can do something about. */
const CONTRACT_REFUSALS: Record<string, string> = {
  "104": POOL_FULL,
  "205": "That took longer than 10 minutes. Nothing was protected. Try again.",
  "206":
    "This order is protected already. This page will show it in a few seconds.",
};

/** Reads the answer too, because a refusal appears only there. */
async function askContract<T extends { simulationData: unknown }>(
  ask: () => Promise<T>,
): Promise<T> {
  try {
    const answer = await ask();
    void answer.simulationData;
    return answer;
  } catch (error) {
    const [, code = ""] = /Error\(Contract, #(\d+)\)/.exec(String(error)) ?? [];
    const message = CONTRACT_REFUSALS[code];
    throw message ? new ShopperError(message) : error;
  }
}

/** The store answers only after the network has confirmed the transaction. */
async function send(
  func: xdr.HostFunction,
  approved: xdr.SorobanAuthorizationEntry,
  wallet?: SavedWallet,
): Promise<string> {
  const response = await fetch(RELAY_URL, {
    method: "POST",
    body: JSON.stringify({
      func: func.toXdr("base64"),
      auth: [approved.toXdr("base64")],
      // So that the passkey can open this wallet in another browser.
      wallet,
    }),
  });
  if (response.status === 429) {
    throw new ShopperError(
      "This connection has sent many transactions. Nothing was protected. Please wait a minute, or try again tomorrow.",
    );
  }
  const { success, hash, error } = await response.json();
  if (!success) throw new Error(`the relayer answered: ${error}`);
  return hash;
}

/** Returns the address of this browser's wallet. */
async function openWallet(kit: SmartAccountKit): Promise<string> {
  const saved = await kit.credentials.getAll();
  const ready = saved.find((item) => item.deploymentStatus === "deployed");
  if (ready) {
    const wallet = await kit.connectWallet({
      credentialId: ready.credentialId,
    });
    if (wallet) return wallet.contractId;
  }
  // A passkey whose wallet did not reach the network, for example because the
  // connection broke. Finishing it saves the shopper a second passkey.
  for (const { credentialId } of await kit.credentials.getPending()) {
    await kit.credentials.sync(credentialId);
    const all = await kit.credentials.getAll();
    const current = all.find((item) => item.credentialId === credentialId);
    // "occupied": it did reach the network, but this browser cannot verify it.
    if (current?.deploymentStatus === "occupied") continue;
    const wallet = await kit.credentials.deploy(credentialId, {
      autoSubmit: true,
    });
    succeeded(wallet.submitResult);
    return wallet.contractId;
  }
  const wallet = await kit.createWallet("DropBack", "DropBack wallet", {
    autoSubmit: true,
    // The device keeps the passkey, so it can offer it when signing in.
    authenticatorSelection: { residentKey: "required" },
  });
  succeeded(wallet.submitResult);
  return wallet.contractId;
}

const REFUSALS: Record<string, string> = {
  pool_full: POOL_FULL,
  order_not_found: "This order does not belong to this browser.",
  price_already_lower:
    "The price has already dropped, so this order can no longer be protected.",
  not_covered:
    "This purchase costs more than the demo can cover at the moment.",
  protection_limit: "Each visitor can protect 3 purchases in this demo.",
  visitor_limit:
    "This connection has protected as many purchases as the demo allows in a day. Please try again tomorrow.",
  daily_limit:
    "The demo has promised all the payouts it can for today. Please try again tomorrow.",
};

/** Returns the arguments of `create_policy`. */
async function requestReceipt(orderId: string, owner: string) {
  const response = await fetch(`/api/orders/${orderId}/receipt`, {
    method: "POST",
    body: JSON.stringify({ owner }),
  });
  if (!response.ok) {
    const { error } = await response.json().catch(() => ({}));
    throw new ShopperError(
      REFUSALS[error] ?? "The store is busy. Please try again in a minute.",
    );
  }
  const { receipt, store_signature }: SignedReceipt = await response.json();
  return {
    receipt: {
      order_id: Buffer.from(receipt.order_id, "hex"),
      owner: receipt.owner,
      listing_id: receipt.listing_id,
      price_paid_cents: BigInt(receipt.price_paid_cents),
      issued_at: BigInt(receipt.issued_at),
      expires_at: BigInt(receipt.expires_at),
    },
    store_signature: Buffer.from(store_signature, "hex"),
  };
}

function succeeded(result: TransactionResult | undefined): string {
  if (result?.success) return result.hash;
  throw result?.error ?? new Error("the transaction was not sent");
}

/** Browsers answer with NotAllowedError; libraries wrap it. */
export function wasCancelled(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return error.name === "NotAllowedError" || wasCancelled(error.cause);
}
