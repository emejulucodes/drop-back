import type { Metadata } from "next";
import styles from "../dropback.module.css";

export const metadata: Metadata = {
  title: { absolute: "Privacy | DropBack" },
  description: "What the shop and DropBack keep about you, and for how long.",
};

const KEPT = [
  [
    "Your orders",
    "What you bought, its price and the time. They belong to a random number in a cookie, not to a name. The cookie lasts 60 days. After your first protection, your passkey opens them too.",
  ],
  [
    "Your bag",
    "The names of products, in a cookie on your device, for 30 days.",
  ],
  [
    "Your wallet's address",
    "It is on the Stellar network together with each protection and payout. Anybody can read it there, and nobody can delete it. It does not contain your name.",
  ],
  [
    "Your passkey",
    "Your fingerprint or face never leaves your device. We and the network receive only the public half of a key, which cannot unlock anything.",
  ],
  [
    "Your internet address",
    "We count protections per address for one day, in memory, so that one visitor cannot use up the pool. Our web server also writes it to an ordinary log, which is deleted after 14 days.",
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
          you protect a purchase. We use no advertising, no analytics and no
          trackers.
        </p>
        <h2>If you clear your cookies</h2>
        <p>
          If you protected something, sign in with your passkey and everything
          is back. If not, the shop can no longer show you your orders.
          Protections carry on either way, and a payout still reaches your
          wallet.
        </p>
      </section>
    </div>
  );
}
