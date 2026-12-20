import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { visit } from "../../../../lib/page.ts";
import { FEW_LEFT } from "../../../../lib/shop/browse.ts";
import { CATEGORIES, findProduct } from "../../../../lib/shop/catalogue.ts";
import { WINDOW_DAYS } from "../../../../lib/shop/rules.ts";
import { Icon } from "../../../ui/icons.tsx";
import { Cards, Price } from "../../card.tsx";
import { CoverNote } from "../../cover-note.tsx";
import { Picture } from "../../picture.tsx";
import styles from "../../shop.module.css";
import { RecentlyViewed, RememberView } from "../../viewed.tsx";
import { AddToBag } from "./add-to-bag.tsx";
import { BuyBar } from "./buy-bar.tsx";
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
  const covered = store.covers(offer.priceCents);
  const stockState =
    offer.stock === 0 ? "out" : offer.stock <= FEW_LEFT ? "few" : "in";
  const related = [
    ...offers.filter((other) => other.product.category === product.category),
    ...offers.filter((other) => other.product.category !== product.category),
  ].filter((other) => other !== offer);
  return (
    <>
      <div className={styles.product}>
        <Gallery
          background={product.tone}
          thumbs={product.photos.map((photo) => (
            <Picture
              alt=""
              key={photo.src}
              photo={photo}
              product={product}
              sizes="80px"
            />
          ))}
        >
          {product.photos.map((photo, index) => (
            <Picture
              first={index === 0}
              key={photo.src}
              photo={photo}
              product={product}
              sizes="(min-width: 900px) 56vw, 100vw"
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
          <div className={styles.priceRow}>
            <p className={styles.price}>
              <Price offer={offer} />
            </p>
            <p className={styles.stock} data-state={stockState}>
              {offer.stock === 0
                ? "Sold out"
                : offer.stock <= FEW_LEFT
                  ? `Only ${offer.stock} left`
                  : "In stock"}
            </p>
          </div>
          {offer.stock > 0 ? (
            <div className={styles.actions} id="buy-actions">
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
          <CoverNote covered={covered} priceCents={offer.priceCents} />
          <ul className={styles.sure}>
            <li>
              <Icon name="touch" size={24} />
              <span>
                <strong>Pay with a touch</strong>
                Your fingerprint or face approves the payment, in test money.
              </span>
            </li>
            {covered && (
              <li>
                <Icon name="shield" size={24} />
                <span>
                  <strong>Protected for {WINDOW_DAYS} days, free</strong>
                  Two separate checks confirm a lower price before anything is
                  paid.
                </span>
              </li>
            )}
            <li>
              <Icon name="receipt" size={24} />
              <span>
                <strong>Every step on record</strong>
                Your payment and any payout are public on Stellar's test
                network.
              </span>
            </li>
            <li>
              <Icon name="alert" size={24} />
              <span>
                <strong>Nothing is delivered</strong>
                Halfwatt is a demonstration shop; its products are invented.
              </span>
            </li>
          </ul>
          <a className={styles.toDetails} href="#details">
            The details
            <Icon name="arrow" size={18} />
          </a>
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
      <section className={styles.details} id="details">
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
      {offer.stock > 0 && (
        <BuyBar
          href={`/checkout/${product.id}`}
          name={product.name}
          photo={<Picture alt="" product={product} sizes="48px" />}
          price={<Price offer={offer} />}
          watch="buy-actions"
        />
      )}
      <RecentlyViewed className={styles.more} except={product.id}>
        <h2>You looked at these.</h2>
        <Cards hidden offers={offers} />
      </RecentlyViewed>
    </>
  );
}
