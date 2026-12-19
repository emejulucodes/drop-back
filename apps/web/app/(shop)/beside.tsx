import Image from "next/image";
import type { ReactNode } from "react";
import styles from "./shop.module.css";

/** A short message next to a photograph that fills the other half. */
export function Beside({ children }: { children: ReactNode }) {
  return (
    <div className={styles.beside}>
      <div className={styles.besidePhoto}>
        <Image
          alt=""
          fill
          preload
          sizes="(min-width: 900px) 50vw, 100vw"
          src="/products/desk.jpg"
        />
      </div>
      <div className={styles.empty}>{children}</div>
    </div>
  );
}
