"use client";
import { useState } from "react";
import { formatUsd } from "../../../lib/format.ts";
import { ShopperError } from "../../../lib/shopper-error.ts";
import { type Progress, payForProducts } from "../../../lib/wallet.ts";
import { Icon } from "../../ui/icons.tsx";
import styles from "../shop.module.css";

const PROGRESS: Record<Progress, string> = {
  wallet: "Opening your wallet. Your device may ask you to confirm.",
  creating:
    "Creating your wallet and adding your test money. This takes about 10 seconds.",
  approval: "Confirm the payment with your fingerprint, face or screen lock.",
  sending: "Paying. This takes about 10 seconds.",
};

/** The button that pays. Nothing is ordered before the network confirms it. */
export function Pay({
  products,
  totalCents,
}: {
  products: string[];
  totalCents: number;
}) {
  const [progress, setProgress] = useState<Progress>();
  const [error, setError] = useState<string>();

  async function pay() {
    setError(undefined);
    setProgress("wallet");
    try {
      const page = await payForProducts(products, totalCents, setProgress);
      // Not a soft navigation: the bag and the session may have changed.
      location.assign(page);
    } catch (failure) {
      console.error(failure);
      setError(
        failure instanceof ShopperError
          ? failure.message
          : "We lost the connection on the way. Please press the button again: it first checks whether you have already paid, so you cannot pay twice.",
      );
      setProgress(undefined);
    }
  }

  return (
    <>
      <button
        className={styles.button}
        data-pay
        disabled={progress !== undefined}
        onClick={pay}
        type="button"
      >
        {!progress && <Icon name="passkey" size={20} />}
        {progress ? "Paying…" : `Pay ${formatUsd(totalCents)}`}
      </button>
      {error && (
        <p className={styles.payError} role="alert">
          {error}
        </p>
      )}
      <p className={styles.summaryNote} role="status">
        {progress
          ? PROGRESS[progress]
          : "You confirm with your fingerprint, face or screen lock. This is test money with no value."}
      </p>
    </>
  );
}
