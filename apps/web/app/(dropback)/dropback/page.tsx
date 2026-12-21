import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { formatUsd, formatUsdc } from "../../../lib/format.ts";
import { tally } from "../../../lib/pool-numbers.ts";
import { readEvents } from "../../../lib/protection-view.ts";
import { PRODUCTS } from "../../../lib/shop/catalogue.ts";
import { COMMISSION_PERCENT } from "../../../lib/shop/rules.ts";
import { PRODUCT_GAP_SECS, readVersion } from "../../../lib/version.ts";
import { PriceExample } from "../../ui/example.tsx";
import { Icon } from "../../ui/icons.tsx";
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
        <Suspense fallback={null}>
          <Proven />
        </Suspense>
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

      <section className={styles.tryIt}>
        <h2>{isDemo ? "Try it in three minutes." : "Try it in a day."}</h2>
        <ol>
          {[
            {
              title: "Buy something small",
              text: "Pay with your fingerprint or face. A new wallet gets test money to spend.",
              href: "/shop?price=under-10",
              link: "Small things",
            },
            {
              title: "Protect it",
              text: "On the order page, one more touch. The most we could owe you is set aside at once.",
              href: "/orders",
              link: "My orders",
            },
            {
              title: "Lower the price",
              text: "Open Shop owner and make it cheaper. Every visitor runs their own copy of the shop, so nobody else is affected.",
              href: "/admin",
              link: "Shop owner",
            },
            {
              title: "Watch it arrive",
              text: isDemo
                ? "Two checks, a minute apart, and the difference is in your wallet."
                : "The second check comes a day later, then the difference is in your wallet.",
              href: "/protections",
              link: "My protections",
            },
          ].map(({ href, link, text, title }) => (
            <li key={title}>
              <h3>{title}</h3>
              <p>{text}</p>
              <Link href={href}>
                {link}
                <Icon name="arrow" size={18} />
              </Link>
            </li>
          ))}
        </ol>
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

      <section className={styles.forShops}>
        <h2>Why a shop would add it.</h2>
        <ul>
          <li>
            <Icon name="layers" />
            <h3>Sales pay for it</h3>
            <p>
              The shop sends {COMMISSION_PERCENT}% of each sale to the pool.
              Here it really does, on every payment, protected or not.
            </p>
          </li>
          <li>
            <Icon name="bag" />
            <h3>People buy now</h3>
            <p>
              Nobody needs to wait for the next sale when a lower price later
              costs them nothing.
            </p>
          </li>
          <li>
            <Icon name="receipt" />
            <h3>Little to connect</h3>
            <p>
              The shop signs a receipt when you pay and shows each price at a
              public address. The contracts do the rest.
            </p>
          </li>
        </ul>
        <p className={shared.small}>
          No shop has joined yet. Halfwatt is our own demonstration, and the{" "}
          {COMMISSION_PERCENT}% share is our assumption, not an agreement.
        </p>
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

/** What has really been paid back, read from the contracts' events. */
async function Proven() {
  try {
    const { events, rules, token } = await readEvents();
    const counts = tally(
      events.all(),
      Math.floor(Date.now() / 1_000),
      rules.claimGraceSecs,
    );
    if (counts.paid === 0) return null;
    return (
      <p className={styles.proven}>
        <Icon name="check" size={18} />
        <span>
          So far on Stellar's test network: <strong>{counts.paid}</strong>{" "}
          {counts.paid === 1 ? "payout" : "payouts"},{" "}
          <strong>
            {formatUsdc(counts.paidStroops)} {token}
          </strong>{" "}
          back to shoppers, each one on record.{" "}
          <Link href="/pool">See them</Link>
        </span>
      </p>
    );
  } catch {
    return null;
  }
}
