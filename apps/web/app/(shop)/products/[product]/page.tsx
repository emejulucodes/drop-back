import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { visit } from "../../../../lib/page.ts";
import { FEW_LEFT } from "../../../../lib/shop/browse.ts";
import { CATEGORIES, findProduct } from "../../../../lib/shop/catalogue.ts";
import { Icon } from "../../../ui/icons.tsx";
import { Cards, Price } from "../../card.tsx";
import { CoverNote } from "../../cover-note.tsx";
import { Picture } from "../../picture.tsx";
import styles from "../../shop.module.css";
import { RecentlyViewed, RememberView } from "../../viewed.tsx";
import { AddToBag } from "./add-to-bag.tsx";
import { Gallery } from "./gallery.tsx";

type Props = { params: Promise<{ product: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const product = findProduct((await params).product);
  if (!product) return {};
  const { description, name, photos } = product;
  const images = photos.slice(0, 1).map(({ src }) => src);
  return { title: name, description, openGraph: { title: name, images } };
}

export default async function ProductPage({ params }: Props) {
  const { bag, sessionId, store } = await visit();
  const offers = await store.offers(sessionId);
  const id = (await params).product;
  const offer = offers.find(({ product }) => product.id === id);
  if (!offer) notFound();
  const { product } = offer;
  const closer = product.photos[product.photos.length - 1];
  const related = [
    ...offers.filter((other) => other.product.category === product.category),
    ...offers.filter((other) => other.product.category !== product.category),
  ].filter((other) => other !== offer);
  return (
    <>
      <div className={styles.product}>
        <Gallery background={product.tone}>
          {product.photos.map((photo, index) => (
            <Picture
              first={index === 0}
              key={photo.src}
              photo={photo}
              product={product}
              sizes="(min-width: 900px) 58vw, 100vw"
            />
          ))}
        </Gallery>
        <div className={styles.buy}>
          <RememberView id={product.id} />
          <nav aria-label="You are here" className={styles.crumbs}>
            <Link href="/shop">Shop</Link>
            <span aria-hidden="true">/</span>
            <Link href={`/shop?category=${product.category}`}>
              {CATEGORIES.find(({ id }) => id === product.category)?.name}
            </Link>
          </nav>
          <p className={styles.brand}>{product.brand}</p>
          <h1>{product.name}</h1>
          <p className={styles.intro}>{product.description}</p>
          <p className={styles.price}>
            <Price offer={offer} />
          </p>
          {offer.stock > 0 ? (
            <div className={styles.actions}>
              <Link className={styles.button} href={`/checkout/${product.id}`}>
                Buy now
              </Link>
              <AddToBag inBag={bag.includes(product.id)} product={product.id} />
            </div>
          ) : (
            <p className={styles.soldOut}>
              <strong>Sold out.</strong>{" "}
              <Link href={`/shop?category=${product.category}`}>
                See what else we have
              </Link>
            </p>
          )}
          {offer.stock > 0 && offer.stock <= FEW_LEFT && (
            <p className={styles.few}>Only {offer.stock} left.</p>
          )}
          <CoverNote
            covered={store.covers(offer.priceCents)}
            priceCents={offer.priceCents}
          />
          <ul className={styles.sure}>
            <li>
              <Icon name="alert" size={22} />A demonstration: you pay with test
              money, and nothing is delivered.
            </li>
          </ul>
        </div>
      </div>
      <section
        className={`${styles.band} ${product.dark ? styles.onDark : ""}`}
        style={{ backgroundColor: product.tone }}
      >
        {product.photos.length > 1 && (
          <div className={styles.closer}>
            <Picture
              photo={closer}
              product={product}
              sizes="(min-width: 900px) 50vw, 100vw"
            />
          </div>
        )}
        <h2>{product.headline}</h2>
        <p className={styles.lead}>{product.about}</p>
        <ul className={styles.features}>
          {product.features.map(({ icon, text, title }) => (
            <li key={title}>
              <Icon name={icon} size={30} />
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ul>
      </section>
      <section className={styles.details}>
        <h2>The details.</h2>
        <dl className={styles.rows}>
          {product.specifications.map(([title, value]) => (
            <div key={title}>
              <dt>{title}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
      </section>
      <section className={styles.more}>
        <h2>Goes well with it.</h2>
        <Cards offers={related.slice(0, 4)} />
      </section>
      <RecentlyViewed className={styles.more} except={product.id}>
        <h2>You looked at these.</h2>
        <Cards hidden offers={offers} />
      </RecentlyViewed>
    </>
  );
}
