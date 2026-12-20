"use client";
import { useState } from "react";
import { formatUsd } from "../../../lib/format.ts";
import { ShopperError } from "../../../lib/wallet/shopper-error.ts";
import {
  type Progress,
  payForProducts,
  type WalletKind,
} from "../../../lib/wallet/wallet.ts";
import { Icon } from "../../ui/icons.tsx";
import styles from "../shop.module.css";

const PROGRESS: Record<Progress, string> = {
  wallet: "Opening your wallet. Your device may ask you to confirm.",
  creating:
    "Creating your wallet and adding your test money. This takes about 10 seconds.",
  enabling:
    "Your wallet asks you to accept the shop's test money. That is needed once.",
  approval: "Confirm the payment on your device or in your wallet.",
  sending: "Paying. This takes about 10 seconds.",
};

/** The button that pays. Nothing is ordered before the network confirms it. */
export function Pay({
  isSecondary = false,
  kinds,
  products,
  totalCents,
}: {
  /** Whether something else on the page has the large button. */
  isSecondary?: boolean;
  /** The wallets to offer. The first one gets the large button. */
  kinds: WalletKind[];
  products: string[];
  totalCents: number;
}) {
  const [progress, setProgress] = useState<Progress>();
  const [error, setError] = useState<string>();

  async function pay(kind: WalletKind) {
    setError(undefined);
    setProgress("wallet");
    try {
      const page = await payForProducts(
        products,
        totalCents,
        kind,
        setProgress,
      );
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
      {kinds.map((kind, index) => (
        <button
          className={
            index === 0 && !isSecondary ? styles.button : styles.otherWallet
          }
          data-pay={kind}
          disabled={progress !== undefined}
          key={kind}
          onClick={() => pay(kind)}
          type="button"
        >
          <Icon name={kind === "own" ? "wallet" : "passkey"} size={20} />
          {progress && index === 0
            ? "Paying…"
            : label(kind, index === 0, totalCents)}
        </button>
      ))}
      {error && (
        <p className={styles.payError} role="alert">
          {error}
        </p>
      )}
      <p className={styles.summaryNote} role="status">
        {progress ? PROGRESS[progress] : "This is test money with no value."}
      </p>
    </>
  );
}

function label(kind: WalletKind, isFirst: boolean, totalCents: number) {
  if (kind === "own") return "Pay with my own Stellar wallet";
  return isFirst
    ? `Pay ${formatUsd(totalCents)}`
    : "Pay with my fingerprint or face";
}
