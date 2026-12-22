# The film

A drawn story with a real recording in the middle: 2:40 long (at most 2:45 is allowed), 1920 × 1080, with a voice, music and captions. The file is `video/dropback-film.mp4`; it is not in Git because of its size.

On 22 December 2026, two lines at 2:12 changed, and the lamps behind them got a cable each, because the watchers now run on three servers. Everything else is unchanged, frame for frame and sample for sample. The earlier version is in `video/film-v2/`.

## What is real in it, and what is not

| In the film | What it is |
|---|---|
| Ada, the keyboard, the shop window, the lamps, the box | A story. Ada is invented. |
| The purchase of the mugs | One real journey on `https://drop-back.app`, recorded in Chrome on 20 December 2026. The live site's own watchers, with their AI agents, and its keeper did the checks and the payout, with nobody's help. |
| The passkey in that recording | **Simulated**, because a script has no finger. The film says so on the screen. The same journey with a real passkey, on a phone, is in `BUILD_LOG.md`. |
| "The two AI agents' real log" | The lines that the live watchers wrote during this purchase, on 20 December 2026, with the item's long name and the date left out. The times are when each look ended; the page shows when it began. |
| Waits in the recording | Cut. The label "Wait shortened" marks the long ones; short page loads were cut without a label. |
| The screen on the drawn phone | The real page of an earlier, equal purchase (order `3e22965f`), at the size of a phone. |
| The paper with "$1" | A drawing of a real attempt. The failed transaction shown after it is the real one, from a `pnpm demo` run. |
| The terminal | The real output of a `pnpm demo` run, shortened and shown faster. |
| The voice | Made by a computer: Kokoro-82M (Apache 2.0). The last picture says so. |
| The music and sounds | Made for this film with a program of our own. No recordings of others are in it. |

The film buys the $8.00 mugs. Anybody can repeat exactly what they saw. Since 20 December 2026 the 60-second demo also protects the $120.00 keyboard, so its drop to $95.00 can be tried as well.

## Each claim, and where to check it

| The film says | Check it |
|---|---|
| "We buy two mugs, for eight dollars, on testnet." | [Payment](https://stellar.expert/explorer/testnet/tx/81741be9d8d905f1df7fd08d738c906789389f719c57b2d05b5cbe67a9bc334c) |
| "Our purchase is protected." | [Protection](https://stellar.expert/explorer/testnet/tx/59f11499cf972484096d030950ae8b2d15f6a233f117a84653abb7f12833f4b8) |
| "The watchers check it once, and see the new price." | [First reading](https://stellar.expert/explorer/testnet/tx/0a6dfe0fbfba6b231d060b288988f7bbe858abc4d18c040e87009e6f03ed3b76) |
| "Still lower the second time." | [Second reading](https://stellar.expert/explorer/testnet/tx/67aa29434db6b16f506f58b8ec8961cf262d93091c28d9bde98ddfd611cad946) |
| "One dollar sixty, dropped back into the buyer's wallet." | [Payout](https://stellar.expert/explorer/testnet/tx/557d6ca9b0b5482f13c4114f0c8a3fc455b2c71afc32465bee063288da383c7c) |
| "AI agents act as watchers." | `services/watcher/src/agent.ts`; which model each one uses is in `deploy/live/compose.yml` |
| "The store signs a receipt for the price we paid." | `AGENTS.md` section 5.4, and tests 4 and 5 |
| "Konga once offered to refund the difference, but only within forty-eight hours." | An offer of some years ago, reported by [TechMoran](https://techmoran.com/?p=12188) and [Nigeria CommunicationsWeek](https://nigeriacommunicationsweek.com.ng/?p=8388). It is not its present policy. |
| "It happens on real Nigerian stores too, like Jumia and Konga." | General knowledge that shops change their prices. We have no measured example, and the film draws no real shop. |
| "The network threw it out." | [The forged reading, failed](https://stellar.expert/explorer/testnet/tx/37422e7dd2bfd1587481363b1dda460674a7cbcc171b8c1e33b0c0cce2c4a7d4) |
| "Two of three must agree on the same price." | `contracts/attest`, and tests 6 and 7 in `AGENTS.md` section 9 |
| "The real rule is twenty-four hours." | The second deployment, `https://24h.drop-back.app` and `deploy/testnet-24h.json` |
| "Today, three of us run the watchers, on three servers." | `deploy/live/compose.yml` and `docs/watcher-guide.md`: our watcher, and Mike's and Abby's on Oracle Cloud and Microsoft Azure; [a reading signed by those two alone](https://stellar.expert/explorer/testnet/tx/b3a1a662b7181c55746c2770801b4585e30091466504879e1046428ea18ed1da) |
| "One command rebuilds everything." | `pnpm install && pnpm demo`: new accounts and contracts from the prebuilt files, in two to four minutes |

## What it says

| Time | Scene | Voice |
|---|---|---|
| 0:00 | Ada, the jar and the shop on a screen | This is Ada. She saved a hundred and twenty dollars, over two months, for a keyboard. Four days after she bought it online, the price of the exact same keyboard had dropped to ninety-five. Twenty-five dollars, gone, because she bought it on the wrong day. |
| 0:16 | Three shops | It happens on real Nigerian stores too, like Jumia and Konga. |
| 0:21 | The forms, the sign and "Under review" | But could she get her twenty-five dollars back? Maybe. If she notices in time. If she finds the form, keeps the proof, and argues her case to the shop. And then, the shop decides. The same shop that has her money. |
| 0:35 | The clock and the magnifying glass | Konga once offered to refund the difference, but only within forty-eight hours, and only if you found the lower price yourself. |
| 0:43 | The box, the calendar, the lamps | So what if nobody had to decide for her? That is why we built DropBack. When Ada makes a purchase and protects it with DropBack, the most she could get back is locked away for her, in a contract on Stellar. She is covered for thirty days. AI agents act as watchers, and keep an eye on the shop's price. No single agent is believed: two of three must agree on the same price. A day later they look again, in case it was a mistake. If the price is lower both times, the box opens by itself. |
| 1:16 | The recorded purchase, the drawn phone, the explorer | Here is how DropBack works. We buy two mugs, for eight dollars, on testnet. No seed phrase, just a passkey. The store signs a receipt for the price we paid, and our purchase is protected. Now the store lowers the price to six dollars forty. That is one dollar sixty less than we paid. The watchers check it once, and see the new price. This demo waits only a minute. The real rule is twenty-four hours, before they check again. Only if the price is still lower the second time, is the difference, one dollar sixty, dropped back into the buyer's wallet. Here, that is us. The payment is public on Stellar, so anyone can check it. |
| 1:57 | The paper, the pencil and the failed transaction | Then we tried to cheat. We took two real signatures, and changed the price to one dollar. The network threw it out. A signature for ninety-five dollars is worth nothing for one. |
| 2:09 | The shop falls over; three lamps, each on its own cable; the terminal | What is not real yet? The shop is invented. Today, three of us run the watchers, on three servers. A real launch needs people outside the team. Shops would fund it with a small share of each sale. The rest, you can check yourself: one command rebuilds everything, and proves it in front of you. |
| 2:27 | The shop again, and the address | Prices will always fall. Next time, the difference comes back to Ada. DropBack. The price falls, and the difference is yours. |

## To publish it

1. Watch it once with sound and once without.
2. Upload it with `video/dropback-thumbnail.png`, and open its link in a private window.
3. Put the link at the top of `README.md` and in the submission.
