import type { Metadata } from "next";
import Image, { getImageProps } from "next/image";
import Link from "next/link";
import { Suspense } from "react";
import { formatAgo, formatUsd, formatUsdc } from "../../lib/format.ts";
import { visit } from "../../lib/page.ts";
import { readEvents } from "../../lib/protection-view.ts";
import { CATEGORIES, findProduct } from "../../lib/shop/catalogue.ts";
import { CAP_PERCENT, WINDOW_DAYS } from "../../lib/shop/rules.ts";
import type { Offer } from "../../lib/shop/store.ts";
import { PriceExample } from "../ui/example.tsx";
import { Icon } from "../ui/icons.tsx";
import { Cards } from "./card.tsx";
import { Hero, LampSlide } from "./hero.tsx";
import styles from "./home.module.css";
import { Picture } from "./picture.tsx";
import { RecentlyViewed } from "./viewed.tsx";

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

/** The photograph that stands for each department. */
const DEPARTMENT_PHOTOS: Record<string, string> = {
  light: "lamp",
  sound: "headphones",
  power: "power-bank",
  desk: "keyboard",
};

const QUESTIONS = [
  [
    "Is anything delivered?",
    "No. Halfwatt is a demonstration shop: its products and brands are invented, and nothing is sent. Everything else is real, on Stellar's test network.",
  ],
  [
    "What do I pay with?",
    "Test money that has no value. A new wallet gets some from the shop, and you approve each payment with your fingerprint, face or screen lock.",
  ],
  [
    "What happens if a price falls after I buy?",
    `Protect your purchase on the order page; it is free. If our price falls within ${WINDOW_DAYS} days, two separate checks confirm it and the difference comes back to your wallet on its own, up to ${CAP_PERCENT}% of what you paid.`,
  ],
  [
    "Can I come back to my orders?",
    "Yes. The passkey that approved your payment opens your orders again, also on another day.",
  ],
] as const;

export default async function HomePage() {
  const { store, sessionId } = await visit();
  const [offers, popular] = await Promise.all([
    store.offers(sessionId),
    store.popular(sessionId),
  ]);
  const find = (id: string) => offers.find(({ product }) => product.id === id);
  const lamp = find("globe");
  const forDesk = offers.filter(({ product }) => product.category === "desk");
  const deskCount = forDesk.length;
  const deskFrom = Math.min(...forDesk.map(({ priceCents }) => priceCents));
  const small = offers
    .filter(({ priceCents, stock }) => priceCents < 1_000 && stock > 0)
    .slice(0, 4);
  const dropped = offers.filter(
    ({ priceCents, product, stock }) =>
      stock > 0 && priceCents < product.priceCents,
  );
  return (
    <>
      <Hero labels={["The lamp", "Your desk", "Money back"]}>
        <LampSlide
          day={<Scene name="" />}
          night={<Scene name="-night" />}
          price={formatUsd(lamp?.priceCents ?? 0)}
        />
        <div className={`${styles.slide} ${styles.deskSlide}`}>
          <Image
            alt="A wooden desk with a keyboard, speakers, headphones and plants, by a window"
            fill
            sizes="100vw"
            src="/products/desk.jpg"
          />
          <div className={styles.heroText}>
            <p className={styles.kicker}>{deskCount} things for your desk</p>
            <h2>
              A desk you
              <br />
              want to sit at.
            </h2>
            <p>
              A keyboard, a mouse, a notebook and more, from{" "}
              {formatUsd(deskFrom)}.
            </p>
            <div className={styles.heroActions}>
              <Link className={styles.heroBuy} href="/shop?category=desk">
                Shop the desk
              </Link>
              <Link className={styles.switch} href="/shop">
                See everything
              </Link>
            </div>
          </div>
        </div>
        <div className={`${styles.slide} ${styles.protectSlide}`}>
          <span className={styles.protectPhoto}>
            <Image
              alt=""
              fill
              sizes="(min-width: 800px) 62vw, 100vw"
              src="/products/headphones.jpg"
            />
          </span>
          <div className={styles.heroText}>
            <p className={styles.kicker}>On every purchase, free</p>
            <h2>
              Cheaper next week?
              <br />
              <span className={styles.back}>The difference comes back.</span>
            </h2>
            <p>
              Protect what you buy. If our price falls within {WINDOW_DAYS}{" "}
              days, the difference goes to your wallet on its own, up to{" "}
              {CAP_PERCENT}% of what you paid.
            </p>
            <div className={styles.heroActions}>
              <Link className={styles.heroBuy} href="/dropback">
                How it works
              </Link>
              <Link className={styles.switch} href="/shop">
                Start shopping
              </Link>
            </div>
          </div>
        </div>
      </Hero>
      <ul aria-label="Why shop here" className={styles.promises}>
        <li>
          <Icon name="shield" size={26} />
          <span>
            <strong>Price protection, free</strong>
            Cheaper within {WINDOW_DAYS} days? You get the difference.
          </span>
        </li>
        <li>
          <Icon name="touch" size={26} />
          <span>
            <strong>Pay with a touch</strong>
            Your fingerprint or face. No app, no password.
          </span>
        </li>
        <li>
          <Icon name="wallet" size={26} />
          <span>
            <strong>Test money only</strong>
            Nothing is charged and nothing is delivered.
          </span>
        </li>
        <li>
          <Icon name="receipt" size={26} />
          <span>
            <strong>Every step on record</strong>
            Payments and payouts are public on Stellar.
          </span>
        </li>
      </ul>
      <section className={styles.section}>
        <div className={styles.heading}>
          <h2>Shop by department.</h2>
          <Link href="/shop">
            Everything
            <Icon name="arrow" size={20} />
          </Link>
        </div>
        <ul className={styles.departments}>
          {CATEGORIES.map(({ id, line, name }) => {
            const inside = offers.filter(
              ({ product }) => product.category === id,
            );
            const from = Math.min(
              ...inside.map(({ priceCents }) => priceCents),
            );
            const product = findProduct(DEPARTMENT_PHOTOS[id] ?? "");
            return (
              <li key={id}>
                <Link href={`/shop?category=${id}`}>
                  {product && (
                    <span
                      className={styles.departmentPhoto}
                      style={{ backgroundColor: product.tone }}
                    >
                      <Picture
                        alt=""
                        product={product}
                        sizes="(min-width: 800px) 25vw, 50vw"
                      />
                    </span>
                  )}
                  <strong>{name}</strong>
                  <span>{line}</span>
                  <span className={styles.departmentCount}>
                    {inside.length} products, from {formatUsd(from)}
                  </span>
                </Link>
              </li>
            );
          })}
        </ul>
      </section>
      <section aria-label="Chosen products" className={styles.tiles}>
        {TILES.map((id) => {
          const offer = find(id);
          return offer && <Tile key={id} offer={offer} />;
        })}
      </section>
      {popular.length >= 4 && (
        <section className={styles.section}>
          <div className={styles.heading}>
            <h2>Most bought this week.</h2>
            <p className={styles.note}>
              Counted from every visitor's real orders.
            </p>
          </div>
          <ol className={styles.ranking}>
            {popular
              .slice(0, 4)
              .map(({ bought, priceCents, product }, index) => (
                <li key={product.id}>
                  <Link href={`/products/${product.id}`}>
                    <span className={styles.rank}>{index + 1}</span>
                    <span
                      className={styles.rankPhoto}
                      style={{ backgroundColor: product.tone }}
                    >
                      <Picture alt="" product={product} sizes="96px" />
                    </span>
                    <span className={styles.rankText}>
                      <strong>{product.name}</strong>
                      <span>
                        {formatUsd(priceCents)} · bought {bought}{" "}
                        {bought === 1 ? "time" : "times"}
                      </span>
                    </span>
                  </Link>
                </li>
              ))}
          </ol>
        </section>
      )}
      {dropped.length > 0 && (
        <section className={styles.section}>
          <div className={styles.heading}>
            <h2>Price drops.</h2>
            <p className={styles.note}>
              Cheaper than our usual price, in your copy of the shop.
            </p>
          </div>
          <Cards offers={dropped.slice(0, 4)} />
        </section>
      )}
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
      <Suspense>
        <PaidBack />
      </Suspense>
      <section className={styles.small}>
        <div className={styles.heading}>
          <h2>Small things, under $10.</h2>
          <Link href="/shop?price=under-10&sort=price-up">
            All of them, cheapest first
            <Icon name="arrow" size={20} />
          </Link>
        </div>
        <Cards offers={small} />
      </section>
      <RecentlyViewed className={styles.section}>
        <div className={styles.heading}>
          <h2>You looked at these.</h2>
        </div>
        <Cards hidden offers={offers} />
      </RecentlyViewed>
      <section className={styles.questions}>
        <h2>Questions, answered.</h2>
        <div>
          {QUESTIONS.map(([question, answer]) => (
            <details key={question}>
              <summary>{question}</summary>
              <p>{answer}</p>
            </details>
          ))}
          <Link className={styles.promiseLink} href="/help">
            More help
            <Icon name="arrow" size={20} />
          </Link>
        </div>
      </section>
    </>
  );
}

/** Real payouts to shoppers, from the network. Shows nothing if it is away. */
async function PaidBack() {
  let payouts: ReturnType<
    Awaited<ReturnType<typeof readEvents>>["events"]["payouts"]
  >;
  try {
    payouts = (await readEvents()).events.payouts(4);
  } catch {
    return null;
  }
  if (payouts.length === 0) return null;
  const now = Math.floor(Date.now() / 1_000);
  return (
    <section className={styles.section}>
      <div className={styles.heading}>
        <h2>Recently paid back.</h2>
        <Link href="/pool">
          The pool that pays
          <Icon name="arrow" size={20} />
        </Link>
      </div>
      <ul className={styles.paidBack}>
        {payouts.map(({ listingId, payout, policyId, pricePaidCents }) => {
          const product = findProduct(
            listingId.slice(0, listingId.lastIndexOf("-")),
          );
          return (
            <li key={String(policyId)}>
              <strong>${formatUsdc(payout.stroops)} back</strong>
              <span>
                {product?.name ?? "A product"}, bought for{" "}
                {formatUsd(pricePaidCents)}
              </span>
              <span className={styles.note}>
                {formatAgo(now - payout.paidAt)}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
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
