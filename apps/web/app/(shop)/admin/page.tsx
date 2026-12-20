import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { formatUsd } from "../../../lib/format.ts";
import { isOwner, visit } from "../../../lib/page.ts";
import { findProduct } from "../../../lib/shop/catalogue.ts";
import { LIMITS } from "../../../lib/shop/shelf-form.ts";
import type { Offer } from "../../../lib/shop/store.ts";
import { SignIn } from "../../ui/passkey.tsx";
import { Price } from "../card.tsx";
import { Picture } from "../picture.tsx";
import styles from "../shop.module.css";
import own from "./admin.module.css";
import { Tabs } from "./tabs.tsx";

export const metadata: Metadata = { title: "Shop owner" };

const PROBLEMS = {
  bad_name: `Please use a name of up to ${LIMITS.name} letters.`,
  bad_price: `Please type a price from 0.01 to ${LIMITS.dollars}.00, such as 8.50.`,
  bad_stock: `Please type a whole number from 0 to ${LIMITS.stock} for the stock.`,
};

type Search = Partial<Record<"shop" | "saved" | keyof typeof PROBLEMS, string>>;

export default async function AdminPage({
  searchParams,
}: {
  searchParams: Promise<Search>;
}) {
  const search = await searchParams;
  const isMain = search.shop === "main";
  if (isMain && !(await isOwner())) redirect("/admin");
  const { store, sessionId } = await visit();
  const shelf = await store.shelf(isMain ? undefined : sessionId);
  const canReturn = (await store.wallets(sessionId)).length > 0;
  const problem = (id: string) =>
    Object.entries(PROBLEMS).find(
      ([name]) => search[name as keyof typeof PROBLEMS] === id,
    )?.[1];
  return (
    <div className={styles.page}>
      <div className={styles.pageTop}>
        <div>
          <h1>{isMain ? "The main shop." : "You also run this shop."}</h1>
          <p className={styles.lead}>
            {isMain
              ? "What you change here is what every new visitor starts with. Shops that are already open keep their own prices."
              : "Change prices, names and stock. The watchers read the same prices, so lower one that you protected and DropBack reacts. Only your copy of the shop changes."}
          </p>
        </div>
      </div>
      <Tabs isMain={isMain} page="products" />
      <ul className={`${styles.items} ${own.shelf}`}>
        {shelf.map((offer) => (
          <Row
            isMain={isMain}
            key={offer.product.id}
            offer={offer}
            problem={problem(offer.product.id)}
            saved={search.saved === offer.product.id}
          />
        ))}
      </ul>
      {!canReturn && (
        <div className={own.return}>
          <p>
            Only this browser can open your shop. Have you paid with a passkey
            before? It opens the shop you had then.
          </p>
          <SignIn className={styles.plain} />
        </div>
      )}
    </div>
  );
}

function Row({
  isMain,
  offer,
  problem,
  saved,
}: {
  isMain: boolean;
  offer: Offer;
  problem?: string;
  saved: boolean;
}) {
  const { hidden, priceCents, product, stock } = offer;
  const { id, lowPriceCents, name, tone } = product;
  return (
    <li id={id}>
      <span className={styles.thumb} style={{ backgroundColor: tone }}>
        <Picture alt="" product={product} sizes="72px" />
      </span>
      <span className={`${styles.itemText} ${own.text}`}>
        <Link href={`/products/${id}`}>{name}</Link>
        <Price offer={offer} />
        <span>
          {hidden
            ? "Not for sale"
            : stock > 0
              ? `${stock} in stock`
              : "Sold out"}
        </span>
      </span>
      {saved && (
        <p className={own.saved} role="status">
          Saved.
        </p>
      )}
      <details className={own.edit} open={problem !== undefined}>
        <summary>
          Change<span className="spoken"> {name}</span>
        </summary>
        <form action={`/api/products/${id}`} method="post">
          {problem && <p role="alert">{problem}</p>}
          {isMain && <input name="shop" type="hidden" value="main" />}
          <label className={own.wide}>
            Name
            <input
              defaultValue={name}
              maxLength={LIMITS.name}
              name="name"
              placeholder={findProduct(id)?.name}
            />
          </label>
          <label>
            Price in dollars
            <input
              defaultValue={(priceCents / 100).toFixed(2)}
              inputMode="decimal"
              name="price"
              required
            />
          </label>
          <label>
            In stock
            <input
              defaultValue={stock}
              inputMode="numeric"
              max={LIMITS.stock}
              min={0}
              name="stock"
              required
              type="number"
            />
          </label>
          <label className={own.check}>
            <input defaultChecked={!hidden} name="for_sale" type="checkbox" />
            For sale
          </label>
          <button className={styles.button} type="submit">
            Save
          </button>
        </form>
      </details>
      {!isMain && priceCents > lowPriceCents && (
        <form action={`/api/products/${id}/drop`} method="post">
          <button className={styles.plain} type="submit">
            <span className="spoken">{name}: </span>Lower to{" "}
            {formatUsd(lowPriceCents)}
          </button>
        </form>
      )}
    </li>
  );
}
