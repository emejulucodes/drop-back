# Build log

## Day 1: Saturday 19 December 2026

### Done

- pnpm and Cargo workspaces with pinned versions and lockfiles.
- Four empty contracts, each with one passing test.
- `contracts/shared`: types, errors, events, interfaces and the money helper. `docs/interfaces.md` describes them.
- `GET /api/price/[listing_id]` with the exact body from AGENTS.md section 6.
- CI workflow. It has not run, because there is no GitHub repository yet.

### Evidence

Run locally on macOS with Node 26.7.0, Rust 1.100.1 and Stellar CLI 30.1.0.

- `cargo test`: 6 passed. Clippy with `-D warnings` and `cargo fmt --check`: clean.
- `stellar contract build`: four WASM files. They are identical because the contracts are empty.
- `pnpm test`: 8 passed. Lint, type check and `next build`: clean.
- Production server over HTTP: `/api/price/kb-7f3a` returned 200, `Cache-Control: no-store` and `{"listing_id":"kb-7f3a","currency":"USD","price_cents":12000}`. Invalid ID: 400. Unknown ID: 404.
- Testnet, read-only: protocol 30; the Circle USDC contract ID matches its issuer; Reclaim's `verify_proof` takes only a digest, signature and recovery ID, as section 6 says.

### Problems in the specification, to decide

1. **The demo gap can be faked.** Watchers accept an `observed_at` up to 30 seconds either side of their clock. Anyone can ask for `now - 30` and `now + 30` at the same moment, and the two readings are 60 seconds apart, so they meet the 60-second gap with no real wait. `attest` allows 60 seconds of future skew, so it does not stop this. Under the product rule it shortens 24 hours by one minute. Proposal: watchers allow 5 seconds, not 30.
2. **The public pool can be drained slowly.** Each visitor controls their own prices, and the limit of 3 protections is per session, so a new session resets it. Proposal: a daily payout ceiling in the receipt API.
3. **A drop between receipt and protection still pays.** The API checks the price only when it issues the receipt, which lasts 10 minutes. The contract cannot see the later drop. The loss is limited by the cap.
4. **Demo grace is shorter than the reading age.** Grace is 120 seconds, but a reading is valid for 900. A genuine reading taken just before expiry can arrive after the policy has been expired. The product setting (24 hours) is fine.
5. **A bad signature cannot return a typed error.** Soroban aborts the transaction instead. It is still rejected. Recorded in `docs/interfaces.md`.
6. **The interface freeze comes before zkTLS.** Interfaces freeze on day 2, but a Gate 1 pass adds a function and constructor settings to `attest` on day 3.

### Other problems

- `pnpm format` padded the tables in AGENTS.md and the build plan. The spacing was restored and Markdown is now excluded from the formatter.
- `soroban-sdk` 30 refuses to build WASM with plain `cargo build`; CI uses `stellar contract build`.

### Decisions

- Biome does both linting and formatting, so there is one tool instead of two. Tests use Node's built-in runner, so there is no test dependency.
- Public docs list no further testnet reset in 2026; 2027 dates are not announced. Check again before submission, because a reset deletes our contracts.

### Day 1 "Done when": not met

| Condition | State |
|---|---|
| Repository builds in CI | Builds locally; needs a GitHub repository |
| Price address live on the production domain | Needs the domain and hosting |
| Gate 1 decided | Needs the live address and `RECLAIM_ORG_TOKEN` |

### Next

Create the GitHub repository, choose the domain, deploy the site, then run Gate 1. `pool` and `policy` do not depend on these and can start.

## Day 2 work, started Saturday 19 December 2026

Started early on the owner's instruction, while the day 1 accounts are being arranged.

### Done

- `pool` and `policy`, written tests first.
- Receipt and reading signing in TypeScript, matching Rust byte for byte (`fixtures/signing/v1.json`).
- Generated clients in `packages/bindings`, and scripts to create keys, deploy and create a policy.
- Both contracts deployed to testnet, wired, and the pool funded with 1,000 tUSDC.

### Evidence

- 35 contract tests for `pool` (19) and `policy` (16). They use Stellar's real token contract.
- 13 deliberate faults, such as skipping the signature check or allowing a second `wire`, were introduced one at a time in a scratch copy. The tests caught all 13.
- `pool`: `CB42SOVFG7VAY2T23ZL3YB5KPRTMJ32DCLOMNAWZZWBTMG5AQTVUX42W`
- `policy`: `CD43FEONIXDRHUM2A3AKPBTXJKR7BMEHS7YPIXLL5PNATVSZF36M2UDV`
- Policy 1 created, $120.00 with a $30.00 cap: `8e77bb1cc86a7275dfa5ed8c49d0df7f897ef41561b0b26b3b33d1e407f2ce40`
- A receipt inflated from $120 to $1,000 was rejected on testnet during simulation. It was never submitted, so it has no transaction hash.

| Section 9 test | State |
|---|---|
| 4. Changed receipt | Pass |
| 5. Reused order, expired receipt | Pass |
| 7. Signature for another contract or network | Pass for receipts; readings need `attest` |
| 14. Expire early | Pass; the claim half needs `claim` |
| 15. Pool at its limit | Pass, with `settle` called directly until `claim` exists |
| 16. Wrong caller, second `wire` | Pass |
| 19. Money conversion | Pass |

### Problems

- The generator in `@stellar/stellar-sdk` 17.5.0 writes clients that do not compile (error tables used as types). `scripts/bindings.ts` adds the missing types.
- The first deployment stopped at the empty `claim` contract, leaving one unused `pool` and `policy` on testnet. Fixed, and a full set was then deployed.

### Decisions

- `claim` on testnet is an empty placeholder. `wire` works once, so day 4 needs a new deployment and new addresses.
- The deployment uses `tUSDC` because Circle's faucet cannot be automated.
- Domain: `drop-back.app`. Repository: `github.com/emejulucodes/drop-back`.

### Next

`attest` with watcher readings. Interfaces freeze on the night of day 2.

## Day 3 work, started Saturday 19 December 2026

### Done

- `attest` with watcher readings, written tests first.
- All contracts redeployed to testnet with `attest` included. The addresses in the day 2 section are superseded.
- GitHub repository connected; the first CI run passed.
- Reclaim organisation token obtained. The plan allows 100 zkFetches until 19 January 2027.

### Evidence

- 17 contract tests for `attest`. 12 deliberate faults were introduced one at a time in a scratch copy; the tests caught all 12.
- `attest`: `CBNNYL7KTZRAFNIVIDTYU5GX6PRRPW6OWZRWN2TG54UCDBYSA4TJ4JF7`
- `pool`: `CDVYJ3ROJH7V22YJF3O5JISGPO6CSPGJPARPP6GAFKT57NP3P74BZWXR`
- `policy`: `CC6PHXGSVZ6GBKMHGLPKDJKSAQ63723VJMCZYAP22DM7TXVRFD7MDIBK`
- Genuine $95.00 reading accepted: `7343f4805ae4776bed59e8823290c0815a26b99cdf6bb2cf0944fa297cd2c09b`
- Forged $1.00 reading, a failed transaction on the ledger: `7beb658e97f7dfb95abcb4b24458b01a7de7ea60ed6f15e1f1e7d4fc6cc28814`
- The same observation signed by watchers 1 and 3 instead of 1 and 2 was refused with error 306 during simulation.

| Section 9 test | State |
|---|---|
| 6. One signature, same key twice, unknown key | Pass |
| 7. Signature for another contract or network | Pass for receipts and readings |
| 8. Stale, future or reused reading | Pass |

### Problems

- The first run of the reading script failed at its last check. The contract had refused the reuse correctly; the script expected an exception, but the generated client returns typed errors as values. Fixed and run again in full.

### Still simulated

- The $95.00 price was made up and signed by a script. No watcher has read a real price yet.
- One developer holds all three watcher keys. For the live site, three people must each create their own.

### Next

- `claim`, then the watcher service.
- Gate 1 is still open: it needs the site live at `drop-back.app`. Gate 2 needs it too.

## Day 4 contract work, done Saturday 19 December 2026

### Done

- `claim`, written tests first, using all four real contracts and Stellar's real token contract.
- The complete set deployed to testnet with the demo settings. Earlier addresses in this log are superseded.
- `pnpm e2e:testnet`: protect, two readings, claim, and a refused second claim.

### Evidence

- 70 contract tests pass: `pool` 19, `policy` 16, `attest` 17, `claim` 15, shared 3.
- 13 deliberate faults were introduced one at a time in scratch copies. The tests caught all 13; the random test alone caught two of them.
- `pool`: `CCASNRY3QO446IRPEPARSJ6GJ6ICLMD2FWYR7Z62P4XTOBY4QI4NYVNA`
- `policy`: `CCCMTC22FOGEBKR22TUHQVELSW6YPLSWBH7EQLS5QTCSGZGKP5RFT7NG`
- `attest`: `CCI5N46SOMVXINE3KNI2XZHKB7VFRFKQSGXC7IUKYNN63G4QTC4RNNPT`
- `claim`: `CDIVD67XYSKWDRHO3SIYBW67ATBLD4J6CSA3ISSTFJ4HI3UZL3PF5WKK`
- Payout: `c8d51323e3935b2558c125c5f6af07084b537e1617a969ca662163c95c1d62b8`. Horizon shows 25.0000000 tUSDC leaving the pool contract and credited to the shopper.
- The claim was sent by a new account with no role in any contract.

| Section 9 test | State |
|---|---|
| 1 to 16, 19, 20 | Pass |
| 17, 18 (zkTLS) | Only if Gate 1 passes |

### Problems

- The random test first reached only 2 payouts in 960 steps, so it barely tested paying. Its choice of actions was changed, and it now fails unless payouts, expiries, full pools and refused claims each happen more than 10 times.

### Day 4 "Done when": met for the contracts

One command pays exactly 25 for a $120 to $95 drop. It is paid in tUSDC, not Circle USDC. The keeper, the other day 4 task, is not started.

### Still simulated

Prices and the receipt are signed by a script. One developer holds every key.

### Next

Watcher service, then keeper. Gates 1 and 2 are still waiting for `drop-back.app` to be online.

## Day 3 watcher service, done Saturday 19 December 2026

### Done

- `services/watcher`, written tests first. It fetches the price itself and refuses any request that contains one.
- `pnpm reading:testnet` now starts the store and three watcher processes, each given only its own key, and submits what they signed.

### Evidence

- 12 tests pass, covering a wrong clock, a slow store, malformed JSON and invalid listing IDs.
- 16 deliberate faults were introduced one at a time in scratch copies. The tests caught 15 at first; the slow-store test did not check how long the watcher waited. It now does, and all 16 are caught.
- The $120.00 price read by three watchers, accepted with two signatures: `a10d3bab3615396ece13b8199fa87173c86f25251984318360cdd51e441db4c4`
- The same signatures with the price changed to $1.00, a failed transaction: `8de568c428263bf41a31c286adc351fbadf11b039e71df755d0ea18d68b8ee4d`

### Problems

- `next dev` writes its own `AGENTS.md` into `apps/web`. Turning it off takes two settings, `agentRules: false` and `experimental.agentUpgrade: false`. Both are set, so that this repository has one set of rules.

### Open

- AGENTS.md lets a watcher sign a time up to 30 seconds from its own clock. With the 60-second demo gap, readings marked 30 seconds back and 30 seconds ahead can be taken at the same moment. Proposal: 5 seconds. The 24-hour product rule is barely affected.
- `scripts/deploy.ts` takes the watchers' secret keys. Before the live deployment it must take public keys, so that three people can keep their own secrets.
- `/observe` has no request limit. Add one at the proxy when the watchers are hosted.

### Next

Keeper. Gates 1 and 2 are still waiting for `drop-back.app` to be online.

## Day 4 keeper, done Saturday 19 December 2026

### Done

- Watcher clock limit lowered from 30 to 5 seconds, in AGENTS.md section 7 and in the code. Approved by the project owner.
- `services/keeper`, written tests first, with the proof source behind one interface.
- `pnpm e2e:testnet` now runs three watchers and two keepers as separate programs. The script only protects the purchase, lowers the price and watches.

### Evidence

- Payout: `4ee916bd809ebbe3e3fb5befaeec41c7289c29c7e914d027da10d0522d283baf`. 25 tUSDC, 84 seconds after the price drop, with a 60-second gap between the readings.
- Keeper A was killed after the first reading and restarted 5 seconds later. Two more rounds brought no second payout.
- Both keepers sent a claim. The second failed on the ledger with error 401, policy already paid: `39925037665fba84491cfe6275aa3f819e9026b6c6cd3b201a604a30632768b7`
- Both also sent each reading. The copies failed with error 306, already used: `6d86afcea1ea830f6ab2710e77336ce428a3362610ff05b59a65983f0aa2098b`, `cae97aadd675c0afbedd6d4bf7c5975b8056812103c2e8b7e64239ac82a29d86`
- 20 keeper tests pass. 21 deliberate faults were introduced one at a time; the tests caught 15 at first and all 21 after six gaps were closed. The watcher's 16 faults are still all caught after the clock change and after moving shared checks to `packages/shared`.

### Gate 3 (one command runs the full flow)

Met for the contracts, watchers and keeper. `pnpm demo` is not written yet.

### Still simulated

The store in that run was a stand-in with a price the script could change. The payout was in tUSDC. All programs and keys are on one computer.

### Open

- `claim` can be called by anyone, and a policy pays once. After a small early drop, someone could claim a few cents before a larger drop arrives. Our own keeper also claims at the first chance, as AGENTS.md says. Decide whether to change this or explain it in the interface.
- The keeper asks the network about every active listing each round. That is fine for a demo, but not for thousands of policies.
- A health address for the keeper is planned for day 5.

### Next

The store: private products per session, checkout, receipts and "drop price". Gates 1 and 2 are still waiting for `drop-back.app` to be online.

## Day 2 store, done Saturday 19 December 2026

### Done

- The demo store: products, simulated checkout, orders, store admin with "Drop price", and signed receipts.
- Storage behind one interface, in memory or in Postgres. The plan asks for both. New packages: `pg` to reach Postgres, and `@electric-sql/pglite` (tests only), which is Postgres compiled to run inside Node.js.
- `pnpm e2e:testnet` buys from the real store. The stand-in store is gone.

### Evidence

- Payout through the real store: `464d6c5b73fcfe5aba23185d56032469b4e421d69d167e44311ad94346f3a279`. 25 tUSDC, 77 seconds after the price drop, with one keeper killed and restarted.
- 25 store tests pass. 24 deliberate faults were introduced one at a time; the tests caught 23 at first, and all 24 after the order of the order list was checked.
- Clicked through in a browser: buy, drop the price, see the order change. No console errors.
- Production build checked by hand: the $120.00 item is hidden and cannot be bought, the session cookie is `HttpOnly`, `Secure` and `SameSite=Lax`, and the store refuses to run without a database.

### Not verified yet

- The storage tests have run against PGlite only. CI now starts a Postgres 18 server and repeats them there, including simultaneous requests for the protection limit. Check the first CI run.

### Problems

- Port 3000 was in use by another project on this computer. The preview used 3200.
- `next dev` cannot be started with `node --env-file`, so `apps/web/dev.ts` reads `.env` and passes on only the store's own settings.

### Open

- The limit of 3 protections is per session, and a new session needs only a cleared cookie. A patient visitor can drain the public pool about 2 USDC at a time. Proposal, still undecided: a daily ceiling on the total that receipts can reserve.
- Nothing limits how many sessions one visitor can create. Add a request limit at the proxy when hosting.

### Next

`pnpm demo`, or hosting and the two gates once the VPS is ready.

## `pnpm demo` and the daily limit, done Saturday 19 December 2026

### Done

- `pnpm install && pnpm demo` runs the whole product on testnet from a fresh copy: own accounts, own contracts, purchase, price drop, two readings, claim, a forged reading and a double claim.
- The store promises at most 20 USDC of payouts per UTC day over all visitors. Approved by the project owner. Both limits hold when requests arrive together.
- Deploying, shopping and sending a transaction that must fail are now shared by the demo and the other scripts.
- `.github/workflows/demo.yml` runs the judges' command on clean Linux with Node.js 22.19. It is started by hand, because testnet must not decide whether a commit passes.

### Evidence

- Two fresh copies without `.env`, Rust or Stellar CLI ran at the same time. Both passed, in 139 and 133 seconds. The target is 240.
- From the first: payout of exactly 25 tUSDC `6c797d7beaf4929248f837a600fe56137fd3cfe3d8835912d2dbf99116225b53`; forged reading, failed, `3ab50ba999e3a4f59d548558f77f34c77b76b39269a717f845a7fcacf5c1eec7`; second claim, failed, `10d7daa018d1fec74fb83393effb762b701210baf342204023d3678b40b91100`. Looked up on Horizon as well.
- `pnpm e2e:testnet` and `pnpm reading:testnet` pass with the shared code.
- 70 contract tests and 71 TypeScript tests pass. 39 deliberate faults in the store are all caught.
- The store's storage tests passed on a real Postgres 18 server in CI run 50501006186. That run was before the daily limit.

### Problems

- The first demo run failed. The forged transaction came from the same account as a genuine one that was already prepared, so the genuine one had a used sequence number. Another account sends it now.
- A test found that simultaneous requests in one session could pass the limit of 3 in Postgres. The limit is now checked inside the same statement.

### Not verified yet

- The demo on Linux and on Node.js 22.19. Start the Demo workflow after the next push. Windows is untested.

### Open

- A receipt uses up the day's limit even if it is never turned into a protection, so one visitor can block new protections until the next UTC day. The pool stays safe. Add a request limit at the proxy when hosting.

### Next

Hosting and the two gates once the VPS is ready; until then, the dashboard.

## Dashboard, done Saturday 19 December 2026

### Done

- "My protections": a status timeline (protected, first price, waiting, second price, paid), every proven price with its method, and an explorer link for every transaction. It updates by itself.
- "Pool": balance, reserved, free and exposure, each explained in one sentence; the proof method of this deployment; what is simulated; contract links.
- Loading, empty and error states. All figures come from the contracts, not our database.
- The order page says when an order is protected.

### Evidence

- The Demo workflow passed on clean Linux with Node.js 22.19: run 50502999892. CI for the daily limit, with Postgres 18, passed: run 50502998716.
- Watched in a browser on testnet: an $8.00 mug was protected (`2562c781690398bf42e760f42fc34553bec1fb28d8a6bac472cf496df2f8ab53`), dropped to $6.40, and the page went through all steps without a reload. Claim: `ffef1df6aab192bdc2809ccad82fcff883d91f24d296a9ee4f2bc48dd2792103`, 1.60 tUSDC.
- `pnpm e2e:testnet` now also checks that the dashboard shows the run's four transactions and the pool's exact figures, and that another visitor sees none of it.
- 70 contract tests and 78 TypeScript tests pass. 18 deliberate faults in the dashboard's logic are all caught.

### Problems

- The order page told a protected shopper that the order "can no longer be protected" after a price drop. Fixed.
- The amounts said USDC although the pool holds tUSDC. The name now comes from the token contract.

### Open

- Testnet keeps 7 days of events. After a restart, the dashboard cannot show older protections. The keeper does not depend on events.
- `drop-back.app` points to the VPS (checked), but nothing is installed there yet and it has no certificate. The VPS also runs other live sites, so DropBack must stay separate from them.
- The live site needs the watchers on separate hosts, held by three people. One VPS can hold only one of them.

### Next

Put the store on `https://drop-back.app`, then Gates 1 and 2.

## Live site, done Saturday 19 December 2026

### Done

- `https://drop-back.app` serves the store and dashboard from the VPS, with Postgres 18 and one watcher, each in its own container. See `deploy/live/README.md`.
- Request limits per address in nginx, with a strict one for receipts.

### Evidence

- A full run through the public site: an $8.00 mug was bought, protected (`ca94f83bb36d68e9481a8f2e533e96370b77e4233cf11e5f3daabbf1e0d1a5e3`), dropped to $6.40 and paid 1.60 tUSDC (`f666cddb7096a4777020b6d4b034b6d154927f2483cbbe134ef422222db9503d`). One watcher ran on the VPS and one on a laptop. A script acted as the wallet, and the keeper ran on the laptop.
- The store was restarted between purchase and payout. The order survived.
- Valid certificate until 19 March 2027, with automatic renewal. HTTP redirects to HTTPS. Ports 3300, 5432 and 8080 are closed from outside.
- The $120.00 item is hidden and cannot be bought. The eleventh receipt request in a row was the last one allowed; later ones got 429.
- The server's 16 other sites gave the same answers before and after.

### Open

- Payouts are not automatic on the live site. The keeper needs a second watcher, and the product needs three, held by three people on separate hosts.
- The database has no backup.

### Next

Gate 1 (zkTLS) and gate 2 (passkeys) on the real domain.

## Gate 1 (zkTLS), done Saturday 19 December 2026: PASS

`scripts/gate1/` proved `https://drop-back.app/api/price/kb-7f3a` three times with zkFetch 2.2.0 in its default (TEE) mode and sent each proof to Reclaim's verifier on testnet. The limit was 90 seconds.

| Proof | Mode | Signer | Seconds | Accepted | Transaction |
|---|---|---|---|---|---|
| 1 | TEE | `0x244897572368eadf65bfbc5aec98d8e5443a9072` | 13.1 | Yes | `df12ee4b7143b250aae22ff016ffa24be7d803d75854fe0d543048039270da09` |
| 2 | TEE | same | 12.8 | Yes | `e04485273002724fe0a45808b8b10c2f78fc3257de41497e9a97042654c930c8` |
| 3 | TEE | same | 12.0 | Yes | `f47cfb5ec5eaf10086804db708b3aa60e8edde6a2cca19c97bf29bf84745dd09` |

- We rebuilt the digest with the formula in `AGENTS.md` section 6. It recovers the attestor's address for all three proofs.
- With one bit of the digest changed, the verifier refuses each proof with error 5, `SignatureMismatch`.
- Three proofs used three of the quota. zkFetch repeats failed attempts by itself, so the script blocks a second paid attempt.

### What this changes for `submit_zktls_reading`

- The signed `context` holds more than the price: two TEE measurements (`pcr0_k`, `pcr0_t`), a `providerHash`, and a `tee_session_id` that is different in every proof. The contract must take the session ID from the caller and check that it is a UUID. Everything else can be pinned.
- If Reclaim updates its TEE software, the two measurements change and pinned values stop matching.
- `providerHash` did not change between proofs of one listing. It is a hash of the parameters, which contain the listing ID, so it will differ for each listing. How the contract gets it is still open.
- zkFetch is AGPL-3.0 and downloads a native library. It stays outside the workspace, so `pnpm demo` does not install it.

## Gate 2 (passkeys), Saturday 19 December 2026: PASS

`https://drop-back.app/passkey-test` creates a passkey wallet with smart-account-kit 0.11.1, places a simulated order and protects it with one `create_policy` call.

### Evidence so far

With Chrome's **simulated** authenticator, which approves without a fingerprint (`scripts/gate2/virtual-passkey.ts`), on the live domain:

| Step | Seconds | Transaction |
|---|---|---|
| Wallet created | 6.7 | `a7b4c33b9d10f150ad7bdc8879477941b886a3de157dacba5204f9c6543e20a5` |
| Purchase protected | 10.9 | `f90e70aebf041216f20384c64ba0af7bbf216d046316e5589fa464613ec4b9d3` |

Both were sent and paid for by our relayer, so the wallet held no XLM. There was no seed phrase.

### Real devices

Three runs by a person on the live site, each with a real passkey. The site's log names the browser.

| Device | Wallet created | Purchase protected |
|---|---|---|
| Mac, Chrome 159 | `f39df2a6407a03601e18272d106057ebb1ec08f0c57beb507d76d66ea34fe06b` | `ff19342b2220fcc626ad976170d3e57ad0cbe5293fe136f482ae544f849d0f08` |
| Mac, Chrome 159 | `5adebaebacf97e0f3bf774f20744ac0c8891687cb386f5db639ab8d3532bd6c8` | `9f8a7fef0bb1c1f434e2b7e1679dbc88f84960b990e608f376390ce99840d841` |
| iPhone, Chrome 159 | `5c9faa6b15a7ea1694537527553a2381507ae9be2789a4b3e7a37f3a8e7476d5` | `9cec0ce816dcf7595b2c0e215e1e662429094cee600b5f69cc2b625006d5d4b6` |

Android is not tested.

### Relayer

- The library's shared relayer answers our domain with 403, "Origin is not allowed".
- Its proxy runs only on Cloudflare and needs an API key for another company's service. So we wrote our own, `POST /api/relay`, in the store. It pays only for creating this exact wallet and for `create_policy` on our contract, at most 1 XLM each, and never signs a call for its own account.
- It sends one transaction at a time, so shoppers who act together wait about 5 seconds for each other. It has no daily limit of its own, only nginx's limit per address.
- smart-account-kit and its contracts have not had an independent audit. Testnet only.

### Next

Connect the wallet to the order page.

## Wallet on the order page, done Saturday 19 December 2026

### Done

- "Protect this purchase" works. It creates a passkey wallet, or opens the one this browser already has, gets the store's receipt and calls `create_policy`. The store pays the network fees.
- The gate 2 test page is gone; the order page replaced it.
- `pnpm wallet:testnet` presses the button in desktop Chrome with a **simulated** authenticator and checks everything on testnet.

### Evidence

On a local store, with the contracts on testnet:

- With the relayer unreachable, the shopper sees an error. Trying again finishes the same wallet and needs no second passkey: `00c8aabef87e2354a886d0d367e64b763582346e1ca0cc8b8f492acc1a5f5ae4`.
- Cancelling the passkey request protects nothing. Trying again works: `f0c7263784d98a58759a0ac72abc35804bdf17a4f802dba4d268249af0cf8c5f`.
- A fourth purchase is refused.
- After a price drop, three watchers and the keeper paid all three purchases, 1.20 tUSDC each, into the passkey wallet `CCXTF2O4HZQSCDZQXMNQNX2ZEGCSUWAR7GYW7XNMQ2Z3SEUUJKJHMWZB`. Claims: `0d45da5f753ae38709f129613b7b77823d6f0e97589395991f7edde761f463d5`, `a3008fd2b2f6b235e0cd4c5483617ea700b990d7ca9d4b706fafa83d885e33cf`, `f828643a510f75604b9b298410ec04a5da5aa51a3e82fcd2e3c2931800111ca2`.

### Open

- The live site does not pay out by itself: its keeper is off until a second watcher runs. (Solved below.)
- A wallet belongs to the browser that made it. Opening it in another browser is not supported.
- The page cannot send the USDC in the wallet anywhere yet.
- The fee payer has no daily limit of its own.

### Problem

The first update of the live site could not create wallets, for about ten minutes. A production build gives pages and API routes their own copies of the Stellar library, and the shared fee payer mixed their objects. The development server does not show this. Fixed by passing text instead of parsed XDR. The same test now also passes on a local production build, payouts included (claims `99ccff22216085339a43be5803f366b12095a7272ae481180d42c814c109736c`, `88fa38ac5ba7b32cd1d343bd2c47e646c0d127f5ccc715b923ad56f8a1c3a437`, `1df29ab6f33245fcffa018f2471e07598d15b3d031674b174794ffce9fa37251`).

## Automatic payouts on the live site, done Saturday 19 December 2026

### Done

- The live site runs a second watcher and the keeper. Both watchers are on the same server as the store, so **they are not independent**: whoever controls the server could sign a false price. The pool page, the README and `deploy/live/README.md` say so.
- The watchers and the keeper share one private network and listen on `127.0.0.1` only.

### Evidence

- `node --env-file=.env scripts/wallet.ts https://drop-back.app`: a $6.00 notebook was bought and protected (`792631650b4ea616b1ea2e0c766c75734a906ae74661044c4499282ad43372fc`), and its price lowered. 82 seconds later, 1.20 tUSDC had arrived in the passkey wallet (`2e42ca209eb036f143682385db054e1145902daf351343fb8db7b634499a4d58`). The programs on the server did this alone; the laptop only acted as the shopper, with a **simulated** authenticator.
- The keeper also paid two purchases made with a real passkey in the gate 2 test, whose price a visitor had lowered: `221d0a54113cfb987f6a5da2587d960a00221f527597c3d10f2148926a3c3229`, `f2c104d5a77e8fef44f4600a0c71326c6ff3918993e0ec320c71ebfcc7d1e742`.

### Open

- Three watchers held by three people on separate servers.
- The keeper asks for the price of every active policy on the contract, including those of local test stores, and logs a 404 for each until they expire.

## zkTLS readings in `attest`, done Saturday 19 December 2026

### Done

- `submit_zktls_reading`, following section 6. The contract rebuilds Reclaim's message from text pinned in the constructor. The text is in `deploy/zktls.json`; `zktls_config()` shows it.
- Both open questions from Gate 1 are settled. The provider hash is rebuilt in the contract from pinned text. The session ID is taken as 16 bytes, so it cannot carry other text.
- Reclaim's attestor source (`claimTeeBundle.ts`, `sev-snp/allowlist.ts`) says it does not check the enclave software's fingerprints and leaves that to us, so both are pinned. Ours are in Reclaim's published history, commit `e68c998` of `reclaim-tee`, 3 December 2026.
- `sendExpectingFailure` now checks **why** a transaction failed.

### Evidence

- Contract tests: attest 27, claim 15, policy 16, pool 19, shared 3, all passing. Test 17: all three real proofs match byte for byte. Test 18: a changed price, listing, time, owner, session, signature or recovery ID is refused, and so is a genuine proof about Steam signed by the same attestor (from Reclaim's public examples). Changing any one of the 12 pinned pieces breaks the real proof. In these tests a stand-in replaces Reclaim's contract; the testnet run uses the real one.
- Testnet, trial contract `CCPJJWANZ5D6JUDESAOMHSNK4KGNKO27OF24EUUMSK5WIG2OFOBMUN4F`: real proof accepted `6ade2a82a3a2b3d7a4985c9aa4cc9872dc67cc57788550cb59b1ab4039b5ee5c`; reused `b502ce67b251a2f34e1ce42230e0785ef4fb9b5f94011bc699073851f0e360db` (error 306), changed price `9ce72e9fbeb4f156396555e69c491d601d0e7b16851bcbd3245e30b3435001a5` (313) and Steam proof `46013ffbc2885be5688aaeb2bd5054b5e23773b72044e0502df21062aca812d1` (313) refused.
- `pnpm demo` passed in 133 seconds with the new `attest`.

### Problem

The first trial's three refused transactions had failed for the wrong reason: they did not declare a storage entry that the check reads. They are not used as evidence. The trial now declares it and checks the reason. The demo's two refused transactions already failed for the right reasons, and this is now checked as well.

### Open

- The live site still uses watcher readings and the older `attest`. Switching needs the prover, a keeper that uses it, and a new deployment of all four contracts.
- Not yet tried: a fresh proof within the real 15-minute limit. Each proof uses Reclaim quota.
- Reclaim has updated its enclave software several times since August. An update stops new readings until we deploy again, so check the fingerprints before the video and on submission day.

## Prover and zkTLS keeper, Saturday 19 December 2026: built, payout NOT yet shown

### Done

- `services/prover` makes Reclaim proofs with a daily limit; the keeper can use it instead of watchers. `pnpm zktls:e2e` runs the flow on a temporary deployment.

### Evidence

- `attest` accepted three fresh proofs of a live price under the real 15-minute limit: `2bcf3a2f5be76ebbce512a3af8e17aa098981a56fb5d0ca14ee5616bd7925657`, `090e7eafbbd01a8a555a73480aa268163886b517a15fb536555157338377c923`, `b35befac56bb0013ed805a3ec7d5417bc8f52a3c4ed38b0d2d965b0690b15960`.
- Tests: shared 11, watcher 12, keeper 29, prover 13, web 42. `pnpm e2e:testnet` with watchers still pays exactly 25 tUSDC.

### Problem

`pnpm zktls:e2e` FAILED: no payout. Reclaim's clock is 104 to 106 seconds behind (all six proofs so far), so the readings were dated before the purchase was protected, and the keeper kept buying proofs until the limit of three stopped it. The keeper now works out what time a proof would carry before asking, and does not submit one that cannot help. This is tested with a simulated slow clock only.

### Open

- Run `pnpm zktls:e2e` again. It needs two proofs. The local limit, now two a day, frees up at about 17:49 Lagos on 20 December.
- Six proofs used in total, of 100 until 19 January 2027. Each payout needs two.
- `deploy/live` has an image and a compose service for the prover, off by default. Checked on linux/amd64 without using a proof: it starts with no privileges, Reclaim's native library loads, the count is written to the volume, and an unknown item is refused for free. No proof has been made inside the container yet.
- The live site still uses watchers. Nothing on the server was changed.

## Day 6 order page, Saturday 19 December 2026

### Done

- The order page follows a protected purchase without a reload: protected, price dropped, first reading, a countdown, second reading, paid. Each ledger step links to its transaction. "Price dropped" has no transaction, so it is marked as the store's own record; no contract relies on it.
- After a payout, the amount, the time since the drop and the explorer link are at the top of the page.
- The "Drop the price" button is now on the order page, with a note that the visitor also plays the store.
- The store's database gets one new column, `listings.dropped_at`, by itself at the next start. A test starts from the old tables.
- `pnpm wallet:testnet` follows every step on the order page and checks the countdown. `PHONE=1` uses a phone's size.

### Evidence

- Web tests: 46 pass. `pnpm demo` passed in 136 seconds.
- Phone size, development build: 3 purchases paid, "Paid" shown 108 seconds after the drop (claims `deb79aa7992e267ba5a0d1b178392a9f238ba442ce703e5650e221723a65af45`, `1d361558621858d9fce50ba10410b348849ac6f11a326c1f176d03db20c8f88a`).
- Desktop size, production build: 3 purchases paid, "Paid" shown after 99 seconds (claims `fa612204586d43a28906ba34afde238588b47c60683d5c982a418ac337fd8602`, `8447d8ca61a2d92e65e2b1d30f73bfdd08eaf4c79d085a1713de6d3baed8d58b`, `8ddcc5b05cf2e820d427c30788b7af9e4b66d32577574a3454fd9063c9dfd2aa`).
- In the phone-size run, the live site's keeper paid one of the purchases before the local keeper did. It was paid once.

All of this ran in desktop Chrome with a **simulated** authenticator, on a local store with the live contracts.

### Open

- Gate 4 still needs a run on a real phone with a real passkey. The live runs below used a simulated authenticator.
- On the live site, "Protect this purchase" took 25 to 45 seconds for a new visitor. It took 10 to 38 seconds locally. Cause and fix below.

### Live site, same day

Updated to commit `e4bf27e`, after a database backup (`/opt/dropback/backups/20261219T193933Z.sql.gz`, on the same server). The existing listings were kept and the new column was added.

Three full loops in a row on `https://drop-back.app`, all paid by the server's own keeper:

| Run | "Paid" shown after the drop | Claim |
|---|---|---|
| Phone size | 82 s | `35b16dde319157997f683ca42fdd2948b43bf654a960f296ff3c16f1b0796abc` |
| Two visitors at once, A | 81 s | `43e168cbef35362c3a988cddc79dd85b05b5301b1e5d8f1eba3daa8d555a32d2` |
| Two visitors at once, B | 79 s | `c4ab07f301c44e85e88636ea38ee3ebe38b257010c61858104c9064c7673614c` |

## Faster protection, Saturday 19 December 2026

### Cause

Measured request by request on the live site. A new visitor's protection sent two transactions (about 6 seconds each, mostly the network confirming them) and about 15 smaller requests, nearly all one after another. They took 0.25 to 1 second each, and up to 3 seconds when the connection was slow. The wallet library searched the wallet for its rules one at a time, simulated the call again and asked for the result again, although our relayer does both.

### Fix

- The page names the wallet's only rule, number 0. The wallet contract still checks it.
- The receipt and the protection call are prepared while the wallet is being created.
- The page sends the signed call to our relayer itself. The relayer answers only after the network has confirmed the transaction, as before.
- The page now says when it is waiting for the network, and for about how long.

### Evidence, local production build

| | Before | After, two runs |
|---|---|---|
| New wallet | 15.8 s | 18.7 s, 11.0 s |
| Saved wallet | 12.8 s | 10.2 s, 8.6 s |
| New wallet, without the two relayer calls | 6.3 s | 3.8 s (first run) |

The totals vary because one relayer call took between 2 and 8 seconds. `scripts/wallet.ts` passes with 3 payouts, a cancelled passkey and a broken connection (protections `1a31b0241bd611426a28195b9e5be8eb69451678c827e729e9d23934db0bec36`, `ede70c5c390572da05209a45a514024607ede2f37b9e3281b7edf0d7c2f272b3`, `935a6744d1b5a2beee519ead323f12b3fa3f0c76118e9aab979e605b590fed3b`).

### Open

- Not on the live site yet, so the gain there is not measured.
- Today's tests used 19.45 of the live site's 20 USDC daily promise limit. New protections there work again from 00:00 UTC on 20 December.

## Security review (the plan's day 7), Saturday 19 December 2026

Report with every attack and the section 9 table: `docs/security-review.md`.

### Done

- No contract change was needed. Four attack tests were added: claims by strangers, floods of readings, many small policies, and used orders after their storage lifetime.
- Each network address now gets 6 receipts and 24 sponsored transactions a day. Before, one visitor could use up the day's payout limit.
- The keeper now closes unused policies after the grace period. Before, their money stayed reserved for ever. One older keeper test expected such a policy to stay active after its grace period; it now expects it to be closed, unpaid.

### Evidence

- 84 contract tests and 117 TypeScript tests pass. Clippy, formatting, lint and type checks are clean.
- `pnpm demo` passed in 158 seconds (claim `a02023f18c6be53f640ccc723e4f3ee888982eed2a77b6c2bfee7c4370c0d640`).
- Keeper expiry on testnet with temporary contracts: closed once by `6238ceea8cf8f6eb5e959f1d0e8ca1deba88d80988287b1a6153616d438e0414`.
- Production build: the wallet test passed with 3 payouts. The seventh receipt and the 25th sponsored transaction from one address were refused.

### Problems

- My first version of the address limit also applied to a local store, because Next.js fills in `x-forwarded-for` itself. It would have limited `pnpm demo`. Fixed, with a test.

### Open

- Two watcher keys and the store's key are on one server. This is the largest remaining risk.
- Test purchases on the live site now count towards the limit of 6 per address.

### Live site, same day

Updated to commit `5ad3254`, after a database backup (`/opt/dropback/backups/20261219T202215Z.sql.gz`, on the same server). CI passed for the same commit.

- The main pages answer 200, and all five services run without a restart.
- After six receipt requests from one address, a seventh from a new session with a faked `X-Forwarded-For` was refused with `visitor_limit`. The six were refused with `daily_limit`, because the day's payouts were already used up, so nothing was promised.
- Not checked on the live site: a full protection and payout with this version, because of the same daily limit. The keeper's expiry cannot be seen there before the first protections end, in January 2027.

### Daily limit raised, same day

The live store now promises at most 100 tUSDC a day instead of 20 (`DAILY_LIMIT_CENTS=10000`). Approved by the project owner. The pool had about 713 tUSDC free.

Checked with one purchase on `https://drop-back.app`, with a **simulated** authenticator. This is also the first full live run of commit `5ad3254`:

- Protected in 12.2 seconds with a new wallet (`bc633cbca853710c4c4fecdfc42335308f78e3abea77dc6482442fb525d213b9`). Before the faster version it took 25 to 45 seconds.
- "Paid" shown 85 seconds after the drop, by the server's own keeper (claim `06325789f1f44da9e7dae310a4fb111f9034941791cbcc917f6b8086f5bf761d`).

## Design system and the first three screens, Saturday 19 December 2026

Item 1 of the approved list "make it behave like a real product". **The project owner found this design too generic; the next section replaces it.**

### Done

- `DESIGN.md`: two brands, the shelf label and its states, colours, type, spacing, motion and wording. `CREDITS.md`: the source of the photograph and the fonts.
- Three pages on real data: product, protection detail (`/protections/<order>`) and payout receipt. Details and receipt read the contracts' events; nothing on them is sample data.
- Shop name "Halfwatt", invented brand "Tolve". Web searches found no shop with that name; this is a basic check, not a trademark search.
- The other pages keep their old look under `app/(old)` until they are redesigned.

### New dependencies

`@fontsource-variable/archivo` and `@fontsource-variable/familjen-grotesk` 5.3.1 (both OFL-1.1). They serve the two fonts from our own site, so no visitor's browser contacts a font company and the build downloads nothing extra.

### Evidence

- 117 TypeScript tests, lint, type checks and the production build pass. New checks cover the return to the protection page after a price drop, and dates.
- Three real $120.00 to $95.00 payouts were watched on the new pages, the last one on the production build: claims `57ad666892978169ded828db76ea67282517f5f3a0225afa5ac9ffe8f8bede79`, `f9a72088d90d63dcd222ef29cabd9027c933058c0665fb582697834d8fd1e796`, `5097ddfba05b741bc01b13085f4c8ddd1622ca87ad832b243fb18eabe5a8cfda`.
- Wallet test passed with 3 payouts. `pnpm demo` passed in 140 seconds from a separate copy of this code (payout `e0a57c07f722f9b5016cba859beb0325d530f5be0c9df5e27630736f1aa59861`).
- Pictures at 390 and 1440 pixels are in `docs/design`. No page scrolls sideways at either size.

### Problems

- Not tested yet: the page shown when the network cannot be reached, keyboard and screen reader use, and the new pages on a real phone.
- One test purchase was left protected and unpaid, because a script of mine stopped early. It reserves 30 tUSDC in the live pool until the keeper closes it after 18 January 2027.
- Protections still disappear from these pages after 7 days if the store restarts. The next item fixes that.

### Next

Approval of the three screens, then database migrations, permanent history and passkey sign-in.

## The whole site redesigned, Saturday 19 December 2026

The project owner asked for the finish of a large shop: big photographs, icons, motion and no empty pages. This replaces the first design. It also covers most of items 8 (shop) and 9 (DropBack pages). **Waiting for the owner's approval of the look. Not on the live site yet.**

### Done

- Shop: home page with a lamp that stays lit when the room is dimmed, an alarm clock that shows the visitor's time, 15 products in four groups, sorting, photo galleries, a bag, a checkout for several products, order history and owner page. Each product in the bag becomes its own order, because a protection covers one order.
- DropBack: a landing page with a movable example price (labelled, uses the real rules), live pool figures and latest real payouts; a six-step progress line; rules, privacy and help pages.
- 18 photographs under the Unsplash License, with sources and changes in `CREDITS.md`. Brand marks of other makers were retouched or the photograph replaced. Icons are our own.
- Link-sharing images, "page not found" and empty pages. The old pages are gone.
- `COVER_UP_TO_CENTS` replaces `SHOW_VIDEO_ITEM`. All products are visible, but the live site protects only purchases up to $10.00, so visitors cannot drain the pool. `AGENTS.md` section 7 says so.
- The store adds products that are new in the catalogue to visits that began earlier.

### Dependencies

`@fontsource-variable/geist` 5.3.1 (OFL-1.1) replaces Familjen Grotesk.

### Evidence

- 120 TypeScript tests, lint, type checks and the production build pass. New tests cover the cover limit, the bag, several orders at once and products added later.
- A real $120.00 to $95.00 payout was photographed at every step on the new pages: claim `3af523ecff56be0c6f7e4afc6958642ea65077a8f0ac601170661c3dcd47e703`, 25 tUSDC. A double click on "Place order" made one order for each product, not two.
- Wallet test passed with a **simulated** authenticator, on the development server (claims `38bad33d15d4d9a4823f1c489ea21fac87db53e132f04f65125fb42a4e4d83a3`, `61df93b5bf864efd678f327eea46bea72987cd1a621c721bd3aa2374720f518a`) and on the production build (claims `79c7370f94bff27206b638ea5790c684f5a87bf291f8dae8d5386db7d9c7b049`, `e847c9eb836c68a4165674257e38826cbbd38240ea84bf315bc897d24c1d4b7e`, `7a1ae52a24969784403abc7d6e1f7f91a7a3c722995ecd9df987b7074e7e35bf`).
- `pnpm demo` passed in 130 seconds from a separate copy (payout `0bbbca3df91c1d402e6db0ee10b162aa47be577ef617ad53494e950dccb17d8c`). It ran before the last file rename, which changed no behaviour.
- Built version, simulated phone with a slow 4G connection and a processor slowed four times: the largest element appears after 0.5 to 1.8 seconds on four pages. 50 links followed, none broken. No sideways scrolling at 390 or 1440 pixels. Pictures are in `docs/design`.

### Problems

- A component file named `icon.tsx` worked in development but broke the production build, because Next.js reserves that name. Renamed to `icons.tsx`. The build now belongs in the checks before every commit.
- Not tested: a screen reader, and the pages on a real phone.
- Checkout is still simulated; item 3 replaces it. Protections older than 7 days still disappear if the store restarts; item 2 fixes that.

### Next

The owner's approval of the look, then item 2: database migrations, permanent history and passkey sign-in.

## DropBack's own design, Saturday 19 December 2026

The owner approved the shop's look, but found DropBack's own pages generic, and then too boxy. This replaces their design. **Committed locally; not on the live site yet.**

### Done

- One idea carries every page: the price is a smooth line across the screen, and the space that opens when it falls is the shopper's money. Visitors move the price on the landing page; a real protection uses the same drawing, pale green until the money has moved. `DESIGN.md` describes it.
- The shelf label, its turning price and the condensed typeface are gone. Round corners, soft shadows, Figtree type, a new logo, icon and link-sharing image.
- New on the landing page: "Go on, try to cheat", where the visitor decides what three watchers say and sees what the contract would do. It says that two lying watchers would succeed, and that our own team runs all of them today.

### Dependency

`@fontsource-variable/figtree` 5.3.1 (OFL-1.1) replaces Archivo.

### Evidence

- 120 TypeScript tests, lint, type checks and the production build pass.
- Two real $120.00 to $95.00 payouts were photographed at every step: the second claim is `8ebe777d0742a5701cfb63deeda2de1acec82845e3b7c754f4ddd7e944d54dfd`.
- Wallet test with a **simulated** authenticator passed with three payouts, two of them claimed by this run's keeper: `fd9a72fc58cab0a5bf67cfe8ba4afd6fec12d7ec6c799c2f0d26b9cc260ec2bb`, `f70ea7d86a6796468d459816bbb23d63f1a04ed68189814ba0a561adc426a8f9`.
- `pnpm demo` passed in 137 seconds from a separate copy of this code: payout `c707e9adcc241ee28f47ca449a139e369e96453a6f7f766f457dddc059a234e0`.

### Problems

- Not tested: a screen reader, and the pages on a real phone.

### Next

Item 2: numbered database migrations, permanent protection history and passkey sign-in.

## Migrations, permanent history and passkey sign-in, Sunday 20 December 2026

Item 2 of the approved list. **Committed locally; not on the live site yet.**

### Done

- **Migrations.** `lib/migrations.ts` holds three numbered changes. The store applies what is missing when it starts, each completely or not at all, and two stores that start together take turns. The first change accepts the live database as it is.
- **Permanent history.** The contracts' events are kept in the store's database, saved together with the reading position. A protection no longer disappears after a restart once testnet has forgotten it (7 days).
- **Passkey sign-in.** The passkey that approves a first protection also opens that visitor's orders, without an extra question. In an empty browser, "Sign in with your passkey" brings back the orders and the wallet. Orders placed before signing in move along. There is a sign-out, offered only if the visitor can come back.
- Help, privacy and empty pages say how this works.

### Security decisions

- A passkey is linked only if it signed exactly that approval **and** the order belongs to the visitor's session. The network's acceptance alone is not enough: anyone can write a wallet contract that names a stranger's public key.
- Signing in needs a fresh random value that works once, for 5 minutes, and the browser's own statement that it was on our site, with the fingerprint, face or screen lock checked.
- A passkey never takes over orders that another passkey opens.

### Evidence

- 139 TypeScript tests pass, 19 more than before; one more needs a database server and runs in CI only. Lint, type checks and the production build pass.
- Against testnet, with a temporary database: 223 real events kept (84 protections, 78 readings, 61 payouts), the same 223 after a restart, and no duplicates after a simulated long absence.
- Wallet test on the **production build**, with a **simulated** authenticator: after two protections all cookies and storage were deleted, a third item was bought, and the passkey opened all three orders. The third purchase was protected with the same wallet: `7c5a58a57a62d47788bad0d8083f4a2d2290b4ce052a6428db3fbdd906ecbeef`. All three were paid; one claim is `3862b46af356e400a1d8be675e583911904bf531b0673ba51f9770001e8f001c`.
- `pnpm demo` passed in 130 seconds: payout `8613cb4bdf6d7300ba8a66b8411a4b550a8d6eaef1dedd340f6b3eb69a7c4c2a`. After that run only the browser's sign-in code, button spacing and the wallet test changed.

### Problems

- The first browser run found a real fault that the unit tests had missed: browsers' `Buffer` does not know `base64url`, so nobody could have signed in. Fixed.
- Two stopped test runs left four protected $6.00 purchases that reserve 6 tUSDC in the pool until they expire, after 19 January 2027.
- Orders that were never protected still open only in their own browser.
- Not tested: a real passkey on a phone, and one that is synced to a second device.
- The migrations have not run on the live database yet. Back it up first.

### Next

Item 3: real on-chain payment, one order per payment, a starter balance and the wallet's balance.

## Live site updated, Sunday 20 December 2026

Commits `b2ac549` (redesign) and `04b119b` (item 2) are on GitHub and on `https://drop-back.app`.

- The database was backed up first. The three migrations ran on it: 28 orders before and after, and 89 protections, 82 readings and 64 payouts are now kept for good.
- Nine pages checked over the internet: all answer 200. All five services run.
- Wallet test on the **live site**, with a **simulated** authenticator: protected in 16.6 seconds (`087f2dc9458746b0b69557db2cb14cc29e6bb8c2a9dbcc1b660d00a3d285796c`), opened again with the passkey in an empty browser, and paid 1.20 tUSDC by the live watchers and keeper 77 seconds after the price drop.
- Problem: the first build on the server failed, because unpacking over the old folder kept files that we had deleted. Updates now use an empty folder; `deploy/live/README.md` has the new steps.

## Real payments, Sunday 20 December 2026

Item 3 of the approved list. **Committed locally; not on the live site yet.** `AGENTS.md` sections 1 and 7 now describe it.

### Done

- **Checkout is a real transfer.** The shopper's passkey wallet signs one transfer of exactly the total to the shop's account. The payment's number is part of the address, so each payment is for one checkout. Orders appear only after the network has confirmed it, and each links to its transaction.
- **Nobody pays twice.** The hash is kept before sending, and nothing else is sent while it may still succeed. After a lost answer, the next press finds the first payment.
- **Test money.** A new wallet gets $10.00 once: at most 50 wallets a day, and 3 for each network address. The wallet is created and filled at the same time.
- **Wallet balance** at the checkout, in My orders and in My protections. If the wallet cannot pay, there is no Pay button, only the reason.
- The passkey that pays also opens the orders later, so protecting is no longer needed for that.
- The demo, the two-keeper run and the wallet test now pay for real. `TILL_SECRET` is new; `pnpm till:testnet` fills that account.

### Evidence

- 154 TypeScript tests pass, 15 more than before; one more needs a database server and runs in CI only. Lint, type checks and the production build pass.
- Wallet test on the **production build**, with a **simulated** authenticator:
  - first payment with a new wallet in 15.2 seconds, after the first try had lost its connection: `eca53c42202132b7cb05cec7534d09c4bfeefb93d2fc9bab4803512fdf6658fa`; protected: `12673c5469234031b5e7c445d8e8b3b7600e675fcdc59e296ab50acb14a24a11`;
  - the answer of a payment was thrown away: the next press found it in 1.7 seconds, and the balance did not change: `8a533905b6b320063d73b0fc7d5f1fedaa3f458fc05a85189986f029310c4d73`;
  - too little money, a cancelled payment and a cancelled protection each left everything unchanged;
  - three purchases protected and paid by one wallet, one claim being `00410ddec010d5347b8248b884a57bbd60e010815782bfb116527e00bde86b6f`.
  - After this run only the heading of the order page changed.
- `pnpm demo` passed in 144 seconds: the shop received exactly 120 tUSDC once although the payment was sent twice (`e9c30bf10625aa93e6d34ae492aee8384e62cc860656383e14c7302321b8d5c8`), and the payout was 25 tUSDC (`b1933e92c7bc529ce4f7da928af315ad0d1b7528392982d40dd1ee3dd42b3a61`).
- Two keepers, one killed halfway: $120.00 paid, 25 tUSDC paid back once, 98 seconds after the drop: claim `573ac3214e68c053ada597372cdcb97670b106271ea51c65a4908ff6c3302db1`.

### Problems

- `pnpm e2e:testnet` had looked for texts of the old design since the redesign. It now checks the new pages.
- A new wallet can buy only what costs up to $10.00. Dearer items say so.
- Orders from before today were simulated, and say so on their page.
- If a shopper pays and never returns while the store was down, the payment stays recorded but has no order until their next visit.
- Not tested: a real passkey on a phone.
- The live site needs a till: a new account, its secret in `store.env` and test money in it.

### Next

Item 4: a real commission to the pool for each paid order.

## Live site takes real payments, Sunday 20 December 2026

Commit `c9b354e` (item 3) is on GitHub and on `https://drop-back.app`.

- The database was backed up first: 31 orders before and after. Migration 4 ran. 13 pages checked over the internet: all answer 200.
- The shop's account was created on the server; its secret has never left it. It holds 1,000 tUSDC (`ed9d3225cedc22b0fc31873f047f5a83f8373f3179f5ac0fac1d46f3cc00fbaa`). The web server also limits payment requests now.
- Wallet test on the **live site**, with a **simulated** authenticator: paid in 17.3 seconds (`137342634a0159f0ac761688c3463ea3dea2ef42b41508e53135165022656be0`), protected (`60f1ca0f8357f136a43ec0f7ea279cdaf70741f20bcc75dd09af4e22de36ba82`), opened again with the passkey in an empty browser, and paid out 73 seconds after the price drop.

## Commission to the pool, Sunday 20 December 2026

Item 4 of the approved list. **Committed locally; not on the live site yet.**

### Done

- The shop sends 5% of every payment to the pool with the contract's `contribute`. The order page links to that transaction, and the pool page shows the total.
- The store does this by itself, every 15 seconds from its start, so a restart skips nothing. The same rounds now finish payments that a crash interrupted, also if the shopper never comes back. That closes the open problem of item 3.
- As with payments, the hash is kept before sending: a commission is sent once.

### Evidence

- 159 TypeScript tests pass, 0 fail; lint, type check and production build pass. Contracts did not change. New tests: 5% once per paid order, also when two rounds run together; a commission that may still arrive is not sent again; a failed one is.
- `pnpm demo` from a clean copy: passed in 150 seconds. The shop received 120 tUSDC (`d57bb878b1bd3a594592038f4b6434f83378e9f14d60387d70474a0ea83bfe89`) and sent 6 of it to the pool (`c3a69a368247de87d2a4238a51d4022c9801934525d85c43474f46a3a062c37b`). The pool ended with exactly 981 tUSDC: 1,000 + 6 - 25.
- Two keepers, one killed halfway: commission `4c63645b6296ea0586db92909a0ea66c316e56390c4f4a7a93e84f84a9572992`, and 25 tUSDC paid back once, 78 seconds after the drop: claim `4add189645d59b8bb291e9264cd037c5d67d00f0992611ec72eb543609146bef`.
- Wallet test in Chrome on the production build, with a **simulated** authenticator: every check passed; 1.20 tUSDC for each of three purchases. Its exit code was not recorded: the keeper was stopped while printing, and its message overwrote that line. Nothing is checked after the last passed line.

### Problems

- The 5% is our own assumption, not an agreement with a shop.
- Most of the pool is still money that we put in. At 5%, commissions pay for payouts only if few purchases fall in price.

### Next

Item 5: the owner's area. Item 6, the 24-hour deployment, must run by Tuesday 22 December.

## Commission live, Sunday 20 December 2026

Commit `ee3ee10` (item 4) is on GitHub and on `https://drop-back.app`. The database was backed up first: 34 orders before and after. The live shop then sent the commissions it owed by itself: $0.86 from 3 payments.

## Owner's area, Sunday 20 December 2026

Item 5 of the approved list. **Committed locally; not on the live site yet.**

### Done

- `/admin`: name, price, stock and "for sale" of every product, in the visitor's own copy of the shop. `/admin/orders`: paid orders, money received and commissions, with both transactions of each order.
- The price set there is the one that the watchers read. Other visitors are not affected.
- The main shop, which new visitors start with, opens only after the owner's passkey has signed in. A session cookie, the owner's orders or a claimed wallet address are refused (tested).
- Stock is real: a purchase takes one, a failed payment returns it, and the last one cannot be sold twice. Sold-out and hidden products cannot be bought.
- An order keeps the name it was sold under. Migration 6 adds all this; products already in visitors' shops start with a stock of 25.

### Evidence

- 171 TypeScript tests pass, 0 fail; lint, type check and production build pass. Contracts did not change.
- Used in Chrome on the production build: changed a price, a name and the stock, and the shop showed them; a price of "abc" was explained; a sold-out product could not be bought; a visitor could not open the main shop. Every page looked at on a phone and a desktop size.
- The main shop's page was only photographed in a throwaway copy without the owner check. The check itself is covered by tests with real passkey signatures, but nobody has used it in a browser yet.
- `pnpm demo` from a clean copy: passed in 154 seconds, 25 tUSDC: `d5dd57909950c7794b9693dce2c4a230ffa9585524e6934b12e7805e5c32dadb`.
- Wallet test in Chrome with a **simulated** authenticator: passed, 1.20 tUSDC for each of three purchases after 105 seconds.
- Two keepers, one killed halfway: 25 tUSDC paid once, 78 seconds after the drop: claim `62586159aecff7bf071bdd6178abe18b0c15b41225aacac65294a8c40d456d30`.

### Problems

- Products cannot be added, and photos and descriptions cannot be changed.
- Nobody can change the live main shop until the owner's public key is in `OWNER_PASSKEYS`. It can be read from the database after their first purchase there.
- The owner's sign-in lasts 12 hours and ends when the store restarts.

### Next

Item 6, the 24-hour deployment, must run by Tuesday 22 December.

## Owner's area live, Sunday 20 December 2026

Commit `84b7af1` (item 5) is on GitHub and on `https://drop-back.app`. The database was backed up first: 34 orders before and after. Migration 6 ran. 9 pages answer 200. On the live site, changing the main shop without the owner's passkey is refused (403), and a visitor's own price ($7.50 instead of $8.00) is seen by that visitor only.

## The 24-hour version, Sunday 20 December 2026

Item 6 of the approved list. **The contracts are on testnet. The website for them is ready, but not online yet, and no payout has happened on it.**

### Done

- A second deployment with the product rule, 24 hours between the two checks, and Circle's testnet USDC: `deploy/testnet-24h.json`. Pool, policy and claim run the same code as the 60-second demo. `attest` is the newer build that can also read zkTLS proofs; that is switched off, so both versions accept only watcher readings.
- The settings were read back from the network: gap 86,400 seconds, grace 86,400 seconds.
- `pnpm deploy:24h` and `pnpm fund:24h` do this again. The pool is **empty**: only Circle's faucet gives out this money.
- Every page says at the top which version it is. The wait in all texts follows the contracts.
- The server setup for both versions side by side, with separate shop accounts, databases and keepers: `deploy/live`.

### Evidence

- `deploy_attest` `572fdbbce8b1eba12d219e0cf7d24daf4f1df38a3588cd99171e89981d7c40a7`
- `deploy_pool` `5ff36aef1f5ef48b96ba450db5a95fc429014d11fee8effd2e3549db5acaa78e`
- `deploy_policy` `1b358953fde762cfcb8ee5489ad2a30532966a2b1154847a1de82e46f6e13e34`
- `deploy_claim` `f0e84c7b12994a642135895472d3945094975cb72d15c7537fc6ae9b5a2b0310`
- `wire_pool` `8664815717f15f94b68f8881f37ab435eb0d5c5291c08309483c3d1bc635e934`
- `wire_policy` `4aaee44883ac5ae8c692910162b7dbbfd827625dbba60a0570089aba6afd287a`
- Web tests: 106 pass, 0 fail, 1 skipped (it needs a separate Postgres). Type check, lint and production build pass.
- `pnpm demo` from a clean copy: passed in 153 seconds, 25 tUSDC: `a2114d6d0166bb2884e7b9d0bb9084195b735c1ac662c06f890b3e63844a47b6`.
- The production build ran locally against both deployments at once, and each showed its own contracts, wait and money.

### Needed before it can go online

- A DNS record: `24h.drop-back.app`, type A, to the server.
- About 40 testnet USDC from `faucet.circle.com`, sent to the admin account `GCYKU6PA7AKMOLEQ7ZN35MUTDJHGXGW755WQTWOUGQZ45H4YAPHSPAGF`.
- The first price drop there must happen by Saturday 26 December, or its payout cannot arrive before we submit.

## Own Stellar wallet and more test money, Sunday 20 December 2026

Item 6b of the approved list.

### Done

- A shopper can pay, protect and sign in with their own Stellar wallet (Varial, formerly Freighter). The fingerprint button stays first; an own wallet comes first for shoppers who used one before.
- The first time, the wallet is asked to accept the shop's test money (a trustline). A new account is opened by Friendbot.
- The server checks the signature of the wallet itself before it opens any orders. Signing in needs a fresh message that names our site. It never opens the main shop.
- "Get more test money" under My orders: $10.00 again, once a day for each wallet, within the same daily limits as new wallets. Migration 7 allows one gift per wallet and day.
- New dependency: `@stellar/varial-sdk` 7.0.0, the wallet's official library. It loads only when somebody presses the button.

### Found while checking my own work

- A browser chooses the ID of its passkey. Somebody could have saved a passkey under a stranger's wallet address, and that stranger would then have been signed in to the wrong visit. The sign-in now also compares the key; there is a test for it.

### Evidence

- Web tests: 113 pass, 0 fail, 1 skipped (it needs a separate Postgres). Type check, lint and production build pass.
- `pnpm own-wallet:testnet`, in real Chrome on testnet, with a **simulated** extension: no wallet, wrong network, three refusals, payment, protection, sign-in in an empty browser, and 1.20 tUSDC after 97 seconds.
  - payment `9f5c67709c3af64e724383a0f7a00ddf94c5719808e97c59cc17625ee84697e5`
  - payout and the two readings `86f2da89605f2c9b4692d9e571f63e58584e0ca134c20ab5d5b74c6224aae0ba`, `0cee68fdc84bf0373a053663723beea5cf03ce4dfec17d9e3b2261f12f5b04e6`, `7444cd6dea44f8fa202c83c7126fe7a1d7f0b065e3b0432b91df76239a38e55c`
- Before the last small changes (button style, one text, the sign-in check): `pnpm demo` passed in 159 seconds, the passkey wallet test passed, and the two-keeper test paid exactly 25 tUSDC once.

### Not tested

- The real Varial extension. Nobody has used it with this shop yet.
- The button for more test money paid out in tests with a pretended network only; on testnet we saw its refusal on the same day.

### Next

- Item 7: failure handling. The 24-hour version goes online once its DNS record and its USDC exist.

## Own wallet live, Sunday 20 December 2026

Commit `1b3f0e5` (items 6 and 6b) is on GitHub and on `https://drop-back.app`. The 24-hour version stays switched off there. The database was backed up first: 34 orders, 3 passkeys and 2 starter gifts before and after. Migration 7 ran. 14 pages answer 200.

## When something fails, Sunday 20 December 2026

Item 7 of the approved list. On GitHub and on the live site.

### Done

- **Lost answers.** The store sends the same transaction again until the network has decided, and always asks for the result as well. Sending the same one twice cannot charge twice. If the shopper's browser loses the answer, the page finds the payment by itself and opens the order.
- **Slow or missing network.** Every question to the network now has a time limit. Pages open with what we already know and say that it may be old. An order page never claims "not protected" when it cannot know.
- **Full pool.** The order page says so before the shopper signs, and the store then signs no receipt. If the pool fills up in between, the contract refuses and the shopper reads why.
- **Other refusals** of the contract (receipt too old, order already protected) are explained in plain words.
- An unpaid checkout ends after 15 minutes. The database has time limits too.
- While the store restarts, visitors see a page that tries again by itself (`deploy/live/unavailable.html`).

### Found while checking my own work

- On the old version with a silent network, `/pool` and `/dropback` had not finished after 20 seconds.
- My first repair sent a payment again but never asked whether it had arrived. Found by a run in which every answer to a sending was lost.
- The page that follows a protection cancelled its own question when the network was slower than its interval, so it never moved. It now waits for each answer.
- The test browser's script waited for ever after that browser had ended. It now stops with an error.
- The passkey test still expected an error message after a lost answer. The page now recovers without one, so the test asks for that, and for exactly one charge.

### Evidence

- Web tests: 126 pass, 0 fail, 1 skipped (it needs a separate Postgres). Keeper tests: 31 pass. Type check, lint and production build pass.
- Network silent: pages open after 5 to 10 seconds. Network down: at once. All answer 200.
- Whole journeys on testnet with a disturbed network (own wallet, simulated extension, each paid 1.20 tUSDC):
  - every answer to a sending lost (17 times): payment `5d4e7ee9fc108d06384c1eb8d54bf188483e544acb747c581667e8c45edd1ef3`, payout after 99 seconds `203333d22cc4a10eeee180840b8ac6000eabdf1598cd2a1c970de53a9cf7573c`
  - every answer 3 seconds late: payment `ffca849d4a774e32114669a9f88b63f0cabfad1240cc876140bdc6fd9c11e9ca`, payout after 96 seconds `7907afd86fceb5e78271dbf3e0f2a1590fdb9a86b2ec9421fe125a5740f0a3e2`
- `pnpm wallet:testnet`: passed. The payment whose answer was lost, charged once: `7e45b3714d60fc397c8784b5b947eb97d2c0b263a99e2c684e7f15bd8a9f7cb0`.
- `pnpm e2e:testnet`, two keepers, one killed and restarted: exactly 25 tUSDC, once: `d236e76ab409057aa875751d91adbef6095ec8be85c22b2df08a19b2cf3812bc`.
- `pnpm demo` from a clean copy: passed in 146 seconds.

### Not tested

- A really full pool in the browser. The contract and the store have tests for it. The page was looked at in a copy that was told that the pool is full.

### Next

- Item 10: health checks, a status page, and alerts for a low pool or a stopped keeper.

## Failure handling live, Sunday 20 December 2026

Commit `bba934e` (item 7) is on GitHub and on `https://drop-back.app`, with the new nginx settings. The database was backed up first: 35 orders and 4 passkeys before and after. 11 pages answer 200. During one deliberate restart of the shop, visitors saw "Back in a moment" for about a second, and then the shop again.

## Status, health checks and alerts, Sunday 20 December 2026

Item 10 of the approved list. On GitHub and on the live site.

### Done

- `/status` tells visitors in plain words whether the shop, the network, the pool, the payouts, the price checks and the shop's accounts work. `/api/health` is the same for programs, with 503 if something is broken. What we cannot ask is "Not known", never "Works".
- The keeper reports the age of its last round, whether it sees the network, payouts that failed, and how many watchers answer. If no round finishes for 10 minutes, it ends itself and Docker starts it afresh.
- New service `services/monitor`: reads the public address every minute and writes to the owner in Telegram when a part is broken or low twice in a row, again every 6 hours, and when it works again. It holds no account's key. Without a bot, the alerts appear in its log only.
- The pool counts as low when it has room for less than $10.00 of payouts, four of the dearest purchases that the live site covers.
- `.github/workflows/live-site.yml` looks from outside every 30 minutes, because a monitor on the same server cannot report that the server is down. GitHub then sends an email.

### Found while checking my own work

- The page first said that a payout "cannot get lost". That is not true: if our checks stop and the price goes up again before the second one, there is no payout. The page now says so.

### Evidence

- Tests: web 135 pass, 1 skipped (it needs a separate Postgres); keeper 34, watcher 12, shared 13, monitor 10 pass. 0 fail. Type check, lint and production build pass. Docker accepts the new `compose.yml`.
- A trial with the production build on this computer and the real contracts: one of two watchers stopped, the keeper killed, the shop's network cut. Each time `/api/health` said what was wrong, one alert came, and one more when it worked again.
- `pnpm demo` from a clean copy passed in 146 seconds, and the passkey wallet test passed.
- Own-wallet run, payout of 1.20 tUSDC: `131d66f37550bc45535ad57ca77a2d270fd3e359f6a29f87cf6947284588b9ed`.
- Two keepers, exactly 25 tUSDC once: `9894533c324439d175c03aa44028ee17a1f0cb29f00de0a4914f2be6e47ffd0c`.

### Not tested

- A message through the real Telegram. Nobody has made the bot yet; the tests use a pretended Telegram.
- The GitHub workflow. It can run only after it is on GitHub, and after the live site has `/api/health`.

### Known

- The 60-second pool has room for about 227 tUSDC more. Protections from our own tests hold the rest until their 30 days end, from 18 January 2027.

### Next

- The user makes the Telegram bot (`deploy/live/README.md`, "Status and alerts").
- The 24-hour version goes online once its DNS record and its USDC exist. Then item 11: README, licence and final runs.

## The 24-hour version is online, Sunday 20 December 2026

Commit `1213e16` (item 10) is on GitHub and on `https://drop-back.app`; CI passed. The database was backed up first: 35 orders and 4 passkeys before and after. The owner's Telegram bot is connected, and its greeting was sent without an error. So was its first real alert, about the small amount left in the 24-hour shop.

`https://24h.drop-back.app` is online with the product rule, 24 hours between the two checks, and Circle's testnet USDC. It has its own database, shop accounts and keeper. Their keys were made on the server and never left it.

### Evidence

- 20 USDC from Circle's faucet: 10 to the pool `703ad4297172f996f0f3ed14b420fb7634c61148ca29f95e2f99f7c472a69f59`, 10 to the shop `08d7a3c5e63a561dd05ffd18119aa2d82cc970a0543f48ef99713154b20eb144`.
- The first purchase there, with a **simulated** wallet extension and a real testnet account, `GAQSKX7DQV5TWDCPXTOT4MPVJANQUUJ56XMDMGFPUEZHEF3Q5KTU2BXA`:
  - paid $4.00 `9c068e47f43d2838fef3bcd3f5dace62f3f85021cc41a22fa61b5d719b09425a`
  - protected, 09:29:41 UTC `3946e9a1b90a81fa7c5f160b3d4fc29f070819ad971047f803a1f5d12258c560`
  - price lowered to $3.20 at 09:29:45 UTC
  - first reading, observed at 09:29:56 UTC `a1a3acff93b11e26fe2e67c2e0d520dc3be41bf6cf16fd64f1a619e24362223f`
- **The payout has not happened yet.** The second reading is possible from Monday 21 December, 09:29:56 UTC. It should pay 0.80 USDC.
- 8 pages answer 200 on the new address. `/api/health` says that everything works, except that the shop holds only 9.80 USDC for new visitors.

### Limits there, because only Circle's faucet gives out this money

- A new wallet gets $4.00, enough for the cheapest product, and at most 5 wallets a day.
- One day's receipts promise at most 4 USDC. The pool has room for 7.16 USDC more.

### Found and fixed

- The server could not save resized photos, because the folder belonged to another user. It made them again for each visitor and filled the log with errors. The image now has a folder that the shop may write to.
- "Low" for the shop's test money now means less than two gifts, not five. Most of a gift comes straight back as a payment.

### Next

- Monday, after 09:30 UTC: check the payout.
- Item 11: README, licence and final runs.

## README, licence and the owner's passkey, Sunday 20 December 2026

Item 11 of the approved list, first part. The README and licence are on GitHub (`74de27b`).

### Done

- Commit `368c9d8` is on GitHub and on both live sites. Both databases were backed up first: 36 orders and 4 passkeys in the demo, 1 and 1 in the 24-hour version. Resized photos are now kept: the second visitor gets the saved one, and the errors in the log have stopped.
- The main shop has its owner: the passkey that paid for order `A1BF3CE8`. Without it, a change of the main shop is still refused (403).
- The README is new, for a judge with five minutes: what it does, one command, how it works, what is proven and what is still trusted, what is simulated, the funding as an illustration, evidence, and known limits.
- MIT licence for the code. The photographs keep their own licence (`CREDITS.md`).
- `deploy/README.md` says how to compare the code on the network with this repository.

### Evidence

- A purchase on the live site with the owner's own passkey, not a simulated one: paid `3201850297939f0df85068d949a44b7fb2e3fd1deb43a1740de9aef071fdaa33`, protected `dde8065b5762b55c8345b54f1c3cc907c47f939e3fc47545c4dab4a2aa139673`, checked twice `7f4abaf46ea666fe0e4921afd94c5d2238a8069bc096d15dd124e3eadf56ca05` `edb3268367d24683367c429afcb6bcd12e08b2ef9211e4bb12617568812a8955`, and 1.60 tUSDC paid by the server's keeper `a9538d49b25f8f89e8dda73ca3cefb4f46615746eeadd35e049c11d033286beb`.
- Two more of the same owner: 1.20 tUSDC for a notebook `3e60929e4c859c8271fe6bdea75a4b213a3189756bddf6e01af61e9244100478`, and order `A1BF3CE8`, paid `713507d673675f62b11d596f601f1aca221f690ee288806b9a49930339cb9fa3` and protected `9f1b7dcbd021ea93569961a25aad0834ee3bea99e771a30406c7e458e51009b7`.
- The code of all eight contracts on the network has the fingerprint in our files.
- Contract tests 84 pass; TypeScript tests 217 pass, 1 skipped (it needs a separate Postgres).
- `pnpm install && pnpm demo` from a fresh clone, without any settings: passed in 222 seconds, 25 tUSDC `e864d72b58e2935b364c6dd11172a22257325cfab63efd4fe494d62c3bccae7b`. Earlier runs today took 146.
- 17 transactions and 4 sites linked from the README and guides were opened: all answer.

- The owner says that order `A1BF3CE8` was made on their phone, with a real passkey. It is paid and protected. Its price was lowered from $4.00 to $3.20 later the same morning, and the phone run is complete: see below.
- The owner received the monitor's messages in Telegram: its greeting, and "Only 9.80 USDC left for new visitors". The message "WORKS AGAIN" did not follow, because the monitor was restarted in between and remembers nothing.

### Found while checking

- A build of the newest source gives other fingerprints for `pool`, `policy` and `claim` than the deployed ones. Reason: the types that they share with `attest` gained the zkTLS entries after the deployment. Their own code is unchanged, and the deployed commits `1ad2200` and `13dbfab` reproduce every fingerprint exactly.

### Next

- Monday, after 09:30 UTC: the first 24-hour payout.
- The final runs of step 3: the live journey three times, once on a phone and once with two visitors at the same time.
- The video, and its link in the README.

## Final live runs: the phone and two visitors at once, Sunday 20 December 2026

On `https://drop-back.app`, paid by the server's own keeper. Every transaction below was looked up on the network and succeeded. Times are UTC.

| | Owner's phone, real passkey | Visitor A, 756-pixel window, simulated passkey | Visitor B, phone size, simulated passkey |
|---|---|---|---|
| Order | `a1bf3ce8` | `e540575a` | `3609573b` |
| Paid | 09:37:11 `713507d673675f62b11d596f601f1aca221f690ee288806b9a49930339cb9fa3` | 09:55:36 `7629d9b31f084c8d163699b05965afdf4a71fad64bfe50066846be0b5036ff28` | 09:55:41 `24f4eea71487131c550c1a7be62c2e22a019f9a606fe65e6e90f33afff556503` |
| Protected | 09:37:26 `9f1b7dcbd021ea93569961a25aad0834ee3bea99e771a30406c7e458e51009b7` | 09:55:46 `6a097a86673024a886ae2919cabcb1228a4da9307009ac75f571077526b5dead` | 09:55:51 `6f1f67f6be0a0cf3e39b27bf29c027bff75a81d409423052727565c3d72ccfa6` |
| First check | 09:53:46 `e1140141e93c4e1075bc12ec1054e21bd3257c82fa9926abd761aca60e2db1fe` | 09:56:01 `ad391572ac808dcafee9a953e6740c0711ef7e8642fd44b6874e46d58a115b4c` | 09:56:16 `385c517e1eeb21ddc147a097152e1b15c00a99258dcea7dcce59838c11d18746` |
| Second check | 09:54:46 `0176933d73d2fcd0f7a9eb621d53c7edf4b40a382a614f6c3b0a380f3e0b0439` | 09:57:01 `3d33223c47eb8bd6c183941e466350f0938d43a9caed8968555944259ba9cde7` | 09:57:16 `145ca4dce8c2738314a669742973e751e889a70135a93ecc041ab1d5b4084b58` |
| Paid out | 09:54:51 0.80 tUSDC `d4efc6a5b656dd30bc0f5fbc1464e54e00d6eb02b9a4952858bc445164b880ec` | 09:57:06 1.20 tUSDC `defb37119dcb99e1e45509391d8b7d25c8cb16046cf3edc7cfe77af7631b929f` | 09:57:21 1.20 tUSDC `7f4b48a5eaf5f896c972f8b77357603841faefcf0072ad64282cb57a62329603` |

- A and B ran at the same time. In the live database they have different sessions, listings and orders, and each has one payment and one payout. Both were opened again with their passkey in an empty browser.
- A and B were two automated Chrome windows on one Mac, with simulated passkeys. They were not two people.
- That the phone order was made on a phone is the owner's statement; the server does not record the device.

### Next

- Monday, after 09:30 UTC: the first 24-hour payout.
- The video, and its link in the README. Then the final table and verdict of step 3.

## Watcher guide and video script, Sunday 20 December 2026

### Done

- `docs/watcher-guide.md`: how another person runs a watcher on their own server, with a key that only they have.
- `docs/video-script.md`: 2:42, about 320 words, with the exact buttons of the live site. It buys the $8.00 mugs instead of the $120.00 keyboard, because the live site protects purchases up to $10.00.

### Evidence

- The operator's steps that need no second server were run from a fresh GitHub clone: install, make a key (file mode 600, and a second run refuses to replace it), write the settings, start both watchers. The watcher read and signed a live price of 480 cents, and refused a request that contained a price.
- systemd accepted the service file (`systemd-analyze verify` on Ubuntu 24.04), and Ubuntu offers Caddy as a package.
- **Not tested:** the whole guide on a new server, including Caddy's certificate.

### Found

- The contract's list of watcher keys is fixed when it is made, and one developer made all three keys. So independent watchers need new contracts for both versions, not only new servers.
- `scripts/lib/deploy.ts` takes the watchers' secrets. For this it must take only their public keys.
- The site reads the events of one set of contracts. After a change of contracts, it would show the older purchases as not protected. This must be solved before such a change.

### Next

- Monday, after 09:30 UTC: the first 24-hour payout. It comes from the present contracts, so do not replace them before it.
- The owner finds two operators and records the video.

## The video, Sunday 20 December 2026

### Done

- The first video, a screen recording with the Mac's voice, was rejected by the owner: too generic. It is not published.
- `video/dropback-film.mp4` replaces it: 2:05, 1080p, a drawn story around the same real recording, with a voice, music and captions. Not uploaded yet, and not in Git. `docs/video-script.md` lists what is real and what is drawn or simulated, and links each claim to its transaction.
- The voice is a computer's, Kokoro-82M (Apache 2.0), run on the owner's Mac. The music comes from our own program. Neither is a dependency of the project.
- Checked: every scene in still pictures; loudness -15 LUFS; no black stretch. Not checked: nobody has listened to it from start to end yet.
- The owner has no two people to run watchers. So the present contracts stay, and the site, the README and the film say that the watchers are not independent. `docs/watcher-guide.md` stays for later.

### Evidence

The journey in the film, on `https://drop-back.app`, order `3e22965f`. Every transaction was looked up and succeeded:
paid `ea487b8c6b89a8c88ee485da89801ffad4f79d2852d333ecf66e5271af22dbb3`, protected `49a563ad276bede424e51fb2a2835b24053847251279ecc947043cd6b3f36fa7`, first check `117d1b1a4038631cdfc9d80644411fda738440c7d3af200f4f435a99ec62bf6d`, second check `5d184dbe1fc3224745ab3f1c5b110b79270e1f1501c9472081fc21948d36fd86`, 1.60 tUSDC paid `2c5a442f937ba95755237a0b5b9c1a086d011454fe1a213a609c6d5e3c4bad76`.

The forged reading in it, `37422e7dd2bfd1587481363b1dda460674a7cbcc171b8c1e33b0c0cce2c4a7d4`, failed on the network, as it must.

### Next

- The owner watches the film with sound and uploads it. Then its link goes into the README.
- Monday, after 09:30 UTC: the first 24-hour payout.

## The watchers become AI agents, Sunday 20 December 2026

The owner's new film script says that AI agents act as the watchers. They were plain programs, so the owner chose to make it true first. This changes the earlier rule "no AI features", for the watchers only.

### Done

- The first version, commit `fbefed8`, used Claude and needed a paid key. The owner asked for a free AI instead. Online free plans are too small: Groq allows 100 requests a day, and a payout needs 8. So the agent now uses an open model, Qwen3.5 4B (Apache 2.0), on our own server.
- With `AGENT_URL`, a watcher asks that model what the item costs. The agent opens the shop's page and answers without knowing which price we expect. The watcher signs only if that price stands on a page the agent opened, and equals the price endpoint. So a wrong or tricked answer can hold a signature back, but not make a false one. Contracts and keys are unchanged.
- `/listings/<listing_id>` is a new public page, because every visitor has their own prices and the product pages depend on a cookie. It shows the catalogue's name, not a name that a visitor typed, so nobody can write to the agent through it.
- The load is limited: the wait after a failed look doubles up to 15 minutes, and one watcher looks at most 200 times a day.
- A watcher whose agent fails does not count as answering, so `/status` and the monitor's messages report it.
- `pnpm demo` uses no agent, because the model is a large download. The README says so.

### Evidence

- 227 TypeScript tests pass, 10 of them new (one more needs a separate Postgres); lint, type check and build pass. The new tests replace only the AI model, with a local server.
- `pnpm demo`, without an AI key: passed in 185 seconds. Payout of 25 tUSDC `467104bf525a368dd67a00f1dfe528e515b10d7383910fa53383dccaffbd6fea`; forged reading failed `1d6cb85c23efb28c3fb398323f8aaefce925a8216feaf547ba3935522deb1a5d`; second claim failed `b773d96ffdbd3800ad4d58c42484196363d8929be1e1cc62401ab4b81ed0b57d`.

### Live, with a real model

- Ollama 0.40.25 and Qwen3.5 4B run on the server since 20 December 2026, 13:32 UTC. Its first try missed every deadline: six threads on three processors gave 0.4 words a second. With three threads it is 15 times faster.
- Accuracy: the shop's real page with ten other names and prices, from $0.01 to $1,000.00, with and without a crossed-out price. 10 of 10 right, 52 to 73 seconds each.
- The first live test, two items at once on both sites, failed: all four looks timed out, because the items pushed each other out of the model's memory. With two memories: 4 of 4 right, 153 seconds from cold, 55 when loaded. One of them was the item of Monday's 24-hour payout.
- Both sites run commit `147ddd8`. Both databases were backed up first (`20261220T132710Z-*.sql.gz`).
- One recorded journey on `https://drop-back.app`, order `74f972a7`, policy 140, all five transactions checked on the network: payment `81741be9d8d905f1df7fd08d738c906789389f719c57b2d05b5cbe67a9bc334c`, protection `59f11499cf972484096d030950ae8b2d15f6a233f117a84653abb7f12833f4b8`, first reading `0a6dfe0fbfba6b231d060b288988f7bbe858abc4d18c040e87009e6f03ed3b76`, second reading `67aa29434db6b16f506f58b8ec8961cf262d93091c28d9bde98ddfd611cad946`, payout of 1.60 tUSDC `557d6ca9b0b5482f13c4114f0c8a3fc455b2c71afc32465bee063288da383c7c`. From the lower price to the money: 2 minutes 49 seconds.

### The film, second version

- 2:40, from the owner's new script, with this recording and the agents' real log lines. Claims and proofs: `docs/video-script.md`.

### Known limits

- The keeper looks at one item at a time, and a check takes about a minute when the model is loaded. Many visitors at once would wait for each other.
- All watchers use one model on one server.

### Next

- The owner watches the film, uploads it and sends the link for the README.
- Monday, after 09:30 UTC: the first 24-hour payout.

## `pnpm zktls:e2e`, run again, Sunday 20 December 2026: FAILED before any proof

- Run once, 16:59:32 to 17:09:16 UTC, on commit `9cf2091`; not repeated. The live site answers 400 to an empty `POST /api/checkout`, so it has the new checkout and the current script was the right one.
- Result: exit code 1, `fetch failed`, while the script was still setting up its temporary test token. It waited for a transaction, and the connection to the testnet RPC broke. No contract was deployed, no product was opened in the live store, and no proof was requested: `.proof-usage.json` did not change.
- Two setup transactions, both successful on the network: `87d361eb54c4f06434dce4aa70683bde0b9e5f5bb2af87df3acbd03ac82f1b37` (test tokens issued, 16:59:46 UTC) and `2a36b55ae5809ada626e38fc0068a1dc6d866bd07f222c3855b8ad8551587c45` (16:59:51 UTC, the one it was waiting for). So the network did its part.
- Most likely cause: the Mac, on battery, went to sleep in the middle of the run. Its power log shows only a short wake-up from sleep at 16:59:26 UTC, seconds before the start, and it was going in and out of sleep again at the end. The script stood still for more than nine minutes. The RPC was healthy afterwards. This says nothing about zkTLS itself.
- **Still not shown:** a full zkTLS payout. Shown until now: a real proof accepted by the contract on testnet. Both live sites use watchers and are not affected; both answered "ok" afterwards.
- Next, only if the owner wants it: one more run with the Mac on power and kept awake (`caffeinate -i pnpm zktls:e2e`). It needs two proofs.

## The repository against the hackathon's requirements, Sunday 20 December 2026

- Read the official rules on DoraHacks. Submissions opened on 14 December; our first commit is of 19 December.
- A fresh clone of the public repository (`147ddd8`): `pnpm install && pnpm demo` passed, 165 seconds, all in all under 4 minutes. Payout `763b47b9dc00d01d6a6b5b61a774acb6f14e08570c3ff1d16fd8cee96eccfde3`.
- Checked by program: all 15 transaction links of the README as it was, with the outcome that it claims; all 9 contracts exist with the code in `deploy/`; no broken link; no Stellar key, API key, bot token or private key in the whole history.
- **Found and fixed:** the README's steps to run the shop locally could not work for anybody else. They used our contracts with the reader's new keys, and nothing funded the account that pays network fees. Now `pnpm deploy:testnet` comes first, and `pnpm till:testnet` also funds that account.
- The new steps, tried in a fresh clone with new keys: `pnpm wallet:testnet` bought, protected and was paid, with a simulated passkey. Claims `84dbc325662cb237e480d68daebf19bee5c9413a712973ae6be711a05fbcb7b9` and `7d960d0b62a54af70bf9b86d1981d7df830842e6841f35aa7244a50c9c4ff025`, checked on the network.
- README: sections "Who it is for" and "How to run", the purchase with AI agents, that no whole zkTLS payout was shown yet, and the limit of one check at a time. `.env.example` no longer says that three people hold the live watcher keys.
- Lint, types, 227 TypeScript tests and 84 contract tests pass.

### Live, Sunday 20 December 2026, 18:50 UTC

- Pushed up to `ee25582`; CI passed. The GitHub page now has a description and the website.
- Both sites run that commit. Both databases were backed up first (`20261220T184951Z-*.sql.gz`). Both status pages: all "ok".
- **Mistake, corrected within minutes:** the new folder came without `deploy/live/.env`, so the monitor watched only one site and the demo site had no link to the 24-hour version. The first start also left the 24-hour programs on the old code. The update steps in `deploy/live/README.md` now cover both.

## New repository and README, Sunday 20 December 2026

- The owner renamed the repository to `github.com/emejulucodes/drop-back`. The old address no longer works.
- At the owner's request, the line "Co-Authored-By: Claude" was removed from all 80 commit messages. Files, authors, dates and titles of every commit are unchanged, compared by program. All commit numbers changed, so the numbers in this log and in `deploy/README.md` were replaced by the new ones.
- README rewritten twice: first in plain words, with a picture of a real payout, then shorter, as an ordinary project page.
- The owner then deleted the repository and asked for it to be set up again. The new one has the same commits with their real dates. The earlier CI runs are gone with the old one.

## Code cleanup, Sunday 20 December 2026

- `apps/web/lib` had 41 files in one folder. 35 of them now sit in `shop`, `payments`, `wallet`, `network` and `data`. A script rewrote the imports.
- Removed: 78 comments that only repeated the name next to them, one unused function, and 24 exports that nothing else used.
- Two script comments said that the live watchers run on separate hosts. They do not; corrected.
- The website's README has working steps for a local shop, and a table of the folders.
- The contracts were not touched, so they still match the code on the network.
- 227 TypeScript tests, lint, types and the production build pass. `pnpm demo` passed in 162 seconds, payout `17bdc5e776a441c61399f9c4aee1ce7add2826745a1b40c700074c4c6060c9d4`. In a separate copy with its own contracts, `pnpm wallet:testnet` bought, protected and was paid in Chrome, first claim `5bcf0070ab05e7d731105d4e02645b11d79feb8a0437731c5c2d31490647b9bb`.

## Every product protected on the 60-second demo, Sunday 20 December 2026

- Only 5 of 15 products could be protected on drop-back.app, so the $120.00 keyboard of the README said "Too expensive". The owner decided to raise the limits there. The 24-hour version keeps $10.00, because its pool is Circle's USDC.
- `pnpm fund:testnet` issues tUSDC and puts it into the pool and the shop's account. 50,000 tUSDC to the pool (`a9cd9bfda69cd33c636c129e981b9d6351c2825690b49ed426d1687322e36a14`) and 100,000 to the shop (`2b769dceda5534a6437311b6aec72cdc1fabfd972095ded36b2ed9f96d9f324c`). The pool then had room for 40,205 tUSDC.
- Live `store.env`: `COVER_UP_TO_CENTS=20000`, `STARTER_CENTS=20000`, `DAILY_LIMIT_CENTS=200000`, `LOW_POOL_CENTS=400000`. Only the demo's shop was restarted, so that the 24-hour payout due on 21 December is not disturbed; the other programs still run the image from before (`dropback:before`).
- A purchase that is not covered now says up to which price this version protects and, on the 24-hour version, links to the demo.
- `PRODUCT=keyboard pnpm wallet:testnet <site>` buys the keyboard.
- Live, in Chrome with a simulated passkey: the keyboard bought for $120.00 (`94754cd28a4d73d33f86cda98157eba8b7c4ac53e274792926f8064b8e6b8e7a`), protected (`f32329e6136e4a3bd9fbca64137fda421eb6da14025e78639d0c1b56155d22fc`), lowered to $95.00, and paid exactly 25.00 tUSDC after 123 seconds (`7eaa21d51a254b3fccd5b0f57aa1a51232a97a23d42e139d09107f5dba3c4a05`). An earlier run had also been paid 25.00 tUSDC (`1b7b49dbe5708c3458d44a43688cdd290274ea75e47b9cff4a6410138715ceb5`), but the test stopped because the first AI reading came after the 60-second gap, so the page said "any moment now" instead of a countdown. The test now accepts that. One run in between stopped when this computer could not reach Horizon; its $120.00 payment (`3bd22c7bc4b91ad8856df745f996182130b3384d55f0a89a57ac915e3555a859`) was never protected.
- Lint, types, 227 tests and the production build pass.

## A whole purchase paid through zkTLS, Sunday 20 December 2026

- `pnpm zktls:e2e`, run once, on battery with the Mac kept awake. Temporary contracts whose `attest` accepts only zkTLS readings; the price came from the live store. 2 Reclaim proofs used (22.6 and 24.5 seconds; Reclaim's clock was 117 to 118 seconds behind ours), 92 of 100 left until 19 January 2027.
- Protected `2e9d91be90581682cc621c39fceb35a1bf93bba8262fdf5a7dc3d7b5f2d5be32`, first proof `8636632ab62658e437994192226ae82115936901db37c36fd6f107952b325f79`, second proof `d8e803c4b1b20c3294fad40d082353a87ec752369a80cc121ef2218970dc24a0`, payout `c109f44dfc82f5c46ecf64e6ab8e8df99320ca6d3da120baa69af2aaa3442a0a`: 1.20 tUSDC, 253 seconds after the price drop. All four checked on Horizon.
- Two keepers ran at once. Keeper A's copies of both readings and of the claim were refused, because keeper B had sent them first: a proof counts once and a policy pays once.

## Mentions of another product removed, Sunday 20 December 2026

- At the owner's request, three sentences naming another product were removed from `README.md` and `BUILD_PLAN_AND_PROMPTS.md`, in every commit. All 85 commits keep their dates, authors and messages; their hashes changed, so hashes of commits quoted earlier in this log no longer exist. The rewrite was pushed with `--force-with-lease`.
- The same sentences were removed from the code folders on the server. The older Docker images there still hold a copy inside; visitors cannot reach it.

## More Circle USDC for the 24-hour version, Sunday 20 December 2026

- The owner claimed 60 USDC from Circle's faucet for the admin account. `pnpm fund:24h` put 30 into the pool (`ebf5d7fe30cece8721ae1a89440468252d112aaf60bd1d146404dbc41f05330c`) and 30 into the shop's account (`ccaa501d7a86cc6dd0ee39003846245c857a89e875a8e099de0150162a5589c1`). The pool now holds 40.20 USDC with room for 31.16 more; the shop holds 39.80 for new visitors.

## A fuller shop, Sunday 20 December 2026

- Home page: a row of what the shop promises; departments with a photo, how many products and the lowest price; "Most bought this week", counted from every visitor's real orders in the last 7 days and shown only when 4 products qualify; "Price drops" from the visitor's own copy of the shop; "Recently paid back" from real payouts on the network, left out when the network cannot be read; "You looked at these", kept in the visitor's own browser only; and short answers to common questions.
- Shop page: search over name, brand, words and department; price ranges; "In stock"; four orders; a count of results and a page for no results. Every choice lives in the address, so it works without scripts and can be shared. A search field opens under the header on every page.
- Product page: a path back to its department; cards say "Only N left" from 5 down.
- Evidence: lint clean, types clean, all tests pass (141 on the website, one skipped as before because it needs a database server; 6 new: `browse.test.ts` and the most-bought count in `store.test.ts`), the build passes. Checked in the browser at 1440 and 390 pixels wide: search from the header, price range with sort, no results, a department, breadcrumbs and the recently viewed row.
- Not seen in the browser: "Most bought" and "Price drops", because the local shop had too few orders and no lowered price. The first is covered by a test.
- The home page opens with three slides instead of one: the lamp scene (with its "Dim the room" switch), a whole desk, and price protection. They can be swiped or chosen from labelled tabs whose line shows the time left; they move on every 7 seconds, stop while pointed at or focused, never move for visitors who prefer less motion, and have a pause button. Checked at 1440 and 390 pixels wide.
- `deploy/zktls-e2e.json` was committed without the formatter's layout, so the lint check failed on GitHub for the last two pushes. Formatted; its content is unchanged.
- Product pages: the photos sit in a rounded frame with a counter and, on a computer, thumbnails; the price stands beside a stock line (in stock, only N left, sold out); four plain rows say how paying, protection, the public record and the simulated delivery work; a bar with the name, price and "Buy now" stays at the bottom once the page's own button has scrolled away. The public listing page that the watchers read keeps its dots and its words. Checked at 1440 and 390 pixels wide; lint, types, tests and build pass.
- Checkout: a progress line (bag, pay, protect); three numbered, framed sections for how you pay (with the wallet's balance when there is one), delivery and what follows; and an order card with each item's photo and brand, subtotal, delivery, total, how much protection could pay back, the pay buttons and one line of fine print. The card stays in view on a computer and comes first on a phone. The pay buttons and their `data-pay` / `data-too-dear` hooks are unchanged. Checked at 1440 and 390 pixels wide, with a price the starter money covers and one it does not; lint, types, tests and build pass.
- Bag: the same progress line as the checkout (now one shared piece); each item in its own frame with a larger photo, brand, stock line, how much protection could pay back, its price and a Remove button; the same summary card as the checkout, with "Keep shopping"; on a phone the items come first. An empty bag says how long it keeps things and offers two ways back to the shop. Checked at 1440 and 390 pixels wide, including removing an item without scripts' help (a plain form); lint, types, tests and build pass.
- Order page: the progress line with Bag and Pay done and Protect current; a green paid mark with the order number and time; the item in a frame with what was paid and today's price, and a yellow note when the price has fallen; "What happens next" in three steps (paid, protected, money back) whose state comes from the order, its protection and any payout; "On the record" with the payment and the 5% commission on the network; the protect panel kept on the right and sticky on wide screens, and right after the item on phones. The large photo at the bottom is gone. Checked at 1440 and 390 pixels wide with a real local order (4 tUSDC paid from a fresh testnet account, a throwaway script, not committed); lint, types, tests (141 web, 1 skipped as before) and build pass.
- Orders list: a summary row (orders, spent, protected now, and how much came back, from the payouts on the network); each order is one framed card that opens the order, with its number and date and a chip for its state: protect it (yellow), protected until (outlined), money came back (green), cover ended, or not covered in this version. When the network cannot be read, no chip is guessed. Checked at 1440 and 390 pixels wide; lint, types, tests and build pass.
- My protections: a line on what the page does; three figure cards (sent to you, being watched, and how much could still come back, the sum of the open caps); protections split into "Being watched" and "Finished"; each card shows what was paid, the most it can pay back, and a bar with the days left (or how it ended) beside its state. The old list styles are removed. Checked at 1440 and 390 pixels wide with two real local protections on the 60-second demo contracts: a $4 pencil (create_policy 1306a6c2…, ledger 6357223) and an $8 mug (5f6e2b19…, ledger 6357225), both confirmed successful on Horizon; the mug's price was lowered in that visitor's own local shop to show "Checking". A throwaway script did this and was deleted. Together they reserve $3.00 of tUSDC in the demo pool until they expire. Lint, types, tests and build pass.
- The pool: below the unchanged live figures, "How the money moves" in four numbered cards (you pay the shop, the commission comes here, a payout is set aside, paid if the price falls); the proof, the money's source and what is simulated as cards, with the gap rule in its own line and a "Test network" tag; the four contracts as cards with an icon, their job, a shortened address (the full one in its title and link) and a link to Stellar Expert. The proof wording is unchanged. The old contract-list styles are removed. Checked at 1440 and 390 pixels wide; lint, types, tests and build pass.
- The pool, more from the contracts: a yellow "Room for new protections" figure (what the pool can still promise before its exposure limit, and about how many more of the dearest protected purchases fit), with the time it was read; "By the numbers" from every PolicyCreated, ClaimPaid and PolicyExpired event (protections so far, being watched, paid out, ended without a drop, paid in total); "The latest protections", eight rows with no owner and a link to each transaction; and "The rules, as the contracts hold them", read from the policy, claim, attest and pool configs at each visit (cap, window, gap with the demo/product wording, claim grace, reading age, pool limit). New: EventIndex.all(), Chain.rules, Store.coverUpToCents, and lib/pool-numbers.ts with tests (test/pool-numbers.test.ts; dashboard test covers all()). Checked at 1440 and 390 pixels wide on a fresh production build (port 3210, in-memory store, since the dev server keeps its chain reader across reloads): 145 protections, 113 paid, 733.00 tUSDC paid in total at the time. Lint, types, tests (143 web, 1 skipped as before) and build pass.
- The DropBack page, for someone who arrives cold: under the buttons, what has really been paid back on testnet (count and total, from the claim events, with a link to the pool; hidden when there is nothing yet or the network cannot be read); "Try it in three minutes", four numbered cards (buy something small, protect it, lower the price in Shop owner, watch it arrive) each linking to its page, with the wording taken from the deployment's gap so the 24-hour site says "a day"; and "Why a shop would add it", three cards (the 5% share pays for it, people buy now, little to connect) with a line that no shop has joined and the share is our assumption. Checked at 1440 and 390 pixels wide on a fresh production build; every new link answers 200 and "Small things" opens the five items under $10. Lint, types, tests (143 web, 1 skipped as before) and build pass.
- README: the film is linked at the top (Google Drive, 2 min 40 s, opens without signing in), and the "Try it" link goes to the DropBack page rather than the shop.

## Monday 21 December 2026: the first real 24-hour payout, and both sites updated

- **First 24-hour payout, paid.** Order 8de511f5… on 24h.drop-back.app, item pencil-d899814ed5d503bb, bought for $4.00. keeper24 took the second reading at 320 cents at 09:32:29 UTC (reading tx ac93c3a90c09af589b3db16740ac1ca7ed4315293cc38c6b5cddfdbb4dd42bce; one earlier attempt at 09:09:46 failed and was retried, before the 24-hour gap had passed) and claimed policy 1 at 09:32:32: tx 9d2ebdc3a1c57b2ef704ec24a2be5264a0fb6c19a727ae43065cfcb27876ecac, ledger 6364379, successful on Horizon. Effects: 0.8000000 USDC (Circle testnet issuer GBBD47…) out of the 24-hour pool CA5XLV…FB75 and into GAQSKX…2BXA, the same address that paid 4.0000000 USDC for the order (payment tx 9c068e47f43d2838fef3bcd3f5dace62f3f85021cc41a22fa61b5d719b09425a). $4.00 minus $3.20 is $0.80, under the $1.00 cap.
- **Both sites updated to origin/main (bd82f54)** after the payout, as approved on 20 December. Database backup 20261221T102829Z.sql.gz (22 tables), previous build kept as dropback:before, no secrets file changed. All ten DropBack services run image f9156aaece41; /api/health is ok on both hosts with no failing checks; 24h.drop-back.app/products/keyboard says "Not covered in this version" and points to the 60-second demo, and drop-back.app/products/keyboard says "Cheaper later".

## Tuesday 22 December 2026: three watchers on three servers, and new contracts for both sites

- **Watchers.** Mike runs one on Oracle Cloud (Amsterdam, 1 GB), Abby one on Microsoft Azure (Denmark East, 1 GB), each set up as `docs/watcher-guide.md` says, at `watcher-mike…` and `watcher-abby….drop-back.app` and their `-24h` names. Their secret keys never left their servers. A third key was made on our server, in a new file `secrets/watcher-own.env`; the three keys made by one developer are no longer used by the live sites. Public keys: ours `GAEQ73HH…AZ4O`, Mike's `GDLWYWVX…2R3D`, Abby's `GBYF4RRH…P3OQ`.
- **Scripts.** `scripts/lib/deploy.ts` takes the watchers' public keys, from `WATCHER_PUBLIC_KEYS`, and never their secrets. The old 60-second contracts are kept as `deploy/dev.json`, which `pnpm e2e:testnet`, `pnpm reading:testnet` and the wallet scripts use with the three development keys in `.env`; the old 24-hour file is in `deploy/previous/`. `pnpm wallet:testnet https://24h.drop-back.app` now uses the 24-hour contracts, and stops at the first reading; `PRODUCT=pencil` fits the $4.00 that the 24-hour shop gives.
- **New contracts, both sites.** 60 seconds: attest `CBNN5TGE…53Q7`, claim `CDZKTVDK…6YR5`. 24 hours: attest `CBDP33RI…IDCV`, claim `CB26IYIS…PPZGR`. All in `deploy/testnet*.json` with their transactions. On the network: all eight fingerprints equal `wasm_hash`, each `attest` lists exactly the three keys, `claim` points at its own `attest`, the gaps are 60 and 86,400 seconds.
- **Money.** The 60-second pool got 1,000 tUSDC from the deploy and 20,000 more (`968426438755d77f77a675d5f9ab501c3e091033a78324d00e07611813d9545f`). The old 24-hour pool had 39.40 USDC free and nothing reserved; all of it moved to the new pool (`332167d4b7e0209b5bbec9f9d90bc9e19a86e22aaa6e8f85267f4140086f152f`, `be4e4311002eba365d746e53aedadda775eeb05b966b3eed3a71644646b922fe`). The old 60-second pool keeps its tUSDC.
- **Live update.** Database backup first (22 tables). `watcher2` and `watcher24b` removed; the keepers ask our watcher and Mike's and Abby's over https. Both `/api/health` say ok; both keepers report 3 watchers answering, 2 needed. No existing secrets file changed; `watcher.env` and `watcher2.env` stay on the server, unused.
- **Evidence, 60 seconds:** `pnpm wallet:testnet https://drop-back.app` paid, protected (`22763dde4ace3160059bdadccf0639371f35b1f14127fbaf07df4a988b451c3b`), lowered the price, and 1.20 tUSDC arrived after 112 s: readings `af206859a6b82f268f8880a97fcce66fa6114af159fa569c9ca6e7465c715e7f` and `eacf0efb8dd2836feeb3f203c8fbaa20024e35f514789217dd0a19e91c5c11a5`, claim `0de8e1f189b9c6562de78c19779756fcc650b583fb90a042f665abcd1d307016`. Both readings were signed by our key and Mike's.
- **Evidence, no key of ours:** a reading of `kb-7f3a` signed by Mike's and Abby's watchers only was accepted, `b3a1a662b7181c55746c2770801b4585e30091466504879e1046428ea18ed1da`.
- **Evidence, 24 hours:** a $4.00 pencil paid (`0e86847c3228810d6ac0c7812f8de142d506a259130537c11901461f4d12f59d`) and protected (`0b6b1890c3b12b9a04b32b409234118f73dbaf380293e761a407a17d9b7eb7de`); first reading at 320 cents, `b04d661f4f605d7a8140f95e5eb18e3e0b0f6b1b93312f8a403324ffa3aa5da1`, at 00:17 UTC. The second is due 24 hours later, then the claim.
- **Wording.** The site, the README, the security review (R1 done, R6 changed) and the watcher guide now say that three team members hold the three keys on three servers, that only our watcher uses the AI agent, and that a real launch needs operators outside the team.
- **Problems.** Purchases protected in the old contracts show as not protected and will not be paid: 32 were still watched on the 60-second site. Mike's and Abby's servers have no AI agent. Oracle's ARM machine was refused for lack of capacity; Mike has a 1 GB machine.
- **Next.** See the 24-hour claim through; hand both cloud accounts to Mike and Abby, who should replace the SSH keys we used.

## Tuesday 22 December 2026, later: README, local commands and deployment notes

- **README rewritten** as a project description: the problem, who it is for, how it works, how the price is proven, the business model, why Stellar, how to run, the current contract addresses with a payout on them, and what is still simulated ("Scope of this version"). Checked against the hackathon's requirements: a section named "How to run", the one command, contract IDs and transactions, and every unfinished or simulated part named.
- **The local shop works again.** After the redeploy, `pnpm deploy:testnet` needs the three live watcher keys, and it would have replaced the live addresses. `pnpm deploy:dev` now deploys development contracts with the three watcher keys in `.env` and writes `deploy/dev.json`; `pnpm dev` uses those contracts unless `POLICY_CONTRACT_ID` is set. Not yet run on testnet, because it would replace the contracts in `deploy/dev.json`.
- **`deploy/README.md`** named the old `claim` contract and two commits that no longer exist since the history was rewritten. It now has the new address, the four fingerprints, and the commits that added the built files (`c9f7ca8`, `bea258c`). All eight live contracts were fetched from the network today: each matches `wasm_hash` and its file in `deploy/wasm/`. Not rebuilt from source here, because this Mac has no Rust.
- **Evidence:** `pnpm install --frozen-lockfile && pnpm demo` from a copy of the repository without `.env`: passed in 157 seconds; the 25 tUSDC payout `1c73138321bd1d88e3e77b46eb8eb521bf5669f98a2bce996a99244a05045bc9` succeeded on the network, and the forged reading `9b50ea66a2aab8bda9cf02d0a4b8e0d71b1f8dc7041dc196d426e443f64aaae5` failed, as it must. Lint, types and all tests pass; CI passed on `b7265d7`.
- **Next:** the second reading and the claim of the 24-hour pencil, due from 00:17 UTC on 23 December; the cloud accounts go to Mike and Abby; the submission on DoraHacks.
- **Film on YouTube.** The README now links the film at https://youtu.be/77EOewYPlv4 instead of Google Drive.
- **Who holds the watcher keys.** Corrected: Mike runs a watcher but is not on the team, so the site, the README, the security review, the specification and the submission text now say "three different people, chosen by us" instead of "three team members". The film still says "three of us run the watchers".
