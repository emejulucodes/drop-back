"use client";
import { useEffect, useState } from "react";
import styles from "./clock.module.css";

/** Puts real hands on the photo of the alarm clock. They show the visitor's own time. */
export function ClockHands() {
  const [now, setNow] = useState<Date>();
  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), 1_000);
    return () => clearInterval(timer);
  }, []);
  // The server does not know the visitor's time.
  const seconds = now
    ? now.getHours() * 3_600 + now.getMinutes() * 60 + now.getSeconds()
    : 36_600;
  const turn = (perTurn: number) => ({
    transform: `rotate(${(seconds / perTurn) * 360}deg)`,
  });
  return (
    <svg
      aria-hidden="true"
      className={styles.hands}
      viewBox="-100 -100 200 200"
    >
      <path d="M-3.500 12 -2.500-48h5L3.500 12Z" style={turn(43_200)} />
      <path d="M-2.500 14-1.500-72h3L2.500 14Z" style={turn(3_600)} />
      <path className={styles.second} d="M-.7 20V-78H.7V20Z" style={turn(60)} />
      <circle r="5" />
    </svg>
  );
}
