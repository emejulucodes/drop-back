// SIMULATED: these products do not exist and nothing is delivered.
export interface Product {
  id: string;
  name: string;
  description: string;
  priceCents: number;
  /** What "Drop price" changes the price to. */
  lowPriceCents: number;
  /** Pays out 25 USDC, so it would quickly empty a public pool. */
  videoOnly?: boolean;
}

export const PRODUCTS: readonly Product[] = [
  {
    id: "keyboard",
    name: "Mechanical keyboard",
    description: "Compact layout, quiet switches and a solid aluminium case.",
    priceCents: 12_000,
    lowPriceCents: 9_500,
    videoOnly: true,
  },
  {
    id: "plant",
    name: "Desk plant",
    description: "A small succulent in a clay pot. Hard to kill.",
    priceCents: 900,
    lowPriceCents: 720,
  },
  {
    id: "mug",
    name: "Stoneware mug",
    description: "Holds 350 ml and keeps its heat.",
    priceCents: 800,
    lowPriceCents: 640,
  },
  {
    id: "cable",
    name: "Braided USB-C cable",
    description: "Two metres long, for charging and data.",
    priceCents: 700,
    lowPriceCents: 560,
  },
  {
    id: "notebook",
    name: "Dotted notebook",
    description: "160 pages that lie flat.",
    priceCents: 600,
    lowPriceCents: 480,
  },
  {
    id: "socks",
    name: "Wool socks",
    description: "One warm pair.",
    priceCents: 500,
    lowPriceCents: 400,
  },
];

/** The live site shows the $120.00 item only while the video is recorded. */
export function visibleProducts(
  env: Record<string, string | undefined>,
): Product[] {
  const showAll = env.NODE_ENV !== "production" || env.SHOW_VIDEO_ITEM === "1";
  return PRODUCTS.filter((product) => showAll || !product.videoOnly);
}

/** A fixed listing for testing price proofs. Its price never changes. */
export const SAMPLE_LISTING = { id: "kb-7f3a", priceCents: 12_000 };
