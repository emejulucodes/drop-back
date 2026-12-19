import Image from "next/image";
import type { Photo, Product } from "../../lib/catalogue.ts";
import { ClockHands } from "./clock.tsx";
import styles from "./shop.module.css";

/** A product photo that fills its box. The clock shows the right time. */
export function Picture({
  alt,
  first = false,
  photo,
  product,
  sizes,
}: {
  /** Empty when the name is written beside it. */
  alt?: string;
  /** Load it before everything else. */
  first?: boolean;
  photo?: Photo;
  product: Product;
  sizes: string;
}) {
  const shown = photo ?? product.photos[0];
  if (!shown) return null;
  const image = (
    <Image
      alt={alt ?? shown.alt}
      fill
      preload={first}
      sizes={sizes}
      src={shown.src}
      style={{ objectPosition: shown.focus }}
    />
  );
  if (product.id !== "clock") return image;
  return (
    <span className={styles.clock}>
      {image}
      <ClockHands />
    </span>
  );
}
