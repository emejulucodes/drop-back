"use client";
import { useState } from "react";
import { formatUsd } from "../../lib/format.ts";
import { CAP_PERCENT, capCents, payoutCents } from "../../lib/rules.ts";
import { Amount } from "./amount.tsx";
import styles from "./example.module.css";

const NAME = "Skerry 60 keyboard";
const PAID = 12_000;

/** A shelf label whose price the visitor can move, with the real rules. */
export function PriceExample() {
  const [price, setPrice] = useState(9_500);
  const payout = payoutCents(PAID, price);
  const capped = PAID - price > capCents(PAID);
  let note = "Move the price down to see what you would get.";
  if (payout > 0) note = `You paid ${formatUsd(PAID)}. The price fell by this.`;
  if (capped) {
    note = `This is the most we pay: ${CAP_PERCENT}% of what you paid.`;
  }
  return (
    <div className={styles.example}>
      <div className={styles.label}>
        <p className={styles.top}>
          <span>{NAME}</span>
          {price < PAID && <s>{formatUsd(PAID)}</s>}
        </p>
        <div className={styles.face}>
          <span>{price < PAID ? "Price now" : "You paid"}</span>
          <Amount cents={price} />
        </div>
        <output
          className={`${styles.payout} ${payout > 0 ? styles.some : ""}`}
          htmlFor="example-price"
        >
          <span>You get back</span>
          <strong>{formatUsd(payout)}</strong>
        </output>
      </div>
      <label className={styles.control}>
        <span>Price in the shop after you bought it</span>
        <input
          aria-valuetext={formatUsd(price)}
          id="example-price"
          max={PAID}
          min={6_000}
          onChange={({ target }) => setPrice(Number(target.value))}
          step={100}
          type="range"
          value={price}
        />
      </label>
      <p className={styles.note}>
        {note} <span>This is an example, with our real rules.</span>
      </p>
    </div>
  );
}
