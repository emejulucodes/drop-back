import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { PRODUCTS } from "../../../lib/catalogue.ts";
import { formatUsd } from "../../../lib/format.ts";
import { PriceExample } from "../../ui/example.tsx";
import { Icon } from "../../ui/icons.tsx";
import styles from "../dropback.module.css";
import { PoolFigures, PoolLoading } from "../pool-figures.tsx";
import { RecentPayouts } from "../recent.tsx";

export const metadata: Metadata = {
  title: { absolute: "DropBack: the price fell, so here is your money" },
  description:
    "Protect what you buy for 30 days. If the shop's price falls, DropBack sends you the difference without being asked.",
};

const SMALL = PRODUCTS.filter(({ id }) =>
  ["plant", "mug", "notebook"].includes(id),
);

const STORY = [
  {
    when: "Day 1",
    title: "You buy something and protect it",
    text: "One touch of your fingerprint, face or screen lock. The most we could owe you is set aside at once, so the money is there if you need it.",
  },
  {
    when: "Any day after",
    title: "The shop lowers its price",
    text: "You do not have to notice. Three watchers read the shop's price, and two of them must sign the same number.",
  },
  {
    when: "24 hours later",
    title: "We look again",
    text: "A typing mistake that lasts an hour should not empty the pool. So a lower price counts only when a second check, a day later, finds it too.",
  },
  {
    when: "Seconds after that",
    title: "The difference is yours",
    text: "It goes straight to your wallet. There is no form, no email and nobody to persuade.",
  },
];

export default async function DropBackPage() {
  await connection();
  return (
    <>
      <section className={styles.hero}>
        <div>
          <h1>The price fell after you paid. Here is the difference.</h1>
          <p className={styles.lead}>
            DropBack watches what you bought for 30 days. If the shop gets
            cheaper, the money comes back on its own.
          </p>
          <div className={styles.actions}>
            <Link className={styles.button} href="/shop?sort=price">
              Buy something and protect it
            </Link>
            <Link className={styles.plain} href="/protections">
              My protections
            </Link>
          </div>
        </div>
        <PriceExample />
      </section>

      <section className={styles.story}>
        <h2>Thirty days, and you do one thing.</h2>
        <ol>
          {STORY.map(({ text, title, when }) => (
            <li key={title}>
              <span className={styles.when}>{when}</span>
              <div>
                <h3>{title}</h3>
                <p>{text}</p>
              </div>
            </li>
          ))}
        </ol>
        <p className={styles.aside}>
          <Icon name="clock" size={22} />
          <span>
            In this demonstration the second check comes after 60 seconds, so
            that you can see it happen. The normal wait is 24 hours.
          </span>
        </p>
      </section>

      <section className={styles.night}>
        <div>
          <h2>Nobody can just say a price fell. Not even us.</h2>
          <p className={styles.lead}>
            The money sits in a contract, a program on the Stellar network that
            nobody can talk round. It pays only against proof.
          </p>
        </div>
        <div className={styles.proofs}>
          {[
            ["Watcher 1", "$95.00", true],
            ["Watcher 2", "$95.00", true],
            ["Watcher 3", "No answer", false],
          ].map(([name, says, agrees]) => (
            <p className={agrees ? styles.agrees : ""} key={String(name)}>
              <Icon name="eye" size={26} />
              <span>{name}</span>
              <strong>{says}</strong>
              <Icon name={agrees ? "check" : "close"} size={22} />
            </p>
          ))}
          <p className={styles.verdict}>
            <Icon name="lock" size={26} />
            <span>Two of three agree. The check counts.</span>
          </p>
          <small>
            An example. Today our own team runs all three watchers, so they are
            not independent yet.
          </small>
        </div>
      </section>

      <section className={styles.live}>
        <div>
          <h2>The money is already there.</h2>
          <p>
            Every protection sets aside its largest possible payout. These
            figures come from the contract as you read this.{" "}
            <Link href="/pool">More about the pool</Link>
          </p>
          <Suspense fallback={<PoolLoading />}>
            <PoolFigures />
          </Suspense>
        </div>
        <div>
          <h2>Latest payouts.</h2>
          <Suspense fallback={<p role="status">Reading the network…</p>}>
            <RecentPayouts />
          </Suspense>
        </div>
      </section>

      <section className={styles.close}>
        <div>
          <h2>See it happen in about two minutes.</h2>
          <p>
            Buy something small, protect it, then lower the price yourself. You
            also run this copy of the shop.
          </p>
          <Link className={styles.button} href="/shop?sort=price">
            See the whole shop
          </Link>
        </div>
        <ul>
          {SMALL.map(({ id, name, photos: [photo], priceCents }) => (
            <li key={id}>
              <Link href={`/products/${id}`}>
                {photo && (
                  <span className={styles.closePhoto}>
                    <Image
                      alt=""
                      fill
                      sizes="(min-width: 900px) 16vw, 33vw"
                      src={photo.src}
                      style={{ objectPosition: photo.focus }}
                    />
                  </span>
                )}
                {name}
                <strong>{formatUsd(priceCents)}</strong>
              </Link>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
