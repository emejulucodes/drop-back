"use client";
import { useState } from "react";
import { formatUsdc } from "../../lib/format.ts";
import { Declined, signInWithOwnWallet } from "../../lib/wallet/own-wallet.ts";
import { ShopperError } from "../../lib/wallet/shopper-error.ts";
import { type SignInResult, signIn } from "../../lib/wallet/sign-in.ts";
import {
  isOwnWallet,
  type ShopperWallet,
} from "../../lib/wallet/wallet-kind.ts";
import { Icon } from "./icons.tsx";
import { MoreMoney } from "./more-money.tsx";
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

  async function pressOwn() {
    setIsBusy(true);
    setMessage(undefined);
    try {
      if (await signInWithOwnWallet()) {
        location.reload();
        return;
      }
      setMessage(
        "This wallet has not paid for anything here, so there are no orders to open.",
      );
    } catch (error) {
      console.error(error);
      setMessage(ownWalletProblem(error));
    }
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
      <button
        className={styles.quiet}
        data-sign-in-own
        disabled={isBusy}
        onClick={pressOwn}
        type="button"
      >
        Sign in with my own Stellar wallet
      </button>
      {message && <p role="alert">{message}</p>}
    </div>
  );
}

function ownWalletProblem(error: unknown): string {
  if (error instanceof Declined) return "You said no in your wallet.";
  return error instanceof ShopperError ? error.message : MESSAGES.failed;
}

/** The visitor's wallet, and whether they could come back to these orders. */
export function Saved({ wallet }: { wallet?: ShopperWallet }) {
  if (!wallet) {
    return (
      <div className={styles.saved}>
        <p>
          Only this browser can open these orders. Pay for or protect one with
          your passkey or your own Stellar wallet, and it opens them on any
          device that has it.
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
        <MoreMoney className={styles.quiet} />
      </p>
      <p>
        <Icon name="check" size={20} />{" "}
        {isOwnWallet(wallet) ? "Your Stellar wallet" : "Your passkey"} opens
        these orders, also if you clear your cookies.
      </p>
      <form action="/api/passkey/sign-out" method="post">
        <button className={styles.quiet} type="submit">
          Sign out
        </button>
      </form>
    </div>
  );
}
