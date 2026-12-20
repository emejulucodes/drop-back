import { isListingId } from "@dropback/shared";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getStore } from "../../../../lib/server.ts";
import { Price } from "../../card.tsx";
import { Picture } from "../../picture.tsx";
import { Gallery } from "../../products/[product]/gallery.tsx";
import styles from "../../shop.module.css";

export const metadata: Metadata = {
  title: "Today's price",
  robots: { index: false },
};
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ listing_id: string }> };

/**
 * The public page of one item in one visitor's shop. Every visitor has their own
 * prices, so this is the page that a watcher's AI agent can open and read.
 */
export default async function ListingPage({ params }: Props) {
  const { listing_id } = await params;
  if (!isListingId(listing_id)) notFound();
  const listing = await (await getStore()).listing(listing_id);
  if (!listing) notFound();
  const { product } = listing;
  return (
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
        <p className={styles.brand}>{product.brand}</p>
        <h1>{product.name}</h1>
        <p className={styles.intro}>{product.description}</p>
        <p className={styles.price}>
          <Price offer={listing} />
        </p>
        <p>
          Every visitor has their own copy of this shop, with their own prices.
          This page shows one item of one copy, so that DropBack&apos;s watchers
          can read its price.
        </p>
      </div>
    </div>
  );
}
