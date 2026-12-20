"use client";
import { useState } from "react";

const MESSAGES: Record<string, string> = {
  too_soon:
    "This wallet got test money today. You can ask again tomorrow (UTC).",
  none_left:
    "We have given away all of today's test money. Please ask again tomorrow (UTC).",
  pending:
    "The network is slow. The money may still arrive; please look again in a minute.",
  refused:
    "The shop could not send it: it may be out of test money. Please try again later.",
};

/** Asks the shop for more test money. A wallet gets it once a day at most. */
export function MoreMoney({ className }: { className?: string }) {
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  async function ask() {
    setIsBusy(true);
    setMessage(undefined);
    try {
      const response = await fetch("/api/wallet/more", { method: "POST" });
      if (response.ok) {
        location.reload(); // the balance is in several places
        return;
      }
      const { status } = await response.json().catch(() => ({}));
      setMessage(
        MESSAGES[status] ??
          "Something went wrong. Please try again in a minute.",
      );
    } catch {
      setMessage("We lost the connection. Please try again.");
    }
    setIsBusy(false);
  }

  return (
    <>
      <button
        className={className}
        data-more-money
        disabled={isBusy}
        onClick={ask}
        type="button"
      >
        {isBusy
          ? "Sending. This takes about 10 seconds…"
          : "Get more test money"}
      </button>
      {message && <span role="alert">{message}</span>}
    </>
  );
}
