"use client";

import { useState } from "react";
import {
  type Progress,
  protectOrder,
  ShopperError,
} from "../../../../lib/wallet.ts";
import { AutoRefresh } from "../../../auto-refresh.tsx";
import { ExplorerLink } from "../../../explorer-link.tsx";

const PROGRESS: Record<Progress, string> = {
  wallet: "Opening your wallet. Your device may ask you to create a passkey.",
  creating: "Creating your wallet on the network. This takes about 10 seconds.",
  approval: "Confirm the protection with your passkey.",
  sending:
    "Recording your protection on the network. This takes about 10 seconds.",
};

/** The button that protects an order, and what happens after it is pressed. */
export function Protect({
  orderId,
  policyContractId,
}: {
  orderId: string;
  policyContractId: string;
}) {
  const [progress, setProgress] = useState<Progress>();
  const [error, setError] = useState<string>();
  const [hash, setHash] = useState<string>();

  async function protect() {
    setError(undefined);
    try {
      setHash(await protectOrder(orderId, policyContractId, setProgress));
    } catch (failure) {
      console.error(failure);
      setError(
        failure instanceof ShopperError
          ? failure.message
          : "Something went wrong and the purchase is not protected.",
      );
    } finally {
      setProgress(undefined);
    }
  }

  if (hash) {
    return (
      <p role="status">
        {/* Until the page has read the protection from the network. */}
        <AutoRefresh seconds={2} />
        This purchase is protected. <ExplorerLink id={hash} />
      </p>
    );
  }
  return (
    <>
      <button
        className="button"
        type="button"
        onClick={protect}
        disabled={progress !== undefined}
      >
        {error ? "Try again" : "Protect this purchase"}
      </button>
      <p className="muted" role="status" style={{ marginTop: 8 }}>
        {progress
          ? PROGRESS[progress]
          : "You confirm with your fingerprint, face or screen lock. There is no seed phrase, and the store pays the network fee."}
      </p>
      {error && <p role="alert">{error}</p>}
    </>
  );
}
