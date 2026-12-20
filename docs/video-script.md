# The video

1:59, at most 2:45 allowed. 1920 × 1080, with a spoken text and captions. The file is `video/dropback-demo.mp4`; it is not in Git because of its size.

## How it was made, on 20 December 2026

- A script recorded Chrome while it used the live site, `https://drop-back.app`. The purchase, both checks and the payout in the picture are one real journey on the test network, paid by the site's own watchers and keeper.
- The passkey was **simulated**, because a script has no finger. The video says so on the screen. The same journey with a real passkey, on a phone, is in `BUILD_LOG.md`.
- The voice is the Mac's built-in one, not a person.
- Waits were cut. The longer cuts carry the label "Wait shortened"; pages that loaded for a moment were cut without one.
- The terminal shows the real output of a `pnpm demo` run, without its waits and most of its links. The forged reading comes from that same run.

We buy the $8.00 mugs and not the $120.00 keyboard, because the live site protects purchases up to $10.00. A judge can repeat exactly what they saw.

## What it shows and says

| Time | Screen | Voice |
|---|---|---|
| 0:00 | `/dropback`: the price slides from $120.00 to $95.00, and "$25 back to you" appears | You buy a keyboard for $120. Next week it costs $95. Nobody tells you. DropBack notices, and sends you the $25. |
| 0:10 | `/products/mug`: **Buy now**, then **Pay $8.00** | This is our demonstration shop, live on Stellar's test network. You pay with a passkey: your fingerprint or your face. No extension, and no seed phrase. The payment is a real transaction, in test money. |
| 0:24 | The order page: **Protect this purchase**, then "You are covered." | One more touch protects the purchase. The shop signs a receipt, and a contract sets aside the most it could owe you. Here, two dollars. |
| 0:32 | The protection: **Lower the price to $6.40**, then the first check | In this demo you also run the shop, so you can lower the price yourself. Nobody reports that to the contract. Watchers read the shop's public price, and two of three must sign the same number. |
| 0:44 | `/dropback`, "Go on, try to cheat": one watcher says $1.00, the others do not agree | What if a watcher lies? One signature is not enough. The contract refuses. |
| 0:50 | Stellar Expert: the forged reading of a `pnpm demo` run, "Failed" | And this was a real attempt: genuine signatures, with the price changed to one dollar. The network rejected it. |
| 0:57 | The countdown to the second check | One low price could be a mistake, so we check twice. The demo waits 60 seconds. The real rule is 24 hours, and we run that version too. |
| 1:07 | "The price fell to $6.40. We have sent you $1.60." | There it is. $1.60, sent to the shopper's wallet. There was no form to fill in, and nobody had to approve it. |
| 1:15 | **See the proof**, then the payout on Stellar Expert, "Successful" | Every step is a public record. Anyone can make the claim for you, and the money can only go to the buyer. |
| 1:23 | `/pool` | Payouts come from this pool. The shop sends it 5% of every payment. Each possible payout is set aside first, and new protections stop at 80%. |
| 1:33 | `/pool`: "What is simulated" and "How a price is proven here" | To be clear: the shop is invented, and the 5% is our assumption. And today, our own team runs all the watchers. The product needs three independent ones. |
| 1:43 | The output of a real `pnpm demo` run, shortened | You can check all of it. One command makes new contracts, pays out exactly 25 test dollars, and shows a forged price, and a second claim, fail. |
| 1:54 | The two addresses | DropBack. The price fell. The difference is yours. |

## To publish it

1. Watch it once with sound and once without.
2. Upload it, and open its link in a private window.
3. Put the link at the top of `README.md` and in the submission.
