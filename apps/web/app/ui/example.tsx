"use client";
import { useState } from "react";
import { formatUsd } from "../../lib/format.ts";
import {
  CAP_PERCENT,
  capCents,
  MOST_FALL,
  payoutCents,
} from "../../lib/shop/rules.ts";
import { Curve } from "./curve.tsx";
import styles from "./example.module.css";

const PAID = 12_000;

/** The curve with a price that the visitor moves, and the real rules. */
export function PriceExample() {
  const [price, setPrice] = useState(9_500);
  const back = payoutCents(PAID, price);
  const capped = PAID - price > capCents(PAID);
  return (
    <div className={styles.example}>
      <Curve
        amount={formatUsd(back).replace(".00", "")}
        gap="paid"
        nowCents={price}
        paidCents={PAID}
        words={capped ? `our limit: ${CAP_PERCENT}%` : "back to you"}
      />
      <div className={styles.control}>
        <label>
          <span>Move the price</span>
          <input
            aria-valuetext={`${formatUsd(price)}. You get ${formatUsd(back)} back.`}
            max={PAID}
            min={PAID * (1 - MOST_FALL)}
            onChange={({ target }) => setPrice(Number(target.value))}
            step={100}
            type="range"
            value={price}
          />
        </label>
        <p>An example, with our real rules.</p>
      </div>
    </div>
  );
}
