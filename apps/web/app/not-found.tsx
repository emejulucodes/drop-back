import type { Metadata } from "next";
import Link from "next/link";
import { Beside } from "./(shop)/beside.tsx";
import { ShopFrame } from "./(shop)/frame.tsx";
import styles from "./(shop)/shop.module.css";

export const metadata: Metadata = { title: "Page not found" };

export default function NotFound() {
  return (
    <ShopFrame>
      <Beside>
        <h1>There is nothing on this shelf.</h1>
        <p className={styles.lead}>
          The address may be wrong, or the page may belong to another browser:
          orders open only where they were placed.
        </p>
        <Link className={styles.button} href="/">
          Back to the shop
        </Link>
      </Beside>
    </ShopFrame>
  );
}
