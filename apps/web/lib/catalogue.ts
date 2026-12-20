import type { IconName } from "../app/ui/icons.tsx";

// SIMULATED: these products and their brands do not exist and nothing is
// delivered.
export interface Product {
  id: string;
  brand: string;
  name: string;
  category: CategoryId;
  /** A few words for large type. */
  headline: string;
  /** One sentence. */
  description: string;
  /** The longer text on the product page. */
  about: string;
  features: { icon: IconName; title: string; text: string }[];
  specifications: [name: string, value: string][];
  /** The first one stands for the product everywhere. */
  photos: Photo[];
  /** The photo's own background, for the space around it. */
  tone: string;
  /** Text on `tone` must be white. */
  dark?: boolean;
  priceCents: number;
  /** What "Lower the price" changes the price to. */
  lowPriceCents: number;
}

/** In `public/products`. CREDITS.md records where each one comes from. */
export interface Photo {
  src: string;
  alt: string;
  /** CSS `object-position`: what must stay visible when it is cropped. */
  focus?: string;
}

export const CATEGORIES = [
  {
    id: "light",
    name: "Light",
    line: "For late work and slow mornings.",
    icon: "bulb",
  },
  {
    id: "sound",
    name: "Sound",
    line: "Hear everything, or nothing at all.",
    icon: "sound",
  },
  {
    id: "power",
    name: "Power",
    line: "Fewer cables. Fuller batteries.",
    icon: "bolt",
  },
  {
    id: "desk",
    name: "Desk",
    line: "The things your hands touch all day.",
    icon: "desk",
  },
] as const satisfies {
  id: string;
  name: string;
  line: string;
  icon: IconName;
}[];
export type CategoryId = (typeof CATEGORIES)[number]["id"];

const photo = (name: string, alt: string, focus?: string): Photo => ({
  src: `/products/${name}.jpg`,
  alt,
  focus,
});

export const PRODUCTS: readonly Product[] = [
  {
    id: "keyboard",
    brand: "Tolve",
    name: "Skerry 60 keyboard",
    category: "desk",
    headline: "Small board. Big sound.",
    description:
      "A compact mechanical keyboard with a coiled cable, for desks that also need room for paper.",
    about:
      "The Skerry leaves out the number pad and the arrow block, so your mouse sits closer and your shoulders stay level. Arrows and media keys are on a second layer, printed on the keys.",
    features: [
      {
        icon: "keys",
        title: "Every switch lifts out",
        text: "Pull one out, press another in. No soldering.",
      },
      {
        icon: "layers",
        title: "Nothing is missing",
        text: "Hold one key and the letters become arrows and media keys.",
      },
      {
        icon: "weight",
        title: "It stays where you put it",
        text: "The aluminium case weighs 780 g.",
      },
    ],
    specifications: [
      ["Layout", "60%, US, Mac symbols"],
      ["Switches", "Tactile, quiet, replaceable"],
      ["Keys", "PBT, dye-printed"],
      ["Case", "Aluminium, black"],
      ["Cable", "Coiled USB-C, navy, detachable"],
    ],
    photos: [
      photo(
        "skerry-60",
        "A compact black keyboard with white, slate and pale blue keys, and a coiled navy cable above it",
        "100% 34%",
      ),
    ],
    tone: "#dedede",
    priceCents: 12_000,
    lowPriceCents: 9_500,
  },
  {
    id: "globe",
    brand: "Orrin",
    name: "Moonrise lamp",
    category: "light",
    headline: "A little moon for indoors.",
    description: "A warm globe lamp that glows evenly, with nothing to aim.",
    about:
      "Moonrise is a glass globe resting in a matt white shell. It lights a corner softly enough for a bedroom and brightly enough to read by. Touch the shell to dim it.",
    features: [
      {
        icon: "bulb",
        title: "Warm, all the way down",
        text: "It stays at 2,700 K from full light to almost dark.",
      },
      {
        icon: "touch",
        title: "Touch to dim",
        text: "Rest a finger on the shell until the light is right.",
      },
      {
        icon: "battery",
        title: "Eight hours without a cable",
        text: "Charge it by USB-C and carry it outside.",
      },
    ],
    specifications: [
      ["Light", "420 lumens, 2,700 K"],
      ["Battery", "8 hours at half brightness"],
      ["Material", "Opal glass, painted steel"],
      ["Diameter", "18 cm"],
      ["Charging", "USB-C"],
    ],
    photos: [
      photo(
        "globe-stool",
        "A glowing white globe lamp above a wooden stool, in front of a yellow wall",
        "50% 36%",
      ),
      photo(
        "globe-shelf",
        "The same globe lamp on a white shelf with wooden posts",
        "50% 60%",
      ),
    ],
    tone: "#e3b51c",
    priceCents: 6_400,
    lowPriceCents: 4_900,
  },
  {
    id: "headphones",
    brand: "Nocte",
    name: "Nocte One headphones",
    category: "sound",
    headline: "Quiet, please.",
    description:
      "Closed headphones that take the room away and leave the music.",
    about:
      "Deep, soft cushions do most of the work before any electronics help. The noise cancelling then removes what is left: the fan, the road, the neighbour's drill.",
    features: [
      {
        icon: "mute",
        title: "Silence at a touch",
        text: "Hold the left cup to let the room back in.",
      },
      {
        icon: "battery",
        title: "40 hours",
        text: "A working week on one charge, with noise cancelling on.",
      },
      {
        icon: "refresh",
        title: "Made to be repaired",
        text: "The cushions and the battery come out with one tool.",
      },
    ],
    specifications: [
      ["Type", "Closed, over-ear"],
      ["Battery", "40 hours with noise cancelling"],
      ["Wireless", "Bluetooth 5.4"],
      ["Weight", "262 g"],
      ["In the box", "Case, USB-C cable, 3.5 mm cable"],
    ],
    photos: [
      photo("headphones", "Black over-ear headphones on a black surface"),
    ],
    tone: "#141415",
    dark: true,
    priceCents: 18_900,
    lowPriceCents: 14_900,
  },
  {
    id: "mouse",
    brand: "Tolve",
    name: "Pebble mouse",
    category: "desk",
    headline: "61 grams. You will forget it.",
    description: "A featherweight wireless mouse with a steel wheel.",
    about:
      "A lighter mouse asks less of your wrist. Pebble keeps a full-size shape, loses everything you do not need, and clicks without waking anyone.",
    features: [
      {
        icon: "weight",
        title: "61 grams",
        text: "About as heavy as an egg, and less fragile.",
      },
      {
        icon: "mute",
        title: "Quiet clicks",
        text: "Felt more than heard.",
      },
      {
        icon: "battery",
        title: "Three months a charge",
        text: "Two minutes of charging lasts the afternoon.",
      },
    ],
    specifications: [
      ["Weight", "61 g"],
      ["Sensor", "Up to 26,000 dpi"],
      ["Wireless", "Bluetooth or USB receiver"],
      ["Battery", "90 days"],
      ["Buttons", "5, programmable"],
    ],
    photos: [
      photo("mouse-side", "A white wireless mouse on yellow, from the side"),
      photo("mouse-top", "The same mouse from above"),
      photo("mouse-close", "The mouse's steel wheel, close up"),
    ],
    tone: "#e6de2f",
    priceCents: 4_900,
    lowPriceCents: 3_900,
  },
  {
    id: "speaker",
    brand: "Nocte",
    name: "Pocket speaker",
    category: "sound",
    headline: "Hangs around.",
    description: "A palm-sized speaker with a strap, for kitchens and tents.",
    about:
      "It is the size of a bar of soap and loud enough for a picnic. Hang it from a tap, a tree or a backpack. Rain is fine.",
    features: [
      {
        icon: "drop",
        title: "Rinse it under the tap",
        text: "Dust, sand and water stay outside.",
      },
      {
        icon: "battery",
        title: "16 hours",
        text: "From breakfast until everybody goes home.",
      },
      {
        icon: "sound",
        title: "Better in pairs",
        text: "Two of them find each other and play in stereo.",
      },
    ],
    specifications: [
      ["Battery", "16 hours"],
      ["Protection", "IP67"],
      ["Wireless", "Bluetooth 5.4"],
      ["Weight", "268 g"],
      ["Charging", "USB-C"],
    ],
    photos: [
      photo(
        "speaker",
        "A small oval grey speaker with a woven strap",
        "38% 50%",
      ),
    ],
    tone: "#e5e1dc",
    priceCents: 5_800,
    lowPriceCents: 4_500,
  },
  {
    id: "clock",
    brand: "Orrin",
    name: "Twin-bell alarm clock",
    category: "light",
    headline: "Leave your phone in the kitchen.",
    description: "Two real bells, one real hammer and no notifications.",
    about:
      "A clock by the bed means the phone can sleep elsewhere. The hands glow for a while after you switch off the light, and the bells are impossible to ignore.",
    features: [
      {
        icon: "bell",
        title: "Two steel bells",
        text: "No app, no snooze menu, no excuses.",
      },
      {
        icon: "mute",
        title: "No ticking",
        text: "The second hand sweeps instead.",
      },
      {
        icon: "battery",
        title: "One AA battery",
        text: "It lasts about a year.",
      },
    ],
    specifications: [
      ["Size", "12 × 17 × 6 cm"],
      ["Movement", "Silent quartz"],
      ["Power", "1 × AA, included"],
      ["Material", "Painted steel, brass, glass"],
      ["Colour", "Mint"],
    ],
    photos: [photo("clock", "A mint green twin-bell alarm clock", "50% 50%")],
    tone: "#ffffff",
    priceCents: 2_800,
    lowPriceCents: 2_200,
  },
  {
    id: "lamp",
    brand: "Orrin",
    name: "Reach desk lamp",
    category: "light",
    headline: "Points where you do.",
    description: "A flexible neck, a steady base and light without glare.",
    about:
      "Bend the neck and it stays. The deep shade keeps the bulb out of your eyes, and the weighted foot has room for pens.",
    features: [
      {
        icon: "bulb",
        title: "Three kinds of white",
        text: "Cool for drawing, neutral for work, warm for evenings.",
      },
      {
        icon: "touch",
        title: "One dial",
        text: "Turn it to dim. Press it to change the colour.",
      },
      {
        icon: "weight",
        title: "Steady",
        text: "1.4 kg of base, so a nudge does nothing.",
      },
    ],
    specifications: [
      ["Light", "700 lumens, 2,700 to 5,000 K"],
      ["Height", "46 cm"],
      ["Material", "Powder-coated steel"],
      ["Cable", "1.8 m"],
      ["Bulb", "LED, replaceable"],
    ],
    photos: [
      photo(
        "task-lamp",
        "A grey desk lamp beside a window, with sunlight on the wall",
        "66% 50%",
      ),
    ],
    tone: "#d6cfae",
    priceCents: 7_900,
    lowPriceCents: 6_200,
  },
  {
    id: "microphone",
    brand: "Nocte",
    name: "Booth microphone",
    category: "sound",
    headline: "Sound like you are in the room.",
    description: "A studio microphone with its own arm and shock mount.",
    about:
      "Booth hears the person in front of it and little else. The spring mount stops typing from reaching the recording, and the arm folds away when the call is over.",
    features: [
      {
        icon: "mic",
        title: "Hears one direction",
        text: "Your voice, not your keyboard.",
      },
      {
        icon: "layers",
        title: "Floats on springs",
        text: "Bumps on the desk stay on the desk.",
      },
      {
        icon: "plug",
        title: "One USB-C cable",
        text: "No drivers and no mixer.",
      },
    ],
    specifications: [
      ["Pattern", "Cardioid"],
      ["Quality", "24-bit, 96 kHz"],
      ["Connection", "USB-C"],
      ["Arm", "Reaches 75 cm"],
      ["In the box", "Arm, clamp, shock mount"],
    ],
    photos: [
      photo(
        "microphone",
        "A black studio microphone in a spring mount, on an arm",
        "50% 74%",
      ),
    ],
    tone: "#c3c3c4",
    priceCents: 8_900,
    lowPriceCents: 6_900,
  },
  {
    id: "charger",
    brand: "Volta & Sons",
    name: "Landing charger",
    category: "power",
    headline: "Put it down. It is charging.",
    description: "A soft white disc that charges your phone without a plug.",
    about:
      "No aiming and no blinking lights. The surface has a little grip, so your phone does not slide off in the night.",
    features: [
      {
        icon: "bolt",
        title: "15 watts",
        text: "Half a battery in about 40 minutes.",
      },
      {
        icon: "layers",
        title: "Works through a case",
        text: "Up to 5 mm thick.",
      },
      {
        icon: "eye",
        title: "No night light",
        text: "Nothing on it glows. Your bedroom stays dark.",
      },
    ],
    specifications: [
      ["Power", "Up to 15 W, Qi2"],
      ["Diameter", "10 cm"],
      ["Cable", "USB-C, 1.5 m"],
      ["Material", "Silicone, recycled plastic"],
    ],
    photos: [
      photo("charger", "A round white wireless charger on a wooden table"),
    ],
    tone: "#bd8a55",
    priceCents: 2_400,
    lowPriceCents: 1_900,
  },
  {
    id: "power-bank",
    brand: "Volta & Sons",
    name: "Slab power bank",
    category: "power",
    headline: "Two days in your bag.",
    description: "20,000 mAh and a cable for every phone in the car.",
    about:
      "Slab charges three things at once and tells you honestly how much is left. It is thin enough for a laptop sleeve and allowed on planes.",
    features: [
      {
        icon: "battery",
        title: "Four phone charges",
        text: "Or one laptop, in a hurry.",
      },
      {
        icon: "plug",
        title: "Three at once",
        text: "The braided cable splits three ways.",
      },
      {
        icon: "bolt",
        title: "30 watts",
        text: "Fast in both directions.",
      },
    ],
    specifications: [
      ["Capacity", "20,000 mAh, 74 Wh"],
      ["Output", "30 W, USB-C and USB-A"],
      ["Weight", "390 g"],
      ["In the box", "Three-way braided cable"],
    ],
    photos: [
      photo(
        "power-bank",
        "A white power bank on concrete under a black three-way cable",
        "42% 50%",
      ),
    ],
    tone: "#a3a7aa",
    priceCents: 3_800,
    lowPriceCents: 2_900,
  },
  {
    id: "plant",
    brand: "Halfwatt",
    name: "Desk succulent",
    category: "desk",
    headline: "Thrives on neglect.",
    description: "A small succulent in a faceted white pot. Hard to kill.",
    about:
      "Water it when you remember, which should be about twice a month. It likes a window but does not insist.",
    features: [
      {
        icon: "drop",
        title: "Twice a month",
        text: "A few spoons of water is plenty.",
      },
      {
        icon: "leaf",
        title: "Grown slowly",
        text: "It will fit this pot for about two years.",
      },
    ],
    specifications: [
      ["Plant", "Echeveria"],
      ["Pot", "Glazed ceramic, 8 cm"],
      ["Light", "Bright, not direct"],
      ["Water", "Every two weeks"],
    ],
    photos: [
      photo("succulent", "A green succulent in a white faceted pot on peach"),
    ],
    tone: "#f5d5b8",
    priceCents: 900,
    lowPriceCents: 720,
  },
  {
    id: "mug",
    brand: "Halfwatt",
    name: "Stoneware mugs",
    category: "desk",
    headline: "A matching pair.",
    description: "Two cream mugs that hold 350 ml and keep their heat.",
    about:
      "Thick walls keep the coffee warm, and the handle fits four fingers. There are two, because somebody always visits.",
    features: [
      {
        icon: "cup",
        title: "350 ml each",
        text: "A proper cup, with room for milk.",
      },
      {
        icon: "refresh",
        title: "Machine safe",
        text: "Dishwasher, microwave and oven.",
      },
    ],
    specifications: [
      ["Holds", "350 ml"],
      ["Material", "Glazed stoneware"],
      ["Colour", "Cream"],
      ["In the box", "2 mugs"],
    ],
    photos: [photo("mugs", "Two cream mugs on a round white table", "50% 66%")],
    tone: "#cfccc6",
    priceCents: 800,
    lowPriceCents: 640,
  },
  {
    id: "cable",
    brand: "Volta & Sons",
    name: "Braided 3-in-1 cable",
    category: "power",
    headline: "One cable. Everybody's phone.",
    description: "Three tips on one orange braid you will not lose.",
    about:
      "USB-C, Lightning and Micro-USB on a single cable. The braid does not tangle, and nobody will mistake it for theirs.",
    features: [
      {
        icon: "plug",
        title: "Three tips",
        text: "USB-C, Lightning and Micro-USB.",
      },
      {
        icon: "refresh",
        title: "Bent 10,000 times",
        text: "The braid gives. The wires inside do not break.",
      },
    ],
    specifications: [
      ["Length", "1.2 m"],
      ["Power", "Up to 15 W"],
      ["Tips", "USB-C, Lightning, Micro-USB"],
      ["Colour", "Orange"],
    ],
    photos: [
      photo("cable", "Four orange braided cable ends on blue", "50% 40%"),
    ],
    tone: "#4fb3e2",
    priceCents: 700,
    lowPriceCents: 560,
  },
  {
    id: "notebook",
    brand: "Halfwatt",
    name: "Lined notebook",
    category: "desk",
    headline: "Never needs charging.",
    description: "192 cream pages that lie flat, in a soft black cover.",
    about:
      "Ink does not show through, the pages open flat, and the battery life is excellent.",
    features: [
      {
        icon: "page",
        title: "Lies flat",
        text: "Sewn, not glued.",
      },
      {
        icon: "pen",
        title: "Likes fountain pens",
        text: "Thick paper, 100 g per square metre.",
      },
    ],
    specifications: [
      ["Size", "A5"],
      ["Pages", "192, lined"],
      ["Paper", "100 g/m², cream"],
      ["Cover", "Soft, black"],
    ],
    photos: [
      photo("notebook", "An open lined notebook with a black pen", "50% 40%"),
    ],
    tone: "#fbfbfb",
    priceCents: 600,
    lowPriceCents: 480,
  },
  {
    id: "pencil",
    brand: "Halfwatt",
    name: "White pencils",
    category: "desk",
    headline: "Undo is at the other end.",
    description: "Six soft graphite pencils in plain white cedar.",
    about:
      "A soft, dark line that sharpens cleanly. We painted them white because your desk has enough going on.",
    features: [
      {
        icon: "pen",
        title: "2B graphite",
        text: "Dark without pressing.",
      },
      {
        icon: "leaf",
        title: "Cedar",
        text: "Sharpens without splinters, and smells right.",
      },
    ],
    specifications: [
      ["Hardness", "2B"],
      ["Wood", "Cedar"],
      ["In the box", "6 pencils"],
    ],
    photos: [photo("pencil", "The tip of a white pencil on white", "50% 78%")],
    tone: "#e9e9ea",
    priceCents: 400,
    lowPriceCents: 320,
  },
];

/** Products that we no longer sell, but that somebody may have bought. */
const PAST_NAMES: Record<string, string> = { socks: "Wool socks" };

/** What a shop starts with, of every product. */
export const STARTING_STOCK = 25;

export const findProduct = (id: string) =>
  PRODUCTS.find((product) => product.id === id);
/** Also for an order, which keeps the name it was sold under. */
export const orderName = (order: { name?: string; product: string }) =>
  order.name ?? productName(order.product);
/** The product as it was when it was sold. */
export function soldAs(order: { name?: string; product: string }) {
  const product = findProduct(order.product);
  return product && { ...product, name: orderName(order) };
}
export const productName = (id: string) =>
  findProduct(id)?.name ?? PAST_NAMES[id] ?? "Your purchase";

/** A fixed listing for testing price proofs. Its price never changes. */
export const SAMPLE_LISTING = {
  id: "kb-7f3a",
  product: "keyboard",
  priceCents: 12_000,
};
