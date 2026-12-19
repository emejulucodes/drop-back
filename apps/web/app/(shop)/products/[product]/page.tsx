import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { PRODUCTS } from "../../../../lib/catalogue.ts";
import { formatUsd } from "../../../../lib/format.ts";
import { visit } from "../../../../lib/page.ts";
import { CAP_PERCENT } from "../../../../lib/store.ts";
import styles from "../../shop.module.css";

type Props = { params: Promise<{ product: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { product } = await params;
  const name = PRODUCTS.find(({ id }) => id === product)?.name;
  return { title: { absolute: name ? `${name} | Halfwatt` : "Halfwatt" } };
}

export default async function ProductPage({ params }: Props) {
  const { store, sessionId } = await visit();
  const offer = await store.offer((await params).product, sessionId);
  if (!offer) notFound();
  const { priceCents, product } = offer;
  const { about, brand, description, name, photo, specifications } = product;
  const most = Math.floor((priceCents * CAP_PERCENT) / 100);
  return (
    <div className={styles.product}>
      {photo && (
        <div className={styles.photo}>
          <Image
            alt={photo.alt}
            fill
            priority
            sizes="(min-width: 900px) 56vw, 100vw"
            src={photo.src}
          />
        </div>
      )}
      <div className={styles.buy}>
        {brand && <p className={styles.brand}>{brand}</p>}
        <h1>{name}</h1>
        <p className={styles.intro}>{description}</p>
        <p className={styles.price}>
          {formatUsd(priceCents)}
          {priceCents < product.priceCents && (
            <s>
              <span className="spoken">Before: </span>
              {formatUsd(product.priceCents)}
            </s>
          )}
        </p>
        <Link className={styles.button} href={`/checkout/${product.id}`}>
          Buy now
        </Link>
        <aside aria-label="Price protection" className={styles.cover}>
          <p className={styles.coverName}>DropBack</p>
          <p>
            <strong>Cheaper next week? You get the difference.</strong> Protect
            this after you buy. If our price falls within 30 days, DropBack
            sends you up to {formatUsd(most)}. It costs you nothing.
          </p>
        </aside>
      </div>
      {(about || specifications) && (
        <div className={styles.details}>
          {about && (
            <section>
              <h2>Why we stock it</h2>
              <p>{about}</p>
            </section>
          )}
          {specifications && (
            <section>
              <h2>Specifications</h2>
              <dl>
                {specifications.map(([title, value]) => (
                  <div key={title}>
                    <dt>{title}</dt>
                    <dd>{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          )}
        </div>
      )}
      <p className={styles.honest}>
        Halfwatt is a test shop. This product is invented and nothing is
        delivered.
      </p>
    </div>
  );
}
