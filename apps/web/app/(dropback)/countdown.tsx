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
  return <span role="timer">{left > 0 ? words(left) : "any moment now"}</span>;
}

function words(seconds: number): string {
  if (seconds < 120) return `in ${seconds} seconds`;
  if (seconds < 7_200) return `in ${Math.ceil(seconds / 60)} minutes`;
  return `in ${Math.ceil(seconds / 3_600)} hours`;
}
