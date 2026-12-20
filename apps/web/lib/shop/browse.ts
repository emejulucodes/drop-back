import type { Offer } from "./store.ts";

export const SORTS = [
  { id: "featured", name: "Our order" },
  { id: "price-up", name: "Price, low to high" },
  { id: "price-down", name: "Price, high to low" },
  { id: "name", name: "Name, A to Z" },
] as const;

export const PRICE_RANGES = [
  { id: "under-10", name: "Under $10", from: 0, to: 999 },
  { id: "10-50", name: "$10 to $50", from: 1_000, to: 5_000 },
  { id: "over-50", name: "Over $50", from: 5_001, to: Infinity },
] as const;

/** From here on, a product page and its card say how many are left. */
export const FEW_LEFT = 5;

type SortId = (typeof SORTS)[number]["id"];
type RangeId = (typeof PRICE_RANGES)[number]["id"];

export interface Choice {
  q: string;
  category?: string;
  price?: RangeId;
  sort: SortId;
  inStock: boolean;
}

/** Reads the shop's address. Anything unknown counts as not chosen. */
export function readChoice(params: Record<string, string | undefined>): Choice {
  const sort =
    params.sort === "price" // older links
      ? "price-up"
      : SORTS.find(({ id }) => id === params.sort)?.id;
  return {
    q: (params.q ?? "").trim().slice(0, 60),
    category: params.category,
    price: PRICE_RANGES.find(({ id }) => id === params.price)?.id,
    sort: sort ?? "featured",
    inStock: params.stock === "1",
  };
}

/** The shop's address for a choice, without what is not chosen. */
export function choiceAddress(choice: Choice): string {
  const query = new URLSearchParams();
  if (choice.q) query.set("q", choice.q);
  if (choice.category) query.set("category", choice.category);
  if (choice.price) query.set("price", choice.price);
  if (choice.sort !== "featured") query.set("sort", choice.sort);
  if (choice.inStock) query.set("stock", "1");
  return query.size > 0 ? `/shop?${query}` : "/shop";
}

/** Every word must appear in the product's name, brand, words or department. */
export function matches(offer: Offer, q: string, departmentName = ""): boolean {
  const { product } = offer;
  const text = [
    product.name,
    product.brand,
    product.headline,
    product.description,
    departmentName,
  ]
    .join(" ")
    .toLowerCase();
  return q
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .every((word) => text.includes(word));
}

export function browse(
  offers: Offer[],
  choice: Choice,
  departmentName: (id: string) => string = () => "",
): Offer[] {
  const range = PRICE_RANGES.find(({ id }) => id === choice.price);
  const found = offers.filter(
    (offer) =>
      (!choice.category || offer.product.category === choice.category) &&
      (!range ||
        (offer.priceCents >= range.from && offer.priceCents <= range.to)) &&
      (!choice.inStock || offer.stock > 0) &&
      matches(offer, choice.q, departmentName(offer.product.category)),
  );
  const order: Record<SortId, (a: Offer, b: Offer) => number> = {
    featured: () => 0,
    "price-up": (a, b) => a.priceCents - b.priceCents,
    "price-down": (a, b) => b.priceCents - a.priceCents,
    name: (a, b) => a.product.name.localeCompare(b.product.name, "en"),
  };
  return found.sort(order[choice.sort]);
}
