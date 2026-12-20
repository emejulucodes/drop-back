// The shopper's passkey wallet. Runs in the browser only.
import { Client as Policies } from "@dropback/bindings/policy";
import { Networks, type xdr } from "@stellar/stellar-sdk";
import {
  IndexedDBStorage,
  SmartAccountKit,
  type TransactionResult,
} from "smart-account-kit";
import type { SavedWallet } from "./passkey.ts";
import { savedWallet } from "./sign-in.ts";
import type { SignedReceipt } from "./store.ts";
import { WALLET_WASM_HASH, WEBAUTHN_VERIFIER } from "./wallet-config.ts";

const NETWORK = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: Networks.TESTNET,
};

const RELAY_URL = "/api/relay";
/**
 * The only rule of a wallet that this app makes: its passkey may approve
 * anything. Without this, the library searches for rules one request at a time.
 * The wallet checks the number, so a wrong one is refused.
 */
const PASSKEY_RULE = 0;
/** About 10 minutes. The store's receipt does not last longer either. */
const SIGNATURE_LEDGERS = 120;

export type Progress = "wallet" | "creating" | "approval" | "sending";

/** An error whose message is written for the shopper. */
export class ShopperError extends Error {}

/**
 * Protects an order and returns the transaction's hash. Creates the wallet
 * first if this browser has none. It is safe to call again after a failure.
 */
export async function protectOrder(
  orderId: string,
  policyContractId: string,
  onProgress: (progress: Progress) => void,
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
    let early: { owner: string; call: Promise<ProtectionCall> } | undefined;
    const prepare = (owner: string) =>
      prepareCall(orderId, owner, policyContractId);
    // The address of a new wallet is known before the network has it, so the
    // receipt need not wait for that.
    kit.events.once("credentialCreated", ({ credential }) => {
      onProgress("creating");
      const owner = credential.contractId;
      early = { owner, call: prepare(owner) };
      early.call.catch(() => {}); // reported below, after the wallet's result
    });
    onProgress("wallet");
    const owner = await openWallet(kit);
    const call = await (early?.owner === owner ? early.call : prepare(owner));
    onProgress("approval");
    const approved = await kit.signAuthEntry(call.approval, {
      contextRuleIds: [PASSKEY_RULE],
      expiration: call.latestLedger + SIGNATURE_LEDGERS,
    });
    onProgress("sending");
    const wallet = kit.credentialId && (await savedWallet(kit.credentialId));
    return await send(call.func, approved, wallet || undefined);
  } catch (error) {
    if (wasCancelled(error)) {
      throw new ShopperError(
        "Your device did not confirm the passkey, so nothing was protected.",
      );
    }
    throw error;
  }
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
  const policies = new Policies({ ...NETWORK, contractId: policyContractId });
  const { built, simulation, simulationData } =
    await policies.create_policy(signed);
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
