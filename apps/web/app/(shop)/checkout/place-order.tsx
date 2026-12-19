"use client";
import { useEffect, useState } from "react";
import styles from "../shop.module.css";

/** Takes one press only, so that a double click cannot order twice. */
export function PlaceOrder() {
  const [sent, setSent] = useState(false);
  useEffect(() => {
    // The browser may show this page again, as it was, after "back".
    const reset = () => setSent(false);
    addEventListener("pageshow", reset);
    return () => removeEventListener("pageshow", reset);
  }, []);
  return (
    <button
      aria-disabled={sent}
      className={styles.button}
      onClick={(event) => {
        if (sent) event.preventDefault();
        else setSent(true);
      }}
      type="submit"
    >
      {sent ? "Placing your order…" : "Place order"}
    </button>
  );
}
