"use client";
import { type ReactNode, useRef, useState } from "react";
import styles from "../../shop.module.css";

/** Photos side by side. Swipe, scroll or use the dots. */
export function Gallery({
  background,
  children,
}: {
  background: string;
  children: ReactNode[];
}) {
  const slides = useRef<HTMLUListElement>(null);
  const [shown, setShown] = useState(0);
  const show = (index: number) => {
    const list = slides.current;
    list?.scrollTo({ left: index * list.clientWidth, behavior: "smooth" });
  };
  return (
    <div className={styles.gallery} style={{ backgroundColor: background }}>
      <ul
        className={styles.slides}
        onScroll={({ currentTarget: { clientWidth, scrollLeft } }) =>
          setShown(Math.round(scrollLeft / clientWidth))
        }
        ref={slides}
        style={{ margin: 0, padding: 0, listStyle: "none" }}
      >
        {children.map((child, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: the photos never change places
          <li className={styles.slide} key={index}>
            {child}
          </li>
        ))}
      </ul>
      {children.length > 1 && (
        <div className={styles.dots}>
          {children.map((_, index) => (
            <button
              aria-current={index === shown ? "true" : undefined}
              aria-label={`Photo ${index + 1} of ${children.length}`}
              // biome-ignore lint/suspicious/noArrayIndexKey: the photos never change places
              key={index}
              onClick={() => show(index)}
              type="button"
            />
          ))}
        </div>
      )}
    </div>
  );
}
