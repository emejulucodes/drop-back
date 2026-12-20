import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PRODUCTS } from "../../../lib/catalogue.ts";
import { formatUsd } from "../../../lib/format.ts";
import { PRODUCT_GAP_SECS, readVersion } from "../../../lib/version.ts";
import { PriceExample } from "../../ui/example.tsx";
import { Cheat } from "../cheat.tsx";
import shared from "../dropback.module.css";
import styles from "../landing.module.css";
import { PoolFigures, PoolLoading } from "../pool-figures.tsx";
import { RecentPayouts } from "../recent.tsx";

export const metadata: Metadata = {
  title: { absolute: "DropBack: the price fell, the difference is yours" },
  description:
    "Protect what you buy for 30 days. If the shop's price falls, DropBack sends you the difference without being asked.",
};

const SMALL = PRODUCTS.filter(({ id }) =>
  ["plant", "mug", "notebook"].includes(id),
);

/** An example month. */
const STORY = [
  {
    when: "Day 1",
    title: "You buy it and protect it",
    text: "One touch of your fingerprint, face or screen lock. The most we could owe you is set aside at once.",
  },
  {
    when: "Day 11",
    title: "The price falls",
    text: "You do not have to notice. AI agents keep watch for you. Each reads the shop's page itself, and two must agree on the price.",
  },
  {
    when: "Day 12",
    title: "We look again",
    text: "A mistake that lasts an hour does not count. If the second check finds a lower price too, we pay at once.",
  },
  {
    when: "Day 30",
    title: "Your cover ends",
    text: "We pay once. There is no form, no email and nobody to persuade.",
  },
];

export default async function DropBackPage() {
  await connection();
  const { gapSecs } = readVersion(process.env);
  const isDemo = gapSecs < PRODUCT_GAP_SECS;
  return (
    <>
      <section className={styles.hero}>
        <h1>
          The price fell.
          <br /> The difference is yours.
        </h1>
        <p className={shared.lead}>
          Buy something and protect it. If the shop gets cheaper within 30 days,
          we send you the difference on our own.
        </p>
        <div className={shared.actions}>
          <Link className={shared.button} href="/shop?sort=price">
            Buy something small
          </Link>
          <Link className={shared.plain} href="/protections">
            My protections
          </Link>
        </div>
        <PriceExample />
      </section>

      <section className={styles.days}>
        <h2>Thirty days. You do one thing.</h2>
        <ol>
          {STORY.map(({ text, title, when }) => (
            <li key={title}>
              <strong>{when}</strong>
              <h3>{title}</h3>
              <p>{text}</p>
            </li>
          ))}
        </ol>
        <p className={shared.small}>
          An example month.
          {isDemo &&
            ` In this demonstration the second check comes after ${gapSecs} seconds, so that you can see it happen. The normal wait is 24 hours.`}
        </p>
      </section>

      <section className={styles.trick}>
        <div>
          <h2>Go on, try to cheat.</h2>
          <p className={shared.lead}>
            The money sits in a contract, a program on the Stellar network. It
            does not take anyone's word for a price, not even ours. Decide what
            each watcher tells it.
          </p>
        </div>
        <Cheat />
      </section>

      <section className={styles.live}>
        <h2>The money is already there.</h2>
        <p className={shared.lead}>
          Every protection sets aside its largest possible payout. These figures
          come from the contract as you read this.{" "}
          <Link href="/pool">More about the pool</Link>
        </p>
        <Suspense fallback={<PoolLoading />}>
          <PoolFigures />
        </Suspense>
      </section>

      <section className={styles.payouts}>
        <h2>Just paid.</h2>
        <Suspense fallback={<p role="status">Reading the network…</p>}>
          <RecentPayouts />
        </Suspense>
      </section>

      <section className={styles.close}>
        <div>
          <h2>Now do it for real.</h2>
          <p className={shared.lead}>
            Choose something small, protect it, then lower the price yourself:
            you also run this copy of the shop. It takes about{" "}
            {isDemo ? "three minutes" : "a day, because we check twice"}.
          </p>
          <Link className={shared.button} href="/shop?sort=price">
            See the whole shop
          </Link>
        </div>
        <ul>
          {SMALL.map(({ id, name, photos: [photo], priceCents }) => (
            <li key={id}>
              <Link href={`/products/${id}`}>
                {photo && (
                  <span className={styles.photo}>
                    <Image
                      alt=""
                      fill
                      sizes="(min-width: 900px) 16vw, 33vw"
                      src={photo.src}
                      style={{ objectPosition: photo.focus }}
                    />
                  </span>
                )}
                <strong>{formatUsd(priceCents).replace(".00", "")}</strong>
                {name}
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
