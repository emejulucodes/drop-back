import type { Metadata } from "next";
import Link from "next/link";
import { visit } from "../../../lib/page.ts";
import {
  browse,
  type Choice,
  choiceAddress,
  PRICE_RANGES,
  readChoice,
  SORTS,
} from "../../../lib/shop/browse.ts";
import { CATEGORIES } from "../../../lib/shop/catalogue.ts";
import { Icon } from "../../ui/icons.tsx";
import { Cards } from "../card.tsx";
import styles from "../shop.module.css";

type Props = { searchParams: Promise<Record<string, string | undefined>> };

const departmentName = (id?: string) =>
  CATEGORIES.find((category) => category.id === id)?.name ?? "";

export async function generateMetadata({
  searchParams,
}: Props): Promise<Metadata> {
  const choice = readChoice(await searchParams);
  if (choice.q) return { title: `Search: ${choice.q}` };
  return { title: departmentName(choice.category) || "Everything we sell" };
}

/** Everything, or what the visitor chose. Every choice is in the address. */
export default async function ShopPage({ searchParams }: Props) {
  const { store, sessionId } = await visit();
  const choice = readChoice(await searchParams);
  const department = CATEGORIES.find(({ id }) => id === choice.category);
  if (!department) choice.category = undefined;
  const offers = browse(await store.offers(sessionId), choice, departmentName);
  const to = (change: Partial<Choice>) =>
    choiceAddress({ ...choice, ...change });
  const sort = SORTS.find(({ id }) => id === choice.sort) ?? SORTS[0];
  const isNarrowed = Boolean(choice.q || choice.price || choice.inStock);
  return (
    <div className={styles.page}>
      <div className={styles.pageTop}>
        <div>
          <h1>
            {choice.q ? `“${choice.q}”` : (department?.name ?? "Everything")}
          </h1>
          <p className={styles.lead}>
            {choice.q
              ? `Search results${department ? ` in ${department.name}` : ""}.`
              : (department?.line ?? "Things that make a desk better.")}
          </p>
        </div>
        <search className={styles.search}>
          <form action="/shop">
            <Icon name="search" size={20} />
            <label className="spoken" htmlFor="search">
              Search the shop
            </label>
            <input
              defaultValue={choice.q}
              id="search"
              maxLength={60}
              name="q"
              placeholder="Search the shop"
              type="search"
            />
            {choice.category && (
              <input name="category" type="hidden" value={choice.category} />
            )}
            <button type="submit">Search</button>
          </form>
        </search>
      </div>
      <nav aria-label="Departments" className={styles.filters}>
        {[{ id: undefined, name: "Everything" }, ...CATEGORIES].map(
          ({ id, name }) => (
            <Link
              aria-current={choice.category === id ? "page" : undefined}
              href={to({ category: id })}
              key={name}
              scroll={false}
            >
              {name}
            </Link>
          ),
        )}
      </nav>
      <div className={styles.refine}>
        <nav aria-label="Price" className={styles.chips}>
          {PRICE_RANGES.map(({ id, name }) => (
            <Link
              aria-current={choice.price === id ? "true" : undefined}
              href={to({ price: choice.price === id ? undefined : id })}
              key={id}
              scroll={false}
            >
              {name}
            </Link>
          ))}
          <Link
            aria-current={choice.inStock ? "true" : undefined}
            href={to({ inStock: !choice.inStock })}
            scroll={false}
          >
            In stock
          </Link>
        </nav>
        <p aria-live="polite" className={styles.found}>
          {offers.length} {offers.length === 1 ? "product" : "products"}
        </p>
        <details className={styles.sortMenu}>
          <summary>
            Sort: <strong>{sort.name}</strong>
          </summary>
          <ul>
            {SORTS.map(({ id, name }) => (
              <li key={id}>
                <Link
                  aria-current={choice.sort === id ? "true" : undefined}
                  href={to({ sort: id })}
                  scroll={false}
                >
                  {name}
                </Link>
              </li>
            ))}
          </ul>
        </details>
      </div>
      {offers.length === 0 ? (
        <div className={styles.nothing}>
          <h2>Nothing matches.</h2>
          <p>
            Try fewer words, or another department. We sell{" "}
            {CATEGORIES.map(({ name }) => name.toLowerCase()).join(", ")}{" "}
            things.
          </p>
          <Link className={styles.button} href="/shop">
            See everything
          </Link>
        </div>
      ) : (
        <Cards offers={offers}>
          {!department && !isNarrowed && (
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
      )}
      {isNarrowed && offers.length > 0 && (
        <p className={styles.clear}>
          <Link href={to({ q: "", price: undefined, inStock: false })}>
            Clear the filters
          </Link>
        </p>
      )}
    </div>
  );
}
