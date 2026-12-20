import Link from "next/link";
import { formatUsd } from "../../lib/format.ts";
import { capCents, WINDOW_DAYS } from "../../lib/shop/rules.ts";
import { Icon } from "../ui/icons.tsx";
import { NotCovered } from "./not-covered.tsx";
import styles from "./shop.module.css";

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
          : "Not covered in this version."}
      </strong>
      <span>
        {covered ? (
          `If our price falls within ${WINDOW_DAYS} days, DropBack sends you up to ${formatUsd(capCents(priceCents))}. Protect it after you buy; it costs you nothing. `
        ) : (
          <NotCovered />
        )}
        {covered && <Link href="/dropback">How it works</Link>}
      </span>
    </aside>
  );
}
