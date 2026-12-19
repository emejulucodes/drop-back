# Design

Two brands share one website. **Halfwatt** is a small shop for desk and home electronics: large photographs, short sentences, quiet controls. **DropBack** is the price protection inside it: ink, yellow and one very large price. A visitor should see that DropBack could sit in any shop.

Nothing here may promise more than the contracts do. If a design needs a number, the number comes from a contract or the database. The one example, the movable price, says that it is an example and uses the real rules in `apps/web/lib/rules.ts`.

## What makes each brand itself

| | Halfwatt | DropBack |
|---|---|---|
| Signature | A photograph that fills its space | The shelf label |
| Type | Geist, tight and large | Archivo; condensed and heavy for prices |
| Colour | None of its own. It comes from the products | Ink and label yellow |
| Corners | 12 to 24 px | Square, with 2 px ink edges |
| Surprise | The room dims and the lamp stays lit; the alarm clock tells the right time | The price turns over when both checks agree |

Each product has a `tone`: the colour of its photograph's background. The page around the photograph takes that colour, so that the picture has no edge.

## The label

DropBack's signature is the price label on a shop's shelf. It hangs from a dark rail, and it changes as the protection progresses. A line of six steps below it shows what has happened, with the public record of each step.

```
━━━━━━━━━━━━━━━━━━━━━━━━━━━━  rail: ink
┌──────────────────────────┐
│ Skerry 60          $120.00 │  white: product; old price, red and struck out
├──────────────────────────┤
│ Price now                │  yellow: one price, very large, ink
│ $95⁰⁰                    │
├────────────┬─────────────┤
│ 1st check  │ 2nd check   │  white: the two checks
│ $95.00     │ $95.00      │
└────────────┴─────────────┘
│ $25.00 sent to you       │  green: only after the money has moved
```

**Rule: the large price changes only when it is proven.** A lower price that the shop has set, but nobody has checked, is described in words beside the label.

| State | Large price | Checks | Rest |
|---|---|---|---|
| Watching | Price paid | Both empty | Yellow |
| Checking | Price paid | First filled in; the second counts down | Yellow |
| Confirmed | New price | Both filled in | Flips once. The old price appears, struck out |
| Paid | New price | Both filled in | Green strip with the amount |
| Ended | Price paid | Empty | Grey instead of yellow |

## Colour

| Name | Value | Use |
|---|---|---|
| Ink | `#14213A` | Text, rail, buttons |
| White | `#FFFFFF` | Background |
| Cool grey | `#EEF1F4` | Quiet areas, ended labels |
| Label yellow | `#FFD21F` | The label's price and small pieces of it. Text on it is always ink |
| Old price | `#C8201A` | Only a price that no longer applies |
| Money paid | `#0B7A4B` | Only money that has reached the shopper |
| Quiet ink | `#4C5770` | Second-level text, on white or cool grey |
| Line | `#C5CCD6` | Dividing lines |

Halfwatt has no accent colour of its own: graphite `#1A1B1E`, quiet grey `#5D5F66`, wash `#F4F4F3` and white.

Errors use ink, a thick left line and plain words. They do not use red, which means "old price" here.

## Type

Sizes grow with the window between the two values.

| Use | Phone | Desktop |
|---|---|---|
| Payout amount | 218 px | 440 px |
| Opening headline | 50 px | 104 px |
| Price in the movable example | 133 px | 168 px |
| Label price | 112 px | 136 px |
| Page heading | 38 px | 72 px |
| Section heading | 30 px | 60 px |
| Text | 17 px | 17 px |
| Small text | 14 px | 14 px, never smaller |

In large prices the cents are raised and small, as on a shelf label. Screen readers hear the whole price. Figures are tabular, so they line up.

## Space and layout

- Content is at most 1,280 px wide. Photographs may run to the edge of the window.
- Group things with lines and space. Only the label and DropBack's panel on the order page are boxes.
- Phone first, at 390 px. At 1,440 px the layout changes; it is not a stretched phone.
- A page never ends in an empty half. If a list leaves a gap, something useful fills it.

## Motion

| Where | What | Why |
|---|---|---|
| Opening scene | The room dims over 900 ms | It shows what the lamp does |
| Alarm clock | Hands follow the visitor's own time | It shows that the shop is live |
| Products and large pictures | Rise or grow a little as they scroll into view | They arrive instead of appearing |
| Bag | The number jumps when something is added | It confirms the press |
| Current step | A slow yellow pulse | Something is happening now |
| Label | Turns over once, 900 ms, when both checks agree | The moment that the product is about |

People who prefer less movement get the final state at once. The scrolling effects use only CSS, and browsers without it show a still page.

## Words

Write like a helpful shop assistant: short, exact and calm.

| Write | Not |
|---|---|
| The price fell to $95.00. We have sent you $25.00. | Claim transaction successfully executed |
| We check once more in 41 seconds. | Awaiting second attestation |
| See the proof | View on blockchain explorer |
| The most we can pay is $30.00. | Cap: 2,500 bps |

- Dollars first. Addresses, contracts and transaction links sit behind "See the proof".
- State limits before a button, not after it.
- Say what is happening, what happens next, and when.
- tUSDC is our test money. Say so wherever money has moved.
- No slogans, invented reviews, customer counts or partner logos.

## Icons

Our own line icons in `app/ui/icons.tsx`, on a 24 px grid with 1.6 px lines. They decorate words and never replace them, except the bag, the orders and the menu in the header, which have a spoken name.

## Every page

- "Stellar testnet; no real money" is always visible at the top.
- WCAG 2.2 AA: contrast of 4.5 to 1 for text, visible focus, labelled fields, targets at least 44 px high on phones.
- Loading, empty, error and success states for every page that loads data. Order pages open even when the Stellar network does not answer.
- Test: without the logo, is it still recognisable?

## Photographs

One subject on a plain background, in natural or strong single colours. No visible brand: small marks are retouched, as the licence allows. `CREDITS.md` records the source of each photograph and what we changed.
