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
  brand?: string;
  /** The longer text on the product page. */
  about?: string;
  specifications?: [name: string, value: string][];
  /** In `public/products`. CREDITS.md records where each one comes from. */
  photo?: { src: string; width: number; height: number; alt: string };
}

export const PRODUCTS: readonly Product[] = [
  {
    id: "keyboard",
    brand: "Tolve",
    name: "Skerry 60 keyboard",
    description:
      "A small mechanical keyboard with a coiled cable, for desks that also need room for paper.",
    about:
      "The Skerry leaves out the number pad and the arrow block, so your mouse sits closer and your shoulders stay level. Arrows and media keys are on a second layer, printed on the keys. The case is heavy enough not to slide.",
    specifications: [
      ["Layout", "60%, US, Mac symbols"],
      ["Switches", "Tactile, quiet, replaceable"],
      ["Keys", "PBT, dye-printed"],
      ["Case", "Aluminium, black"],
      ["Cable", "Coiled USB-C, navy, detachable"],
    ],
    photo: {
      src: "/products/skerry-60.jpg",
      width: 1600,
      height: 1934,
      alt: "A compact black keyboard with white, slate and pale blue keys, and a coiled navy cable above it",
    },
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
