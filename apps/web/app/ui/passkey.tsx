"use client";
import { useState } from "react";
import { formatUsdc } from "../../lib/format.ts";
import type { ShopperWallet } from "../../lib/shopper-wallet.ts";
import { type SignInResult, signIn } from "../../lib/sign-in.ts";
import { Icon } from "./icons.tsx";
import styles from "./passkey.module.css";

const MESSAGES: Record<Exclude<SignInResult, "done">, string> = {
  cancelled:
    "Your device did not confirm a passkey. If you have never paid here on it, there is none yet.",
  unknown:
    "This passkey has not paid for anything here, so there are no orders to open.",
  failed: "We could not sign you in. Please try again in a minute.",
};

/** Opens the orders and protections of somebody who has been here before. */
export function SignIn({ className }: { className?: string }) {
  const [isBusy, setIsBusy] = useState(false);
  const [message, setMessage] = useState<string>();

  async function press() {
    setIsBusy(true);
    setMessage(undefined);
    const result = await signIn().catch((error) => {
      console.error(error);
      return "failed" as const;
    });
    if (result === "done") {
      // Everything on the page may change now, the bag in the header too.
      location.reload();
      return;
    }
    setMessage(MESSAGES[result]);
    setIsBusy(false);
  }

  return (
    <div className={styles.signIn}>
      <button
        className={className}
        data-sign-in
        disabled={isBusy}
        onClick={press}
        type="button"
      >
        <Icon name="passkey" size={20} />
        {isBusy ? "Opening…" : "Sign in with your passkey"}
      </button>
      {message && <p role="alert">{message}</p>}
    </div>
  );
}

/** The visitor's wallet, and whether they could come back to these orders. */
export function Saved({ wallet }: { wallet?: ShopperWallet }) {
  if (!wallet) {
    return (
      <div className={styles.saved}>
        <p>
          Only this browser can open these orders. Pay for or protect one with
          your passkey, and it opens them on any device that has it.
        </p>
        <SignIn className={styles.quiet} />
      </div>
    );
  }
  return (
    <div className={styles.saved}>
      <p>
        <Icon name="wallet" size={20} />
        {wallet.stroops === undefined
          ? " We cannot reach the network to read your wallet. Your money is safe."
          : ` Your wallet holds $${formatUsdc(wallet.stroops)} of test money.`}
      </p>
      <p>
        <Icon name="check" size={20} /> Your passkey opens these orders, also if
        you clear your cookies.
      </p>
      <form action="/api/passkey/sign-out" method="post">
        <button className={styles.quiet} type="submit">
          Sign out
        </button>
      </form>
    </div>
  );
}
