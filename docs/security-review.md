# Security review

19 December 2026. All four contracts, the receipt API, the fee relay, the keeper and the watchers, reviewed as an attacker against AGENTS.md. This is our own review, not an independent audit.

**Result:** no way was found to take money from the pool without a store-signed receipt and two proven lower prices. The contracts needed no change. Two weaknesses outside them were fixed, starting from tests that failed. Five risks remain, listed below.

Test names are in `contracts/<name>/src/test.rs` unless another file is named.

## Fixed

| | Weakness | Loss | Fix | Test that failed first |
|---|---|---|---|---|
| F1 | Sessions are free, and the limit of 3 protections is per session. Each session can promise 6.75 tUSDC, so one visitor with 3 sessions could use the whole day's limit of 20. Likewise, nothing but a rate limit stopped one visitor using up our fee account. | Nobody else could protect a purchase until the next day. | Each network address gets 6 receipts and 24 sponsored transactions a day. | `one address cannot use up the day's payouts with new sessions` (`apps/web/test/store.test.ts`). The limit on transactions was checked over HTTP only: the 25th was refused |
| F2 | Anyone may call `expire`, but nothing did. Unused protections kept their money reserved for ever. | The pool slowly fills up and refuses new protections. | The keeper closes a policy once its grace period is over, if it cannot be paid. | `an unused protection is closed after its grace period, once` (`services/keeper/test/keeper.test.ts`) |

F2 was also run on testnet, on temporary contracts with a 40-second period: two keepers, one policy, [protected](https://stellar.expert/explorer/testnet/tx/12f02c8ae297fb884e2edad40f118b362efabae412f81e0a135b53b133eae505), [closed once](https://stellar.expert/explorer/testnet/tx/6238ceea8cf8f6eb5e959f1d0e8ca1deba88d80988287b1a6153616d438e0414), [second attempt refused](https://stellar.expert/explorer/testnet/tx/9c18befe0a5b9a7ba9d3af105cb77cfdf75917de96d9f7363fd61e754a9b0825), reservation back to zero.

## Attacks that are blocked

| Attack | Steps | Loss if it worked | Proof that it is blocked |
|---|---|---|---|
| Forged receipt | Change the price, owner or order of a receipt, or sign one with another key | Up to 25% of any price the attacker invents | policy: `a_changed_receipt_is_rejected`, `a_receipt_signed_by_anyone_else_is_rejected` |
| Choose the price through the API | Send a price with the receipt request, or ask for another visitor's order | Same | `apps/web/test/store.test.ts`: `the owner must be a wallet or account address`, `a receipt is only for the session that placed the order` |
| Use someone's receipt | Submit a shopper's receipt without their approval | The shopper's order is used up | policy: `the_owner_must_authorise` |
| Replay across contracts, networks or message types | Take a signature made for another deployment, or a reading's signature as a receipt | Free policies or readings | policy: `a_signature_for_another_contract_network_or_message_type_is_rejected`; attest: `signatures_for_another_contract_network_or_message_type_are_rejected` |
| Reuse an order | Protect one purchase twice | One more payout each time | policy: `an_order_can_be_protected_only_once` |
| Wait for storage to expire | Let the record of a used order leave active storage, then use the order again | Same | policy: `an_order_stays_used_after_its_storage_lifetime`. The network archives the record and restores it; it is not forgotten |
| Reuse a reading | Submit one observation again, or with a different pair of watchers, to get two readings | Skips the waiting period | attest: `one_observation_is_one_reading_whoever_signs_it`; zktls_test: `a_proof_counts_once` |
| Forged reading | One signature, the same key twice, an unknown key, or a changed price | Up to every cap | attest: `too_few_repeated_or_unknown_signers_are_rejected`, `a_forged_signature_is_rejected_in_any_position`, `changing_any_signed_field_is_rejected` |
| Real proof of another website | Send a genuine Reclaim proof that is not about our store | Up to every cap | zktls_test: `a_genuine_proof_from_another_website_is_rejected`, `every_pinned_text_matters` |
| Timing boundaries | One second too old, too early, too late or too close together | A payout outside the rules | attest: `readings_must_be_recent_and_not_from_the_future`; claim: `the_gap_must_be_at_least_60_seconds`, `readings_must_fall_inside_the_protection_period`; policy: `a_receipt_expires_after_its_last_second` |
| Wrong callers | Call `reserve`, `release`, `settle`, `mark_paid`, `withdraw_free` or `wire` directly | The whole pool | pool: `only_the_right_caller_is_accepted`, `only_the_admin_can_wire`, `wire_works_once`; policy: `only_the_claim_contract_can_mark_paid`, `wire_works_once_and_only_for_the_admin` |
| Claim twice | Claim again with the same or newer readings | One more payout each time | claim: `a_policy_pays_once` |
| Send the payout elsewhere | Claim someone else's policy | The shopper's payout | claim: `a_stranger_who_claims_can_only_pay_the_owner_a_proven_drop` |
| Block claims with many readings | Push a useful reading out of the latest 20 | Delayed payouts | claim: `flooding_a_listing_with_readings_does_not_block_its_claims` |
| Block claims by closing early | Call `expire` before the grace period ends | The shopper's payout | policy: `expiry_waits_for_the_grace_period_and_happens_once`; claim: `claims_work_until_expiry_is_processed` |
| Drain with many small policies | Fill the pool with one-cent caps and claim them all | More than was set aside | claim: `many_small_policies_cannot_drain_more_than_their_reservations`, `random_actions_never_break_the_pool` |
| Make the store pay other fees | Ask the relay for a transfer, or for a call approved by its own account | The fee account's XLM | `apps/web/test/fee-payer.test.ts`: `pays for nothing else`, `never approves a call with its own account` |
| Make a watcher sign a given price | Send a price, a wrong time, or a redirecting store | Forged readings | `services/watcher/test/watcher.test.ts`: `refuses a price sent by the caller`, `refuses a clock more than 5 seconds away from its own`, `never follows a redirect to another address` |
| Trick a watcher's AI agent | Write instructions on a page, send it to another site, or make it fail again and again | A false price, or a busy server | The agent can only hold a signature back. `services/watcher/test/agent.test.ts`: `does not sign when the agent reads another price`, `does not believe a price that is on no page it opened`, `the agent can open pages of this shop only`, `waits longer after each failure, so a fault does not keep the server busy`, `stops at the daily limit, says so, and goes on the next day`. The page shows no text that a visitor wrote |

Added with real payments on 20 December 2026:

| Attack | What the attacker does | Would lose | Test |
|---|---|---|---|
| Order without paying | Ask for a checkout's order before, or without, a confirmed payment; use another visitor's checkout | Goods, and a free protected purchase | `apps/web/test/payments.test.ts`: `orders exist only after the payment succeeded`, `a failed payment makes no order and can be tried again`, `a refused, old or foreign checkout is not paid` |
| Two orders for one payment | Send the same payment many times at once, or again later | One free order each time | `paying many times at once, and again later, pays once`; repository: `one payment makes its orders once` |
| Pay less, or pay somebody else | Approve a smaller amount or another address | The price | The store builds the transfer itself. An approval for anything else does not match it, and the network refuses it |
| Empty the till with new wallets | Ask for test money again and again | The till's test tokens | `a wallet gets its test money once, and a day has a limit`. Also 3 wallets a day for each network address |

`pnpm audit` found no known vulnerability. No Stellar secret key or Reclaim token is in the Git history.

## Risks that remain

| | Risk | Loss | Why, and what to do |
|---|---|---|---|
| R1 | **One server holds the store's key and two watcher keys.** Whoever controls it can invent purchases and prices. | The whole demo pool (test tokens) | The three watcher keys must be on separate servers, run by different people. **Done on 22 December 2026:** new contracts accept three keys, ours on the shop's server and two held by team members on Oracle Cloud and Microsoft Azure. Our server now holds one watcher key, so it cannot sign a price alone. All three people are on our team; a real launch needs operators outside it. |
| R2 | **Visitors control their own prices**, because they play the store. Every protection can be made to pay. Several addresses can still use up the day's limit. | The daily limit: 100 tUSDC on the live site, raised from 20 after this review | This is how the demo works. One address can take at most 13.50 a day, so using it all up needs 8 addresses. |
| R3 | **A price drop within 10 minutes of the receipt still pays.** The API refuses a receipt after a drop, but the contract cannot know about a drop between receipt and protection. | At most the cap | A real store would hold its price for the life of a receipt, or issue shorter ones. |
| R4 | **Anyone may claim as soon as a small drop is proven**, and a policy pays once. A later, larger drop then pays nothing. | Part of one shopper's payout; nothing from the pool | AGENTS.md allows anyone to claim. A real product could let the shopper choose. |
| R5 | **Demo timings are short.** Watchers accept times 5 seconds either side of their clock, so the 60-second gap can really be about 50. A reading taken just before the end can also miss the 120-second grace period. | A shorter wait; one late payout | It makes no real difference with the product's 24 hours. |
| R6 | **Only our watcher uses the AI model.** Since 22 December 2026 the other two read the price data alone, because their servers have 1 GB of memory. Two of them can therefore sign without the agent having looked. If the model stops, our watcher signs nothing and the other two still agree. | Late payouts only while a second watcher is off as well | The status page and the monitor report it. Running the model on the other two needs servers with about 4 GB more memory. |

Limits per address are kept in memory, so a restart clears them. People who share one connection also share its limit.

## Section 9 tests

Run again on 20 December 2026: 84 contract tests and 227 TypeScript tests passed. One more needs a separate Postgres; it runs in CI.

| # | Required test | Test name | Result |
|---|---|---|---|
| 1 | Full flow, $120 to $95 | claim: `a_drop_from_120_to_95_pays_exactly_25_usdc`; on testnet, `pnpm demo` | Pass |
| 2 | Drop larger than the cap | claim: `a_drop_beyond_the_cap_pays_the_cap` | Pass |
| 3 | Two different low prices | claim: `the_higher_of_two_low_prices_is_used` | Pass |
| 4 | Changed receipt | policy: `a_changed_receipt_is_rejected` | Pass |
| 5 | Reused order, expired receipt | policy: `an_order_can_be_protected_only_once`, `a_receipt_expires_after_its_last_second` | Pass |
| 6 | One signature, same key twice, unknown key | attest: `too_few_repeated_or_unknown_signers_are_rejected` | Pass |
| 7 | Another contract or network | policy: `a_signature_for_another_contract_network_or_message_type_is_rejected`; attest: `signatures_for_another_contract_network_or_message_type_are_rejected` | Pass |
| 8 | Stale, future or reused reading | attest: `readings_must_be_recent_and_not_from_the_future`, `one_observation_is_one_reading_whoever_signs_it` | Pass |
| 9 | 59 and 60 seconds apart | claim: `the_gap_must_be_at_least_60_seconds` | Pass |
| 10 | Before the policy, after expiry | claim: `readings_must_fall_inside_the_protection_period` | Pass |
| 11 | Different listing | claim: `readings_for_another_listing_are_rejected` | Pass |
| 12 | Price unchanged or higher | claim: `both_prices_must_be_below_the_price_paid` | Pass |
| 13 | Claim twice | claim: `a_policy_pays_once` | Pass |
| 14 | Expire early; claim after expiry | policy: `expiry_waits_for_the_grace_period_and_happens_once`; claim: `claims_work_until_expiry_is_processed` | Pass |
| 15 | Pool at its limit | claim: `a_full_pool_refuses_new_policies_but_pays_existing_ones`; pool: `reserve_stops_exactly_at_the_exposure_limit` | Pass |
| 16 | Wrong callers; second `wire` | pool: `only_the_right_caller_is_accepted`, `wire_works_once`; policy: `only_the_claim_contract_can_mark_paid`, `wire_works_once_and_only_for_the_admin` | Pass |
| 17 | zkTLS: real fixture | zktls_test: `our_real_proofs_are_accepted` | Pass |
| 18 | zkTLS: changed, or another website | zktls_test: `changing_anything_the_attestor_signed_is_rejected`, `a_genuine_proof_from_another_website_is_rejected` | Pass |
| 19 | Cents and stroops | shared: `converts_known_amounts_exactly`, `largest_input_is_exact`; policy: `caps_round_down_and_extreme_prices_are_typed_errors` | Pass |
| 20 | Random actions | claim: `random_actions_never_break_the_pool` | Pass |

Tests 17 and 18 use genuine proofs, with a stand-in for Reclaim's contract that makes the same signature check. `pnpm zktls:testnet` repeats them against Reclaim's real contract. The live site does not use zkTLS readings yet, and no payout has been made from them.
