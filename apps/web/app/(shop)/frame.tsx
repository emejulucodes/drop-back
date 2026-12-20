import Link from "next/link";
import type { ReactNode } from "react";
import { visitorBag } from "../../lib/page.ts";
import { CATEGORIES } from "../../lib/shop/catalogue.ts";
import { Icon } from "../ui/icons.tsx";
import { HeaderSearch } from "./header-search.tsx";
import { Menu } from "./menu.tsx";
import styles from "./shop.module.css";

/** Halfwatt, the demo shop, around a page. DropBack has its own frame. */
export async function ShopFrame({ children }: { children: ReactNode }) {
  const count = (await visitorBag()).length;
  const links = [
    { href: "/shop", name: "Everything" },
    ...CATEGORIES.map(({ id, name }) => ({
      href: `/shop?category=${id}`,
      name,
    })),
    { href: "/dropback", name: "Price protection" },
  ];
  return (
    <div className={styles.shop}>
      <a className="skip" href="#content">
        Skip to the page
      </a>
      <header className={styles.header}>
        <div className={styles.bar}>
          <Link className={styles.logo} href="/">
            <span aria-hidden="true" className={styles.mark} />
            halfwatt
          </Link>
          <nav aria-label="Shop" className={styles.links}>
            {links.map(({ href, name }) => (
              <Link href={href} key={href}>
                {name}
              </Link>
            ))}
          </nav>
          <div className={styles.tools}>
            <HeaderSearch />
            <Link className={styles.tool} href="/orders">
              <Icon name="receipt" />
              <span className="spoken">My orders</span>
            </Link>
            <Link className={styles.tool} href="/bag">
              <Icon name="bag" />
              <span className="spoken">
                Bag, {count} {count === 1 ? "item" : "items"}
              </span>
              {count > 0 && (
                <span aria-hidden="true" className={styles.count} key={count}>
                  {count}
                </span>
              )}
            </Link>
            <Menu links={[...links, { href: "/orders", name: "My orders" }]} />
          </div>
        </div>
      </header>
      <main id="content">{children}</main>
      <footer className={styles.footer}>
        <div className={styles.footerGrid}>
          <div>
            <Link className={styles.logo} href="/">
              <span aria-hidden="true" className={styles.mark} />
              halfwatt
            </Link>
            <p className={styles.footerNote}>
              Halfwatt is a demonstration shop for DropBack. Its products and
              brands are invented, you pay with test money that has no value,
              and nothing is delivered.
            </p>
          </div>
          <nav aria-label="Departments">
            <h2>Shop</h2>
            {links.slice(0, -1).map(({ href, name }) => (
              <Link href={href} key={href}>
                {name}
              </Link>
            ))}
          </nav>
          <nav aria-label="Your purchases">
            <h2>Your purchases</h2>
            <Link href="/bag">Bag</Link>
            <Link href="/orders">My orders</Link>
            <Link href="/protections">My protections</Link>
            <Link href="/admin">Shop owner</Link>
          </nav>
          <nav aria-label="DropBack">
            <h2>Price protection</h2>
            <Link href="/dropback">How it works</Link>
            <Link href="/rules">Rules and limits</Link>
            <Link href="/pool">The pool</Link>
            <Link href="/help">Help</Link>
            <Link href="/status">Status</Link>
            <Link href="/privacy">Privacy</Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
