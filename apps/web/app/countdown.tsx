"use client";
import { useEffect, useState } from "react";

/**
 * Counts down from what the server says is left, so a wrong clock on the
 * visitor's device does not matter. Each refresh of the page corrects it.
 */
export function Countdown({ seconds }: { seconds: number }) {
  const [left, setLeft] = useState(seconds);
  useEffect(() => {
    const started = performance.now();
    const update = () =>
      setLeft(seconds - Math.floor((performance.now() - started) / 1_000));
    update();
    const timer = setInterval(update, 1_000);
    return () => clearInterval(timer);
  }, [seconds]);
  return (
    <span role="timer">
      {left > 0
        ? `${left} seconds until the price can be read again`
        : "over; the next reading can come at any moment"}
    </span>
  );
}
