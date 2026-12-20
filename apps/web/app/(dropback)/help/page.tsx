import type { Metadata } from "next";
import Link from "next/link";
import type { ReactNode } from "react";
import { Icon } from "../../ui/icons.tsx";
import styles from "../dropback.module.css";

export const metadata: Metadata = {
  title: { absolute: "Help | DropBack" },
  description: "Answers about protecting a purchase and getting paid.",
};

const TOPICS: { title: string; questions: [string, ReactNode][] }[] = [
  {
    title: "Protecting a purchase",
    questions: [
      [
        "How do I protect something?",
        <>
          Buy it in the shop with your test money. On the order page, press
          "Protect this purchase" and confirm with your fingerprint, face or
          screen lock. You can also open it later from{" "}
          <Link href="/orders">My orders</Link>.
        </>,
      ],
      [
        "Why does my device ask me twice the first time?",
        "The first touch creates your wallet. The second one pays. After that, one touch is enough for each payment or protection.",
      ],
      [
        "Where does my test money come from?",
        "The shop gives each new wallet a little, once, so that you can buy something cheap. Only a limited number of new wallets get it each day. You can spend what DropBack pays you too.",
      ],
      [
        "The connection broke while I was paying.",
        <>
          Press the button again, or look under{" "}
          <Link href="/orders">My orders</Link>. The shop first checks whether
          the network took your payment, so you cannot pay twice.
        </>,
      ],
      [
        "It says my device did not confirm.",
        "Nothing was paid or protected. Press the button again. If nothing appears, check that your device has a screen lock, and open this site in its main browser rather than inside another app.",
      ],
      [
        "Can I protect something I bought last week?",
        "Yes, if its price has not fallen yet. The 30 days start when you protect it.",
      ],
    ],
  },
  {
    title: "Getting paid",
    questions: [
      [
        "The price fell. What do I do?",
        "Nothing. We check the price twice and send the difference to your wallet. You can follow each step on your protection's page.",
      ],
      [
        "Where is my money?",
        "In the wallet that your passkey opens, as test dollars. It has no value outside this demonstration, and this site cannot send it on to another wallet yet.",
      ],
      [
        "Why did I get less than the difference?",
        <>
          We pay at most 25% of the price you paid, and if the two checks differ
          we use the higher price. <Link href="/rules">See the examples</Link>
        </>,
      ],
      [
        "How long does it take?",
        "We wait between the two checks: 60 seconds in the demo, 24 hours in the normal version. The test network is sometimes slow too. The checks go on by themselves, and nothing is lost if you close the page.",
      ],
    ],
  },
  {
    title: "Coming back",
    questions: [
      [
        "Can I use another phone or computer?",
        "Yes, if your passkey is there too. Apple, Google and most password managers copy passkeys to your other devices. Sign in from My orders.",
      ],
      [
        "My orders have disappeared.",
        <>
          Open <Link href="/orders">My orders</Link> and sign in with the
          passkey that you paid with. Protections pay out either way.
        </>,
      ],
      [
        "Who are you?",
        "A team taking part in the Stellar Hacks: Full Orbit event. Halfwatt is a shop we made up to show DropBack at work.",
      ],
    ],
  },
];

export default function HelpPage() {
  return (
    <div className={styles.page}>
      <h1>Help</h1>
      <div className={styles.help}>
        {TOPICS.map(({ questions, title }) => (
          <section key={title}>
            <h2>{title}</h2>
            {questions.map(([question, answer]) => (
              <details key={question} name="help">
                <summary>
                  {question}
                  <Icon name="arrow" size={20} />
                </summary>
                <p>{answer}</p>
              </details>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
