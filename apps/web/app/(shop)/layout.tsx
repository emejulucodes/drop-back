import Link from "next/link";
import type { ReactNode } from "react";
import styles from "./shop.module.css";

/** Halfwatt, the demo shop. DropBack has its own layout. */
export default function ShopLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.shop}>
      <header className={styles.header}>
        <Link className={styles.logo} href="/">
          <span aria-hidden="true" className={styles.mark} />
          halfwatt
        </Link>
        <nav aria-label="Shop">
          <Link href="/">Shop</Link>
          <Link href="/orders">My orders</Link>
        </nav>
      </header>
      <main>{children}</main>
    </div>
  );
}
