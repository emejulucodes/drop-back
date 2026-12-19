# Design

Two brands share one website. **Halfwatt** is a small shop for desk and home electronics. **DropBack** is the price protection inside it. A visitor should see that DropBack could sit in any shop.

Nothing here may promise more than the contracts do. If a design needs a number, the number comes from a contract or the database.

## The label

DropBack's signature is the price label on a shop's shelf. It hangs from a dark rail, and it changes as the protection progresses.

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

Halfwatt has no accent colour of its own: graphite `#222326`, photo grey `#E4E4E5` and white. Its colour comes from the products. That leaves yellow to DropBack.

Errors use ink, a thick left line and plain words. They do not use red, which means "old price" here.

## Type

**DropBack: Archivo.** Condensed (width 62 to 75) and heavy for prices; normal width for reading. Figures are always tabular, so they line up.

**Halfwatt: Familjen Grotesk.** A different voice, so that the two brands do not merge.

| Use | Phone | Desktop |
|---|---|---|
| Payout amount | 230 px | 480 px |
| Label price | 112 px | 136 px |
| Page heading | 32 px | 48 px |
| Section heading | 20 px | 22 px |
| Text | 17 px | 17 px |
| Small text | 14 px | 14 px, never smaller |

In large prices the cents are raised and small, as on a shelf label. Screen readers hear the whole price.

## Space and shape

- Steps: 4, 8, 12, 16, 24, 32, 48, 72, 112 px.
- DropBack has square corners and 2 px ink edges on the label, 1 px lines elsewhere. Halfwatt rounds its buttons by 8 px.
- Group things with lines and space. Only the label is a box.
- Phone first, at 390 px. At 1440 px the layout changes; it is not a stretched phone.

## Motion

One moment: when both checks agree, the yellow part turns over to the new price, and the green strip slides out with the difference. 900 ms, once. With reduced motion the final state simply appears. Nothing else moves, except the seconds of a countdown.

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

## Every page

- "Stellar testnet; no real money" is always visible at the top.
- WCAG 2.2 AA: contrast of 4.5 to 1 for text, visible focus, labelled fields, targets at least 44 px high on phones.
- Loading, empty, error and success states for every page that loads data.
- Test: without the logo, is it still recognisable?

## Photographs

Seen from above, on a plain pale surface, with no visible brand. They may run off the edge of the page. `CREDITS.md` records the source of each one.
