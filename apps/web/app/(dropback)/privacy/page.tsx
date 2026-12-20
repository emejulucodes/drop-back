import type { Metadata } from "next";
import styles from "../dropback.module.css";

export const metadata: Metadata = {
  title: { absolute: "Privacy | DropBack" },
  description: "What the shop and DropBack keep about you, and for how long.",
};

const KEPT = [
  [
    "Your orders",
    "What you bought, its price and the time. They belong to a random number in a cookie, not to a name. The cookie lasts 60 days. The passkey that you pay with opens them too.",
  ],
  [
    "Your copy of the shop",
    "The prices, names and stock that you set in the owner's area. Only you see them, except that anybody who knows a listing's random number can read its price. The shop's owner sees what was ordered and paid, but not by whom.",
  ],
  [
    "Your bag",
    "The names of products, in a cookie on your device, for 30 days.",
  ],
  [
    "Your wallet's address",
    "It is on the Stellar network together with each payment, protection and payout. Anybody can read it there, and nobody can delete it. It does not contain your name.",
  ],
  [
    "Your passkey",
    "Your fingerprint or face never leaves your device. We and the network receive only the public half of a key, which cannot unlock anything. If you pay with your own Stellar wallet, we receive its address and its signatures, never its keys.",
  ],
  [
    "Your internet address",
    "We count protections and new wallets per address for one day, in memory, so that one visitor cannot use up the test money. Our web server also writes it to an ordinary log, which is deleted after 14 days.",
  ],
] as const;

export default function PrivacyPage() {
  return (
    <div className={styles.page}>
      <h1>We do not know who you are.</h1>
      <p className={styles.lead}>
        We never ask for a name, an email address or a card. This is all that we
        keep, for the shop and for DropBack.
      </p>
      <dl className={styles.kept}>
        {KEPT.map(([what, text]) => (
          <div key={what}>
            <dt>{what}</dt>
            <dd>{text}</dd>
          </div>
        ))}
      </dl>
      <section className={styles.block}>
        <h2>Who else is involved</h2>
        <p>
          Your browser talks to a public server of the Stellar test network when
          you pay or protect a purchase. We use no advertising, no analytics and
          no trackers.
        </p>
        <p>
          When the price of a protected item falls, an AI model of Anthropic
          reads the public page of that item. The page shows a product and a
          price, and nothing about you.
        </p>
        <h2>If you clear your cookies</h2>
        <p>
          Sign in with the passkey or wallet that you paid with, and everything
          is back. Protections carry on either way, and a payout still reaches
          your wallet.
        </p>
      </section>
    </div>
  );
}
