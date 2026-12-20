import type { Metadata } from "next";
import { getImageProps } from "next/image";
import Link from "next/link";
import { formatUsd } from "../../lib/format.ts";
import { visit } from "../../lib/page.ts";
import { CATEGORIES } from "../../lib/shop/catalogue.ts";
import type { Offer } from "../../lib/shop/store.ts";
import { PriceExample } from "../ui/example.tsx";
import { Icon } from "../ui/icons.tsx";
import { Cards } from "./card.tsx";
import { Hero } from "./hero.tsx";
import styles from "./home.module.css";
import { Picture } from "./picture.tsx";

export const metadata: Metadata = {
  title: { absolute: "Halfwatt: light, sound and power for your desk" },
};

/** The large pictures, in order. Each has its own place in the style sheet. */
const TILES = [
  "headphones",
  "mouse",
  "clock",
  "speaker",
  "microphone",
  "plant",
  "lamp",
] as const;

export default async function HomePage() {
  const { store, sessionId } = await visit();
  const offers = await store.offers(sessionId);
  const find = (id: string) => offers.find(({ product }) => product.id === id);
  const lamp = find("globe");
  const small = offers
    .filter(({ priceCents }) => priceCents < 1_000)
    .slice(0, 4);
  return (
    <>
      <Hero
        day={<Scene name="" />}
        night={<Scene name="-night" />}
        price={formatUsd(lamp?.priceCents ?? 0)}
      />
      <nav aria-label="Departments" className={styles.departments}>
        {CATEGORIES.map(({ icon, id, line, name }) => (
          <Link href={`/shop?category=${id}`} key={id}>
            <Icon name={icon} size={28} />
            <span>
              <strong>{name}</strong>
              {line}
            </span>
          </Link>
        ))}
      </nav>
      <section aria-label="Chosen products" className={styles.tiles}>
        {TILES.map((id) => {
          const offer = find(id);
          return offer && <Tile key={id} offer={offer} />;
        })}
      </section>
      <section className={styles.promise}>
        <div>
          <h2>Cheaper next week? You get the difference.</h2>
          <p>
            Prices move. With DropBack, a price that falls after you buy is good
            news: the money comes back to you on its own. Move the price and
            see.
          </p>
          <Link className={styles.promiseLink} href="/dropback">
            How price protection works
            <Icon name="arrow" size={20} />
          </Link>
        </div>
        <PriceExample />
      </section>
      <section className={styles.small}>
        <div className={styles.heading}>
          <h2>Small things, under $10.</h2>
          <Link href="/shop?sort=price">
            Everything, cheapest first
            <Icon name="arrow" size={20} />
          </Link>
        </div>
        <Cards offers={small} />
      </section>
    </>
  );
}

/** Another picture for phones, where the screen is tall. */
function Scene({ name }: { name: "" | "-night" }) {
  const common = {
    alt: name
      ? ""
      : "A round lamp glowing above a wooden stool, in front of a yellow wall",
    sizes: "100vw",
  };
  const wide = getImageProps({
    ...common,
    height: 1_600,
    src: `/products/hero-wide${name}.jpg`,
    width: 3_000,
  }).props;
  const tall = getImageProps({
    ...common,
    height: 2_800,
    src: `/products/globe-stool${name}.jpg`,
    width: 2_000,
  }).props;
  return (
    <picture>
      <source
        media="(min-width: 800px)"
        sizes={wide.sizes}
        srcSet={wide.srcSet}
      />
      <img
        {...tall}
        alt={common.alt}
        fetchPriority={name ? "low" : "high"}
        loading="eager"
      />
    </picture>
  );
}

function Tile({ offer }: { offer: Offer }) {
  const { priceCents, product } = offer;
  return (
    <Link
      className={`${styles.tile} ${styles[product.id]} ${product.dark ? styles.onDark : ""}`}
      href={`/products/${product.id}`}
      style={{ backgroundColor: product.tone }}
    >
      <span className={styles.tilePhoto}>
        <Picture
          alt=""
          product={product}
          sizes="(min-width: 900px) 66vw, 100vw"
        />
      </span>
      <span className={styles.tileText}>
        <strong>{product.headline}</strong>
        <span>
          {product.name}, {formatUsd(priceCents)}
        </span>
      </span>
    </Link>
  );
}
