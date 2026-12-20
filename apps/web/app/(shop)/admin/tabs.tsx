import Link from "next/link";
import { isOwner } from "../../../lib/page.ts";
import styles from "./admin.module.css";

/** The two halves of the owner's area and, for the main owner, the two shops. */
export async function Tabs({
  isMain,
  page,
}: {
  isMain: boolean;
  page: "products" | "orders";
}) {
  const path = page === "orders" ? "/admin/orders" : "/admin";
  const query = isMain ? "?shop=main" : "";
  const current = (is: boolean) => (is ? ("page" as const) : undefined);
  return (
    <div className={styles.tabs}>
      <nav aria-label="Owner's area">
        <Link
          aria-current={current(page === "products")}
          href={`/admin${query}`}
        >
          Products
        </Link>
        <Link
          aria-current={current(page === "orders")}
          href={`/admin/orders${query}`}
        >
          Orders
        </Link>
      </nav>
      {(await isOwner()) && (
        <nav aria-label="Which shop">
          <Link aria-current={current(!isMain)} href={path}>
            My copy
          </Link>
          <Link aria-current={current(isMain)} href={`${path}?shop=main`}>
            Main shop
          </Link>
        </nav>
      )}
    </div>
  );
}
