import Link from "next/link";
import { formatUsd } from "../../lib/format.ts";
import { capCents, WINDOW_DAYS } from "../../lib/rules.ts";
import { Icon } from "../ui/icons.tsx";
import styles from "./shop.module.css";

/** DropBack's offer beside a price, with its limits. */
export function CoverNote({
  covered,
  priceCents,
}: {
  covered: boolean;
  priceCents: number;
}) {
  return (
    <aside aria-label="Price protection" className={styles.cover}>
      <Icon name="shield" size={28} />
      <strong>
        {covered
          ? "Cheaper later? You get the difference."
          : "Too expensive for this test."}
      </strong>
      <span>
        {covered
          ? `If our price falls within ${WINDOW_DAYS} days, DropBack sends you up to ${formatUsd(capCents(priceCents))}. Protect it after you buy; it costs you nothing. `
          : "DropBack has a small pool of test money, so it covers only low prices for now. "}
        <Link href="/dropback">How it works</Link>
      </span>
    </aside>
  );
}
