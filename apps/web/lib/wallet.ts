// The shopper's passkey wallet. Runs in the browser only.
import { Client as Policies } from "@dropback/bindings/policy";
import { Networks } from "@stellar/stellar-sdk";
import {
  IndexedDBStorage,
  SmartAccountKit,
  type TransactionResult,
} from "smart-account-kit";
import type { SignedReceipt } from "./store.ts";
import { WALLET_WASM_HASH, WEBAUTHN_VERIFIER } from "./wallet-config.ts";

const NETWORK = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: Networks.TESTNET,
};

export type Progress = "wallet" | "receipt" | "approval";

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
    relayerUrl: `${location.origin}/api/relay`,
    rpName: "DropBack",
    storage: new IndexedDBStorage(),
    // It finds wallets made in other browsers. Orders belong to one browser.
    indexerUrl: false,
  });
  try {
    onProgress("wallet");
    const owner = await openWallet(kit);
    onProgress("receipt");
    const signed = await requestReceipt(orderId, owner);
    onProgress("approval");
    const policies = new Policies({ ...NETWORK, contractId: policyContractId });
    const call = await policies.create_policy(signed);
    return succeeded(await kit.signAndSubmit(call));
  } catch (error) {
    if (wasCancelled(error)) {
      throw new ShopperError(
        "Your device did not confirm the passkey, so nothing was protected.",
      );
    }
    throw error;
  }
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
  });
  succeeded(wallet.submitResult);
  return wallet.contractId;
}

const REFUSALS: Record<string, string> = {
  order_not_found: "This order does not belong to this browser.",
  price_already_lower:
    "The price has already dropped, so this order can no longer be protected.",
  protection_limit: "Each visitor can protect 3 purchases in this demo.",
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
