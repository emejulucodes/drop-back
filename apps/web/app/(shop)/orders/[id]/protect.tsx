"use client";
import { useState } from "react";
import { ShopperError } from "../../../../lib/wallet/shopper-error.ts";
import {
  type Progress,
  protectOrder,
  type WalletKind,
} from "../../../../lib/wallet/wallet.ts";
import { AutoRefresh } from "../../../auto-refresh.tsx";
import { ExplorerLink } from "../../../explorer-link.tsx";
import { Icon } from "../../../ui/icons.tsx";
import styles from "./cover.module.css";

/** What the shopper reads, and how far along the bar is. */
const PROGRESS: Record<Progress, [string, number]> = {
  wallet: ["Opening your wallet. Your device may ask you to confirm.", 10],
  creating: ["Creating your wallet. This takes about 10 seconds.", 35],
  enabling: ["Accept the test money in your wallet. Needed once.", 35],
  approval: ["Confirm on your device or in your wallet.", 60],
  sending: ["Recording your protection. This takes about 10 seconds.", 85],
};

/** The buttons that protect an order, and what happens after that. */
export function Protect({
  kinds,
  orderId,
  policyContractId,
}: {
  /** The wallets to offer. The first one gets the large button. */
  kinds: WalletKind[];
  orderId: string;
  policyContractId: string;
}) {
  const [progress, setProgress] = useState<Progress>();
  const [error, setError] = useState<string>();
  const [hash, setHash] = useState<string>();

  async function protect(kind: WalletKind) {
    setError(undefined);
    setProgress("wallet");
    try {
      setHash(await protectOrder(orderId, policyContractId, kind, setProgress));
    } catch (failure) {
      console.error(failure);
      setError(
        failure instanceof ShopperError
          ? failure.message
          : "Something went wrong on the way. Wait a few seconds: if it worked, this page will say so. If not, try again; nothing can be protected twice.",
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
        <strong>It is protected.</strong> <ExplorerLink id={hash} />
      </p>
    );
  }
  const [words, percent] = progress ? PROGRESS[progress] : [undefined, 0];
  return (
    <>
      {kinds.map((kind, index) => (
        <button
          className={index === 0 ? styles.button : styles.otherWallet}
          data-protect={kind}
          disabled={progress !== undefined}
          key={kind}
          onClick={() => protect(kind)}
          type="button"
        >
          <Icon name={kind === "own" ? "wallet" : "passkey"} />
          {index === 0 && progress && "Protecting…"}
          {index === 0 &&
            !progress &&
            (error ? "Try again" : "Protect this purchase")}
          {index > 0 &&
            (kind === "own"
              ? "Use my own Stellar wallet"
              : "Use my fingerprint or face")}
        </button>
      ))}
      {progress && (
        <div aria-hidden="true" className={styles.progress}>
          <span style={{ width: `${percent}%` }} />
        </div>
      )}
      {error && (
        <>
          {/* In case the network took it and only the answer was lost. */}
          <AutoRefresh seconds={4} />
          <p className={styles.alert} role="alert">
            {error}
          </p>
        </>
      )}
      <p className={styles.limits} role="status">
        {words ?? "Free. The payout goes to the wallet that you confirm with."}
      </p>
    </>
  );
}
