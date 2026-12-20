# Video script

Maximum 2:45. The plan's order is kept: the problem, protect, the proof, the payout, the pool, the code.

The voice says about 320 words, which fits at a calm pace. Everything on the screen is real: the live site, the test network, and `pnpm demo`.

**One change from the plan.** The live site protects purchases up to $10.00, and a new wallet gets $10.00. So we buy the $8.00 mugs there and receive $1.60. The $120.00 to $95.00 story is in the opening example and, for real, in the terminal. A judge can then repeat exactly what they saw.

## Before you record

1. **A new Chrome profile** with the window at 1440 × 900 and the zoom at 100%. A new profile has no orders and gets a new wallet.
2. Check that `https://drop-back.app/status` says that everything works.
3. In a terminal with large letters, run `pnpm demo` once and leave its last screen open. Open the link under "forged $1.00 reading rejected" in a tab.
4. Open these tabs in order: `drop-back.app/dropback`, `drop-back.app/products/mug`, the forged reading, `drop-back.app/pool`, and the GitHub page.
5. Turn off notifications. Do not show `.env`, email or other tabs.
6. Rehearse once, and look at whether the fingerprint window appears in the recording. If it does not, say that you are touching the sensor.

**At most three takes a day:** one internet address gets test money for three new wallets a day.

## The script

| Time | Do this | Say this |
|---|---|---|
| 0:00 | `/dropback`. It opens at $95.00 and "$25 back to you". Drag "Move the price" up to $120.00, then slowly back down | You buy a keyboard for 120 dollars. Next week it costs 95. Nobody tells you. DropBack notices, and sends you the 25 dollars. |
| 0:15 | `/products/mug`. Press **Buy now**, then **Pay with my fingerprint or face**, and touch the sensor | This is a demonstration shop on Stellar's test network. I pay with my fingerprint. No extension, no seed phrase. The payment is a real transaction in test money. |
| 0:28 | On the order page, press **Protect this purchase**, and touch the sensor | One more touch protects it. The shop signs a receipt, and the contract sets aside the most it could owe me: two dollars. |
| 0:40 | Open the protection. Press **Lower the price to $6.40**. "First check" fills in | In this demo I also run the shop, so I lower the price myself. Nobody reports that to the contract. Watchers read the shop's public price, and two of three must sign the same number. |
| 0:55 | During the wait: `/dropback`, "Go on, try to cheat". Set watcher 1 to **$1.00** and watcher 2 to **No answer** | What if a watcher lies? One signature is not enough. The contract refuses. |
| 1:05 | The tab with the forged reading, where the explorer shows that it failed | And this is a real attempt: genuine signatures, with the price changed to one dollar. The network rejected it. |
| 1:16 | Back to the protection. Show the label **"wait shortened"** where you cut | A price must stay low. The demo checks again after 60 seconds. The real rule is 24 hours, and we run that version too. |
| 1:26 | It changes to "The price fell to $6.40. We have sent you $1.60." Stay for three seconds | There it is. One dollar sixty, already in my wallet. I filled in no form, and nobody had to approve it. |
| 1:38 | Open **See the proof**, and follow the link of the payout to Stellar Expert | Every step is a public record. Anyone can make this call for me, and the money can only go to the buyer. |
| 1:50 | `/pool` | The payouts come from this pool. The shop sends it five percent of every payment. Every possible payout is set aside first, and new protections stop at 80 percent. |
| 2:03 | Scroll to "What is simulated" | To be clear: the shop is invented, the five percent is our assumption, and today our own team runs the watchers. The product needs three independent ones. |
| 2:16 | The terminal: the last screen of `pnpm demo` | You can check all of it. One command makes new contracts, pays out exactly 25 test dollars, and shows a forged price and a second claim fail. |
| 2:30 | The GitHub page | Four contracts, 84 contract tests, and our security review are in the repository. DropBack: the price fell, and the difference is yours. |
| 2:42 | End | |

## After recording

- Where you cut a wait, show "wait shortened" for at least two seconds. Creating the wallet can take 25 seconds and the two checks about 70, so there are at least two such cuts.
- Do not speed up the payout itself.
- If independent watchers run by then, change the line at 2:03.
- Watch it once without sound: the prices and "We have sent you $1.60" must be readable on a phone.
- Open the uploaded video in a private window. Then put the link at the top of the README and in the submission.
