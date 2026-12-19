# Design

Two brands share one website. **Halfwatt** is a small shop for desk and home electronics: large photographs, short sentences, quiet controls. **DropBack** is the price protection inside it: one smooth price line, and the money that opens under it. A visitor should see that DropBack could sit in any shop.

Nothing here may promise more than the contracts do. If a design needs a number, the number comes from a contract or the database. The one example, the movable price, says that it is an example and uses the real rules in `apps/web/lib/rules.ts`.

## What makes each brand itself

| | Halfwatt | DropBack |
|---|---|---|
| Signature | A photograph that fills its space | The curve |
| Type | Geist, tight and large | Figtree, round and bold |
| Colour | None of its own. It comes from the products | Ink, warm yellow, and green for money |
| Corners | 12 to 24 px | 24 to 44 px; buttons and controls are fully round; soft shadows instead of edges |
| Surprise | The room dims and the lamp stays lit; the alarm clock tells the right time | The visitor moves the price and watches the money appear |

Each product has a `tone`: the colour of its photograph's background. The page around the photograph takes that colour, so that the picture has no edge.

## The curve

DropBack's signature is the price, drawn as one smooth line across the whole page. A dot marks the purchase. If the line falls below the price paid, the space that opens between them is the shopper's money.

```
        You paid $120
  ╭─╮  ●┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄┄   dotted: the price paid
 ─╯ ╰──╯╲      ╭─────╮
         ╲     │ $25 │       green: the shopper's money
          ╲    ╰─────╯
           ╰──────────────   ink: the price now
```

**Rule: the space is solid green only when the money has moved.** The amount and the prices are always written beside the drawing, so it is never the only way to read them.

| State | Line | Space below the price paid |
|---|---|---|
| Watching | Level | Pale green down to our limit: what is set aside |
| Checking | Fallen | Pale green: "if both agree" |
| Paid | Fallen | Solid green: "sent to you" |
| Ended | Level | Grey |

A fall beyond our limit is grey, because we do not pay it. Six round steps below the curve show what has happened, with the public record of each.

## Colour

| Name | Value | Use |
|---|---|---|
| Ink | `#14213A` | Text, lines, buttons |
| White | `#FFFFFF` | Background |
| Cool grey | `#EEF1F4` | Quiet areas, controls |
| Yellow | `#FFD21F` | The price below its line, the current step. Pale `#FFF3B8` for panels. Text on it is always ink |
| Old price | `#C8201A` | Only a price that no longer applies |
| Money paid | `#0B7A4B` | Money that comes back. Pale `#CDEADB` until it has been paid |
| Quiet ink | `#4C5770` | Second-level text, on white or cool grey |
| Line | `#C5CCD6` | Dividing lines |

Halfwatt has no accent colour of its own: graphite `#1A1B1E`, quiet grey `#5D5F66`, wash `#F4F4F3` and white.

Errors use ink on a quiet panel and plain words. They do not use red, which means "old price" here.

## Type

Sizes grow with the window between the two values.

| Use | Phone | Desktop |
|---|---|---|
| Payout amount | 104 px | 300 px |
| Shop's opening headline | 50 px | 104 px |
| DropBack's page heading | 44 px | 84 px |
| Amount on the curve | 34 px | 64 px |
| Shop's page heading | 38 px | 72 px |
| Section heading | 30 to 36 px | 62 px |
| Text | 17 px | 17 px |
| Small text | 14 px | 14 px, never smaller |

Figures are tabular, so they line up.

## Space and layout

- Content is at most 1,280 px wide. Photographs may run to the edge of the window.
- In the shop, group things with lines and space. DropBack may use soft panels, but not a panel around everything.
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
| Curve | Draws itself from left to right, then the amount appears. It falls smoothly when the price changes | The moment that the product is about |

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
