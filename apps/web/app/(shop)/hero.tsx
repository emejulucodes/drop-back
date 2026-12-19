"use client";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { Icon } from "../ui/icons.tsx";
import styles from "./home.module.css";

/** The opening scene. The visitor can dim the room; the lamp stays lit. */
export function Hero({
  day,
  night,
  price,
}: {
  day: ReactNode;
  night: ReactNode;
  price: string;
}) {
  const [dark, setDark] = useState(false);
  return (
    <section className={`${styles.hero} ${dark ? styles.dark : ""}`}>
      {day}
      <div className={styles.night}>{night}</div>
      <div className={styles.heroText}>
        <h1>
          Good light
          <br />
          changes a room.
        </h1>
        <p>The Moonrise lamp. Warm, round and {price}.</p>
        <div className={styles.heroActions}>
          <Link className={styles.heroBuy} href="/products/globe">
            See the lamp
          </Link>
          <button
            aria-pressed={dark}
            className={styles.switch}
            onClick={() => setDark(!dark)}
            type="button"
          >
            <Icon name={dark ? "sun" : "moon"} size={20} />
            {dark ? "Let the day in" : "Dim the room"}
          </button>
        </div>
      </div>
    </section>
  );
}
