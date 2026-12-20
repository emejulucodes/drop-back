"use client";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import styles from "../../shop.module.css";

/**
 * Keeps the name, the price and "Buy now" in reach once the page's own button
 * has scrolled out of view.
 */
export function BuyBar({
  href,
  name,
  photo,
  price,
  watch,
}: {
  href: string;
  name: string;
  photo: ReactNode;
  price: ReactNode;
  /** The id of the element whose leaving shows the bar. */
  watch: string;
}) {
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const target = document.getElementById(watch);
    if (!target) return;
    // The sticky header covers the top of the page, so what is behind it
    // counts as gone.
    const seen = new IntersectionObserver(
      ([entry]) =>
        setShown(
          entry !== undefined &&
            !entry.isIntersecting &&
            entry.boundingClientRect.top < 100,
        ),
      { rootMargin: "-100px 0px 0px 0px" },
    );
    seen.observe(target);
    return () => seen.disconnect();
  }, [watch]);
  return (
    <div aria-hidden={!shown} className={styles.buyBar} inert={!shown}>
      <span className={styles.buyBarPhoto}>{photo}</span>
      <span className={styles.buyBarName}>
        <strong>{name}</strong>
        <span>{price}</span>
      </span>
      <Link className={styles.button} href={href}>
        Buy now
      </Link>
    </div>
  );
}
