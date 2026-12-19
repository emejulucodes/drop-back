import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./dropback.module.css";

/** The protection service. The shop has its own layout. */
export default function DropBackLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.site}>
      <header className={styles.header}>
        <Link className={styles.logo} href="/protections">
          DropBack
        </Link>
        <nav aria-label="DropBack">
          <Link href="/protections">My protections</Link>
          <Link href="/">Shop</Link>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}
