import type { ShelfItem } from "./repository.ts";

/** Also the most that the browser's own checks allow. */
export const LIMITS = { name: 60, stock: 999, dollars: 1_000 } as const;

export type ShelfProblem = "name" | "price" | "stock";

/** Reads what an owner typed. Prices never pass through a decimal number. */
export function readShelfForm(
  product: string,
  form: FormData,
): ShelfItem | ShelfProblem {
  const text = (name: string) => String(form.get(name) ?? "").trim();
  const name = text("name");
  if (name.length > LIMITS.name || /\p{C}/u.test(name)) return "name";
  const [, dollars = "", cents = ""] =
    /^\$?(\d{1,4})(?:\.(\d{1,2}))?$/.exec(text("price")) ?? [];
  const priceCents = Number(dollars) * 100 + Number(cents.padEnd(2, "0"));
  if (priceCents < 1 || priceCents > LIMITS.dollars * 100) return "price";
  const stock = text("stock");
  if (!/^\d{1,3}$/.test(stock)) return "stock";
  return {
    product,
    priceCents,
    stock: Number(stock),
    ...(name && { name }),
    ...(!form.has("for_sale") && { hidden: true as const }),
  };
}
