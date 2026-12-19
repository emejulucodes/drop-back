import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "../ui/icons.tsx";
import styles from "./dropback.module.css";

const LINKS = [
  { href: "/protections", name: "My protections" },
  { href: "/pool", name: "The pool" },
  { href: "/help", name: "Help" },
];

/** The protection service. The shop has its own frame. */
export default function DropBackLayout({ children }: { children: ReactNode }) {
  return (
    <div className={styles.site}>
      <a className="skip" href="#content">
        Skip to the page
      </a>
      <header className={styles.header}>
        <Link className={styles.logo} href="/dropback">
          DropBack
        </Link>
        <nav aria-label="DropBack" className={styles.links}>
          {LINKS.map(({ href, name }) => (
            <Link href={href} key={href}>
              {name}
            </Link>
          ))}
        </nav>
        <Link className={styles.toShop} href="/">
          <Icon name="bag" size={20} /> Halfwatt shop
        </Link>
      </header>
      <main id="content">{children}</main>
      <footer className={styles.footer}>
        <div>
          <Link className={styles.logo} href="/dropback">
            DropBack
          </Link>
          <p>
            Price protection for shops, running on the Stellar test network. All
            money here is test money and has no value.
          </p>
        </div>
        <nav aria-label="More about DropBack">
          <Link href="/dropback">How it works</Link>
          <Link href="/rules">Rules and limits</Link>
          <Link href="/pool">The pool</Link>
          <Link href="/protections">My protections</Link>
          <Link href="/help">Help</Link>
          <Link href="/privacy">Privacy</Link>
        </nav>
      </footer>
    </div>
  );
}
