import Link from "next/link";
import type { ReactNode } from "react";
import { formatUsd } from "../../lib/format.ts";
import type { Offer } from "../../lib/shop/store.ts";
import { Picture } from "./picture.tsx";
import styles from "./shop.module.css";

export function Price({
  offer,
}: {
  offer: Pick<Offer, "priceCents" | "product">;
}) {
  const { priceCents: now, product } = offer;
  return (
    <span className={styles.amount}>
      {formatUsd(now)}
      {now < product.priceCents && (
        <s>
          <span className="spoken">Before: </span>
          {formatUsd(product.priceCents)}
        </s>
      )}
    </span>
  );
}

export function Card({ offer }: { offer: Offer }) {
  const { product } = offer;
  const sizes = "(min-width: 1100px) 25vw, (min-width: 700px) 33vw, 50vw";
  return (
    <Link className={styles.card} href={`/products/${product.id}`}>
      <span
        className={styles.cardPhoto}
        style={{ backgroundColor: product.tone }}
      >
        <Picture alt="" product={product} sizes={sizes} />
        {product.photos[1] && (
          <span className={styles.second}>
            <Picture
              alt=""
              photo={product.photos[1]}
              product={product}
              sizes={sizes}
            />
          </span>
        )}
      </span>
      <span className={styles.cardBrand}>{product.brand}</span>
      <span className={styles.cardName}>{product.name}</span>
      <Price offer={offer} />
      {offer.stock === 0 && <span className={styles.gone}>Sold out</span>}
    </Link>
  );
}

export function Suggested({
  not,
  offers,
  title,
}: {
  not: string[];
  offers: Offer[];
  title: string;
}) {
  const others = offers.filter(
    ({ product, stock }) => stock > 0 && !not.includes(product.id),
  );
  const small = others.filter(({ priceCents }) => priceCents < 1_000);
  return (
    <section className={styles.suggested}>
      <h2>{title}</h2>
      <Cards offers={(small.length >= 4 ? small : others).slice(0, 4)} />
    </section>
  );
}

export function Cards({
  children,
  offers,
}: {
  children?: ReactNode;
  offers: Offer[];
}) {
  return (
    <ul className={styles.cards}>
      {offers.map((offer) => (
        <li key={offer.product.id}>
          <Card offer={offer} />
        </li>
      ))}
      {children}
    </ul>
  );
}
