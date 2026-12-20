import type { Metadata } from "next";
import Link from "next/link";
import { visit } from "../../../lib/page.ts";
import { CATEGORIES } from "../../../lib/shop/catalogue.ts";
import { Icon } from "../../ui/icons.tsx";
import { Cards } from "../card.tsx";
import styles from "../shop.module.css";

type Props = {
  searchParams: Promise<{ category?: string; sort?: string }>;
};

const category = async ({ searchParams }: Props) => {
  const { category: wanted } = await searchParams;
  return CATEGORIES.find(({ id }) => id === wanted);
};

export async function generateMetadata(props: Props): Promise<Metadata> {
  return { title: (await category(props))?.name ?? "Everything we sell" };
}

/** Everything, or one department. Both choices are in the address. */
export default async function ShopPage(props: Props) {
  const { store, sessionId } = await visit();
  const chosen = await category(props);
  const cheapest = (await props.searchParams).sort === "price";
  const offers = (await store.offers(sessionId)).filter(
    ({ product }) => !chosen || product.category === chosen.id,
  );
  if (cheapest) offers.sort((a, b) => a.priceCents - b.priceCents);
  const address = (id: string | undefined, sort: boolean) => {
    const query = new URLSearchParams();
    if (id) query.set("category", id);
    if (sort) query.set("sort", "price");
    return query.size > 0 ? `/shop?${query}` : "/shop";
  };
  return (
    <div className={styles.page}>
      <div className={styles.pageTop}>
        <div>
          <h1>{chosen?.name ?? "Everything"}</h1>
          <p className={styles.lead}>
            {chosen?.line ?? `${offers.length} things that make a desk better.`}
          </p>
        </div>
        <nav aria-label="Order" className={styles.sort}>
          {[false, true].map((sort) => (
            <Link
              aria-current={cheapest === sort ? "true" : undefined}
              href={address(chosen?.id, sort)}
              key={String(sort)}
              scroll={false}
            >
              {sort ? "Cheapest first" : "Our order"}
            </Link>
          ))}
        </nav>
      </div>
      <nav aria-label="Departments" className={styles.filters}>
        {[{ id: undefined, name: "Everything" }, ...CATEGORIES].map(
          ({ id, name }) => (
            <Link
              aria-current={chosen?.id === id ? "page" : undefined}
              href={address(id, cheapest)}
              key={name}
              scroll={false}
            >
              {name}
            </Link>
          ),
        )}
      </nav>
      <Cards offers={offers}>
        {!chosen && (
          <li>
            <Link className={styles.promise} href="/dropback">
              <Icon name="shield" size={36} />
              <strong>Cheaper later? You get the difference.</strong>
              <span>
                DropBack <Icon name="arrow" size={18} />
              </span>
            </Link>
          </li>
        )}
      </Cards>
    </div>
  );
}
