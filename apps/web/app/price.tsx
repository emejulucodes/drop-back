import { formatUsd } from "../lib/format.ts";
import type { Offer } from "../lib/store.ts";

export function Price({ offer }: { offer: Offer }) {
  const { priceCents: now, product } = offer;
  return (
    <p className="price">
      {formatUsd(now)}{" "}
      {now < product.priceCents && <s>{formatUsd(product.priceCents)}</s>}
    </p>
  );
}
