"use client";
import styles from "./dropback.module.css";
import { Message } from "./message.tsx";

export default function DropBackError() {
  return (
    <Message title="We cannot reach the network right now.">
      <p>
        Your protections are safe. They are kept on the Stellar network, not on
        this page. Try again in a minute.
      </p>
      <button
        className={styles.button}
        onClick={() => window.location.reload()}
        type="button"
      >
        Try again
      </button>
    </Message>
  );
}
