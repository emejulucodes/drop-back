"use client";

import { Client as Policies } from "@dropback/bindings/policy";
import { Networks } from "@stellar/stellar-sdk";
import { useState } from "react";
import { IndexedDBStorage, SmartAccountKit } from "smart-account-kit";
import { WALLET_WASM_HASH, WEBAUTHN_VERIFIER } from "../../lib/wallet-config";
import { ExplorerLink } from "../explorer-link";

const NETWORK = {
  rpcUrl: "https://soroban-testnet.stellar.org",
  networkPassphrase: Networks.TESTNET,
};

interface Step {
  name: string;
  seconds: string;
  link?: { kind: "tx" | "contract"; id: string };
}

export function PasskeyTest({
  policyContractId,
}: {
  policyContractId: string;
}) {
  const [steps, setSteps] = useState<Step[]>([]);
  const [status, setStatus] = useState<"ready" | "running" | "passed">("ready");
  const [error, setError] = useState<string>();

  async function run() {
    setSteps([]);
    setError(undefined);
    setStatus("running");
    let started = performance.now();
    const done = (name: string, link?: Step["link"]) => {
      const seconds = ((performance.now() - started) / 1_000).toFixed(1);
      setSteps((before) => [...before, { name, seconds, link }]);
      started = performance.now();
    };
    try {
      const kit = new SmartAccountKit({
        ...NETWORK,
        accountWasmHash: WALLET_WASM_HASH,
        webauthnVerifierAddress: WEBAUTHN_VERIFIER,
        relayerUrl: `${location.origin}/api/relay`,
        rpName: "DropBack",
        storage: new IndexedDBStorage(),
        indexerUrl: false,
      });
      const wallet = await kit.createWallet("DropBack", "DropBack test", {
        autoSubmit: true,
      });
      const created = wallet.submitResult;
      if (!created?.success) {
        throw new Error(`Wallet not created: ${reason(created)}`);
      }
      done("Passkey created and wallet on the network", {
        kind: "tx",
        id: created.hash,
      });

      const signed = await buyAndGetReceipt(wallet.contractId);
      done("Order placed (simulated) and receipt signed by the store");

      const policies = new Policies({
        ...NETWORK,
        contractId: policyContractId,
      });
      const call = await policies.create_policy(signed);
      const protection = await kit.signAndSubmit(call);
      if (!protection.success) {
        throw new Error(`Not protected: ${reason(protection)}`);
      }
      done("Purchase protected, approved with the passkey", {
        kind: "tx",
        id: protection.hash,
      });
      setStatus("passed");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
      setStatus("ready");
    }
  }

  return (
    <div className="card">
      <button
        className="button"
        type="button"
        onClick={run}
        disabled={status === "running"}
      >
        {status === "running" ? "Running…" : "Start the test"}
      </button>
      <ol>
        {steps.map(({ name, seconds, link }) => (
          <li key={name}>
            {name} ({seconds} s) {link && <ExplorerLink {...link} />}
          </li>
        ))}
      </ol>
      {status === "passed" && (
        <p>
          <strong>Passed.</strong> No seed phrase and no XLM were needed. The
          store paid the network fees.
        </p>
      )}
      {error && <p role="alert">Failed: {error}</p>}
    </div>
  );
}

const reason = (
  result: { success: boolean; error?: { message: string } } | undefined,
) => result?.error?.message ?? "no result";

/** Places a SIMULATED order and returns the arguments of `create_policy`. */
async function buyAndGetReceipt(owner: string) {
  const order = await fetch("/api/orders", {
    method: "POST",
    body: new URLSearchParams({ product: "notebook" }),
  });
  if (!order.ok) throw new Error(`The order failed: ${order.status}`);
  const response = await fetch(`/api${new URL(order.url).pathname}/receipt`, {
    method: "POST",
    body: JSON.stringify({ owner }),
  });
  const { receipt, store_signature, error } = await response.json();
  if (!response.ok) throw new Error(`The store refused a receipt: ${error}`);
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
