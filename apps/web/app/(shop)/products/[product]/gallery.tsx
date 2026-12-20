"use client";
import { type ReactNode, useRef, useState } from "react";
import styles from "../../shop.module.css";

/** The product's photos: swiped on a phone, chosen by thumbnail on a computer. */
export function Gallery({
  background,
  children,
  thumbs = [],
}: {
  background: string;
  children: ReactNode[];
  thumbs?: ReactNode[];
}) {
  const slides = useRef<HTMLUListElement>(null);
  const [shown, setShown] = useState(0);
  const show = (index: number) => {
    const list = slides.current;
    list?.scrollTo({ left: index * list.clientWidth, behavior: "smooth" });
  };
  const many = children.length > 1;
  return (
    <div
      className={`${styles.gallery} ${thumbs.length > 0 ? styles.withThumbs : ""}`}
    >
      <div className={styles.stage} style={{ backgroundColor: background }}>
        <ul
          className={styles.slides}
          onScroll={({ currentTarget: { clientWidth, scrollLeft } }) =>
            setShown(Math.round(scrollLeft / clientWidth))
          }
          ref={slides}
        >
          {children.map((child, index) => (
            // biome-ignore lint/suspicious/noArrayIndexKey: the photos never change places
            <li className={styles.slide} key={index}>
              {child}
            </li>
          ))}
        </ul>
        {many && (
          <>
            <p aria-hidden="true" className={styles.counter}>
              {shown + 1} / {children.length}
            </p>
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
          </>
        )}
      </div>
      {many && thumbs.length > 0 && (
        <div className={styles.thumbs}>
          {thumbs.map((thumb, index) => (
            <button
              aria-current={index === shown ? "true" : undefined}
              aria-label={`Show photo ${index + 1} of ${children.length}`}
              // biome-ignore lint/suspicious/noArrayIndexKey: the photos never change places
              key={index}
              onClick={() => show(index)}
              style={{ backgroundColor: background }}
              type="button"
            >
              {thumb}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
