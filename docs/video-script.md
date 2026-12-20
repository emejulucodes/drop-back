# The film

A drawn story with a real recording in the middle: 2:05 long (at most 2:45 is allowed), 1920 × 1080, with a voice, music and captions. The file is `video/dropback-film.mp4`; it is not in Git because of its size.

## What is real in it, and what is not

| In the film | What it is |
|---|---|
| Ada, the keyboard, the shop window, the lamps, the box | A story. Ada is invented. |
| The purchase of the mugs | One real journey on `https://drop-back.app`, recorded in Chrome on 20 December 2026. The live site's own watchers and keeper did the checks and the payout. |
| The passkey in that recording | **Simulated**, because a script has no finger. The film says so on the screen. The same journey with a real passkey, on a phone, is in `BUILD_LOG.md`. |
| Waits in the recording | Cut. The label "Wait shortened" marks the long ones; short page loads were cut without a label. |
| The screen on the drawn phone | The real page of that same protection, at the size of a phone. |
| The paper with "$1" | A drawing of a real attempt. The failed transaction shown after it is the real one, from a `pnpm demo` run. |
| The terminal | The real output of a `pnpm demo` run, shortened and shown faster. |
| The voice | Made by a computer: Kokoro-82M (Apache 2.0). The last picture says so. |
| The music and sounds | Made for this film with a program of our own. No recordings of others are in it. |

The film buys the $8.00 mugs and not the $120.00 keyboard, because the live site protects purchases up to $10.00. A judge can repeat exactly what they saw.

## Each claim, and where to check it

| The film says | Check it |
|---|---|
| "We buy two mugs, for eight dollars in test money." | [Payment](https://stellar.expert/explorer/testnet/tx/ea487b8c6b89a8c88ee485da89801ffad4f79d2852d333ecf66e5271af22dbb3) |
| "One more touch, and they are protected." | [Protection](https://stellar.expert/explorer/testnet/tx/49a563ad276bede424e51fb2a2835b24053847251279ecc947043cd6b3f36fa7) |
| "The watchers see it, once." | [First reading](https://stellar.expert/explorer/testnet/tx/117d1b1a4038631cdfc9d80644411fda738440c7d3af200f4f435a99ec62bf6d) |
| "And they see it again." | [Second reading](https://stellar.expert/explorer/testnet/tx/5d184dbe1fc3224745ab3f1c5b110b79270e1f1501c9472081fc21948d36fd86) |
| "One dollar sixty, back in the wallet." | [Payout](https://stellar.expert/explorer/testnet/tx/2c5a442f937ba95755237a0b5b9c1a086d011454fe1a213a609c6d5e3c4bad76) |
| "The network threw it out." | [The forged reading, failed](https://stellar.expert/explorer/testnet/tx/37422e7dd2bfd1587481363b1dda460674a7cbcc171b8c1e33b0c0cce2c4a7d4) |
| "Two of three must sign the same number." | `contracts/attest`, and tests 6 and 7 in `AGENTS.md` section 9 |
| "The real rule is a day." | The second deployment, `https://24h.drop-back.app` and `deploy/testnet-24h.json` |
| "Our own team runs the watchers." | `docs/watcher-guide.md` says what independent operators would change |
| "One command rebuilds everything." | `pnpm install && pnpm demo`: new accounts and contracts from the prebuilt files, in two to four minutes |

## What it says

| Time | Scene | Voice |
|---|---|---|
| 0:00 | Ada, the jar and the shop window | This is Ada. She saved two months for this keyboard. A hundred and twenty dollars. Four days later, she walks past the same shop. Ninety-five. Same keyboard. Same window. Twenty-five dollars, gone, because she bought it on the wrong day. |
| 0:17 | The forms, the sign and "Under review" | Could she get it back? Maybe. If she notices in time. If she finds the form, keeps the proof, and argues her case. And then, the shop decides. The same shop that has her money. |
| 0:29 | The box, the two lamps and the one asleep | So what if nobody had to decide? This is DropBack. When Ada protects her purchase, the most she could get back is locked away for her, in a contract on Stellar. Watchers keep an eye on the shop's price. No single one is believed: two of three must sign the same number. A day later they look again, in case it was a mistake. Lower both times? The box opens by itself. |
| 0:54 | The recorded purchase, then the drawn phone | That was a story. This is real, and it is running today. We buy two mugs, for eight dollars in test money. No seed phrase, just a passkey. One more touch, and they are protected. Now we lower the price. Six dollars forty. The watchers see it, once. The demo waits a minute; the real rule is a day. And they see it again. There. One dollar sixty, back in the wallet. No form. No argument. |
| 1:22 | The paper, the pencil and the failed transaction | Then we tried to cheat. We took two real signatures, and changed the price to one dollar. The network threw it out. A signature for ninety-five dollars is worth nothing for one. |
| 1:34 | The shop falls over; three lamps on one cable; the terminal | What is not real yet? The shop is invented. And today, our own team runs the watchers. A real launch needs three that are independent. Shops would fund it with a small share of each sale. The rest, you can check yourself: one command rebuilds everything, and proves it in front of you. |
| 1:52 | The shop window again, and the address | Prices will always fall. Next time, the difference comes back to Ada. DropBack. The price fell. The difference is yours. |

## To publish it

1. Watch it once with sound and once without.
2. Upload it with `video/dropback-thumbnail.png`, and open its link in a private window.
3. Put the link at the top of `README.md` and in the submission.
