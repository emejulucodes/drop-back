import Link from "next/link";
import { Icon } from "../ui/icons.tsx";
import styles from "./shop.module.css";

const STEPS = [
  { name: "Bag", href: "/bag" },
  { name: "Pay", href: undefined },
  { name: "Protect", href: undefined },
] as const;

/** Where the visitor is on the way from the bag to a protected purchase. */
export function Progress({ step }: { step: 1 | 2 | 3 }) {
  return (
    <ol aria-label="Your progress" className={styles.progress}>
      {STEPS.map(({ name, href }, index) => {
        const number = index + 1;
        if (number < step) {
          const done = (
            <>
              <Icon name="check" size={16} />
              {name}
            </>
          );
          return (
            <li data-done="" key={name}>
              {href ? <Link href={href}>{done}</Link> : <span>{done}</span>}
            </li>
          );
        }
        return (
          <li aria-current={number === step ? "step" : undefined} key={name}>
            <span>{number}</span>
            {name}
          </li>
        );
      })}
    </ol>
  );
}
