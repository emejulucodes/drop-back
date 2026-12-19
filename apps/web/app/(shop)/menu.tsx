"use client";
import Link from "next/link";
import { useState } from "react";
import { Icon } from "../ui/icons.tsx";
import styles from "./shop.module.css";

/** The links of the header, on a phone. */
export function Menu({ links }: { links: { href: string; name: string }[] }) {
  const [open, setOpen] = useState(false);
  return (
    <div className={styles.menu}>
      <button
        aria-controls="menu"
        aria-expanded={open}
        className={styles.tool}
        onClick={() => setOpen(!open)}
        onKeyDown={({ key }) => key === "Escape" && setOpen(false)}
        type="button"
      >
        <Icon name={open ? "close" : "menu"} />
        <span className="spoken">{open ? "Close the menu" : "Menu"}</span>
      </button>
      <nav aria-label="Menu" className={styles.sheet} hidden={!open} id="menu">
        {links.map(({ href, name }) => (
          <Link href={href} key={href} onClick={() => setOpen(false)}>
            {name}
            <Icon name="arrow" size={20} />
          </Link>
        ))}
      </nav>
    </div>
  );
}
