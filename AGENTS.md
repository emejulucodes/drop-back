# DropBack: specification and rules for coding agents

Read this whole file before you write any code. It is the source of truth. If a prompt conflicts with it, stop and ask.

## 1. What we are building

DropBack pays shoppers the difference in USDC when a price falls after they buy. The price drop must be proven to a smart contract on Stellar; no single person or server can simply report it.

- **Event:** Stellar Hacks: Full Orbit. Deadline: Tuesday 29 December 2026, 9:00 PM Lagos (20:00 UTC). We submit on Monday 28 December.
- **Scoring:** working product 30, innovation 25, market fit 25, code quality 20. Anything a judge cannot confirm counts as not done.
- **Network:** Stellar testnet only.

### The one flow that must work

1. A shopper buys an item in our demo store and pays with test money on Stellar testnet (section 7, "Payment"). A passkey wallet (a wallet unlocked by fingerprint or face, with no seed phrase) is created if they have none. Delivery is simulated.
2. They tap "Protect this purchase".
3. The store signs a receipt. The `policy` contract checks it, records the purchase and reserves the maximum payout from the pool.
4. The shopper, acting as store admin in the demo, lowers the price.
5. Two separate proven readings of the lower price reach the `attest` contract, at least the minimum gap apart.
6. Anyone may call `claim`; our keeper (a small always-on script) does it automatically. USDC goes straight to the shopper.

### Out of scope

Real stores, payments or commissions in real money, delivery, mainnet, browser extension, exchange rates, a token, and accounts with passwords. Do not add any of these.

## 2. Glossary

| Term | Meaning |
|---|---|
| Soroban | Stellar's smart contract system; contracts are written in Rust |
| SAC | Stellar Asset Contract; lets contracts move a normal Stellar asset such as USDC |
| Stroop | Smallest unit of a Stellar asset; 1 USDC = 10,000,000 stroops, so 1 cent = 100,000 stroops |
| zkTLS | A way to prove what an HTTPS website returned |
| Attestor | Reclaim's server, which signs a statement about what the website returned |
| Watcher | Our own bot that reads the price and signs what it saw. On the live sites, an AI agent that reads the shop's page |
| C-address / G-address | Contract wallet address / ordinary account address |
| Trustline | Permission an ordinary G-address must set before it can receive USDC; C-addresses do not need one |
| TTL | How long contract data stays active on Stellar before it must be extended |

## 3. Pinned versions and addresses

Versions were the latest on 19 December 2026; testnet reported protocol 30. Commit lockfiles.

| Item | Value |
|---|---|
| Rust `soroban-sdk`, Stellar CLI | 30.1.0 |
| `@stellar/stellar-sdk` | 17.5.0 |
| `smart-account-kit` | 0.11.1 |
| `@reclaimprotocol/zk-fetch` | 2.2.0 |
| `@stellar/varial-sdk` (fallback wallet; Varial is the new name of Freighter) | 7.0.0 |
| `next` | 16.5.3 |
| Node.js | 22.19 or later |
| RPC | `https://soroban-testnet.stellar.org` |
| Network passphrase | `Test SDF Network ; September 2015` |
| Circle testnet USDC issuer | `GBBD47IF6LWK7P7MDEVSCWR7DPUWV3NY3DTQEVFL4NAT4AQH3ZLLFLA5` |
| Circle testnet USDC contract (SAC) | `CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA` |
| Reclaim verifier on testnet | `CA3EMXR6JOOTNP44T3OAJFMMMGKRRETDJKBLZP2RU3SIY4SDFAH54DU5` |

Do not use `passkey-kit` tutorials that mention Launchtube; that service has been retired. Do not use Reclaim "application ID and secret" examples; they are deprecated in favour of a Reclaim Builder organisation token.

## 4. Repository layout

```
contracts/{pool,policy,attest,claim}/   Rust contracts, each with its own tests
contracts/shared/                       Shared types, errors and contract interfaces
apps/web/                               Next.js: store, order page, dashboard, APIs
services/watcher/                       One watcher; run three copies with three keys
services/keeper/                        Collects readings, submits them, calls claim
services/monitor/                       Writes to the owner when a part of the live site stops
services/prover/                        zkFetch wrapper (only if Gate 1 passes)
packages/shared/                        TypeScript message encoding, money helpers, config
packages/bindings/                      Generated contract clients; never edit by hand
scripts/                                deploy, seed, demo
deploy/testnet.json                     Contract IDs, WASM hashes, config, sample transactions
deploy/testnet-24h.json                 The same for the second deployment, with the real 24-hour gap
deploy/wasm/                            Built contracts, so judges do not need Rust
README.md  AGENTS.md  BUILD_LOG.md  .env.example
```

Use pnpm workspaces and one Cargo workspace.

## 5. Contracts

### 5.1 Shared rules

- Money is an integer. Prices are `u64` US cents; token amounts are `i128` stroops. Never use floating point. Convert only through one tested helper: `stroops = cents * 100_000`.
- Use checked arithmetic, typed `#[contracterror]` errors and an event for every state change.
- Update state before calling another contract or moving tokens.
- Constructors set the configuration. Because the contracts need one another's addresses, `pool` and `policy` each have `wire(...)`, which the admin may call exactly once.
- Store policies, readings, used orders and used proofs in persistent storage. Extend their TTL to at least 45 days when written.
- Listing IDs match `[a-z0-9-]{1,40}`. Reject anything else, because the ID goes into a URL.

### 5.2 Configuration

| Setting | Product rule | Demo deployment |
|---|---|---|
| `window_secs` | 2,592,000 (30 days) | 2,592,000 |
| `min_gap_secs` | 86,400 (24 hours) | 60 |
| `max_reading_age_secs` | 900 | 900 |
| `max_future_skew_secs` | 60 | 60 |
| `claim_grace_secs` | 86,400 | 120 |
| `cap_bps` | 2,500 (25% of price paid) | 2,500 |
| `max_exposure_bps` | 8,000 (80% of pool balance) | 8,000 |

Every contract that holds settings exposes a read-only `config()`. The dashboard must show "demo gap: 60 seconds; product rule: 24 hours". A second deployment uses the product-rule column and Circle's testnet USDC; every page says which of the two it belongs to.

### 5.3 `pool`

| Function | Who may call | Behaviour |
|---|---|---|
| `contribute(from, amount)` | `from` | Moves USDC in |
| `reserve(policy_id, amount)` | `policy` contract | Fails with `PoolFull` if reserved funds would exceed the exposure limit |
| `release(policy_id)` | `policy` contract | Frees the reservation |
| `settle(policy_id, to, amount)` | `claim` contract | Pays `amount` up to the reservation, then frees the rest |
| `withdraw_free(to, amount)` | admin | Unreserved funds only; keeps the exposure limit intact |
| `exposure()` | anyone | Balance, reserved, free, percentage used |

Invariant: `reserved <= balance`, always.

### 5.4 `policy`

```rust
pub struct Receipt {
    pub order_id: BytesN<32>,
    pub owner: Address,
    pub listing_id: String,
    pub price_paid_cents: u64,
    pub issued_at: u64,
    pub expires_at: u64,      // 10 minutes after issue
}
```

- `create_policy(receipt, store_signature) -> u64`: requires the owner's authorisation; verifies the store's ed25519 signature; rejects an expired receipt or a reused `order_id`; calculates the cap; calls `pool.reserve`.
- `get_policy(id)`: owner, listing, price paid, cap, created time, expiry, status (`Active`, `Paid`, `Expired`).
- `mark_paid(id)`: `claim` contract only.
- `expire(id)`: anyone, but only after `expires_at + claim_grace_secs`; releases the reservation.

**Why the receipt exists:** without it, a shopper could claim to have paid $1,000 for a $95 item. The contract must never accept a price paid that only the shopper supplied. The web API must also refuse to issue a receipt when the listing's current price is already below the price paid.

### 5.5 `attest`

```rust
pub struct Reading {
    pub id: u64,
    pub listing_id: String,
    pub price_cents: u64,
    pub observed_at: u64,
    pub method: Method,       // Watchers or ZkTls
}
```

- `submit_watcher_reading(listing_id, price_cents, observed_at, signatures)`: at least 2 valid signatures from different keys on the 3-key allowlist, all over the same message.
- `submit_zktls_reading(...)`: section 6. Build only if Gate 1 passes.
- `get_reading(id)` and `readings_for(listing_id)` (latest 20).
- Both submission functions are open to anyone; the proof is what matters. Reject readings that are too old, in the future, or already used.
- The constructor sets which methods are enabled. Each deployment states this publicly, because a deployment is only as strong as its weakest enabled method. The live deployment enables only one.

### 5.6 `claim`

`claim(policy_id, first_reading, second_reading) -> i128`, callable by anyone. All of these must hold:

1. The policy is `Active`.
2. Both readings are for the policy's listing.
3. Both were observed after the policy was created and no later than its expiry.
4. `second.observed_at - first.observed_at >= min_gap_secs`.
5. Both prices are below the price paid.

Payout: `min(price_paid - max(first_price, second_price), cap)`. Using the higher of the two readings is the cautious choice. Mark the policy paid, then settle. A policy pays once.

### 5.7 Signed messages

Receipts and watcher readings are signed over `sha256(XDR(domain_tag, network_id, contract_address, message))`. Domain tags are `DROPBACK_RECEIPT_V1` and `DROPBACK_READING_V1`. This stops a signature being reused on another contract, network or message type. Commit test vectors proving that Rust and TypeScript produce identical bytes.

## 6. zkTLS readings with Reclaim

### The trap

Reclaim's `verify_proof(message_digest, signature, recovery_id)` checks only that its attestor signed a digest. It does **not** check the website, the price, the time or reuse. A valid signature about any other website would pass. Therefore `attest` must rebuild the digest itself from values it controls.

### Digest format

```
identifier = keccak256("http" \n parameters \n context)
sign_data  = "0x" + hex(identifier) \n owner_lowercase \n timestamp_s \n epoch
digest     = keccak256("\x19Ethereum Signed Message:\n" + decimal_length(sign_data) + sign_data)
```

`\n` is one newline byte. `recovery_id` is the signature's last byte minus 27.

### Rules

- Rebuild `parameters` from text pinned in the constructor, inserting only the validated listing ID. The pinned text fixes the method, our exact HTTPS address, the response match and the redaction. Never accept a caller's `parameters` string.
- Rebuild `context` the same way, inserting the decimal price. Do not write a JSON parser in the contract.
- Use the signed `timestamp_s` as `observed_at`. Store the digest and reject reuse.
- Reject out-of-range signature values before calling Reclaim; the Stellar host aborts on "high-s" signatures.
- Save one real proof from our own address as a fixture **first**, then match its bytes exactly. Do not guess the JSON.

### Price endpoint

`GET https://<production-domain>/api/price/<listing_id>` returns exactly this compact JSON, in this order, with `Cache-Control: no-store`:

```json
{ "listing_id": "kb-7f3a", "currency": "USD", "price_cents": 9500 }
```

The domain is pinned in the contract, and passkeys are tied to it as well. Choose it on day 1 and do not change it.

### Prover

Server-side only, with `RECLAIM_ORG_TOKEN`. Every attempt uses quota; add no blind retries. Record proof time for every run.

### Honest wording

Say: "zkTLS proves what the store's server returned; we trust Reclaim's attestor signature for that." Do not say "trustless". Watcher mode: "two of three independent keys must agree."

## 7. Off-chain parts

**Watcher.** `POST /observe {listing_id, observed_at}`. Refuse if `observed_at` differs from its own clock by more than 5 seconds. Fetch the price itself, sign, and return price and signature. It must never sign a price supplied by someone else. With `AGENT_URL` it is also an AI agent: an open model (Qwen3.5 4B, Apache 2.0, run by Ollama on our own server, so free and without a key) opens the public page of the item, `/listings/<listing_id>`, and says what it costs, without being told what to expect. The watcher signs only if that equals the price endpoint, so the agent can hold a signature back but never set a price. The price it names must also stand on a page that it opened. A failed look is never replaced by the price endpoint alone; the waits between failures double, and a watcher makes at most 200 looks a day. The live sites use it. `pnpm demo` does not, because the model is a download of several gigabytes. (Decided by the owner on 20 December 2026.) Three keys, held by three different people on separate hosts for the live site.

**Keeper.** Every 15 seconds: find active policies; check their listings; if a price is below the price paid, obtain a proven reading; after the gap obtain a second; submit; call `claim`. It must be safe to restart and to run twice. It holds no special permission in any contract.

**Store.** Every visitor session gets its own copies of the products, with unique listing IDs. Otherwise one judge lowering a price would break the demo for another. Catalogue: 12 to 16 items, among them one of $120.00 that drops to $95.00 for the video and several under $10. So that public visitors cannot drain the pool, the live site protects only purchases up to $10.00 (`COVER_UP_TO_CENTS`). (Changed by the owner on 20 December 2026: the 60-second demo, whose tUSDC we can issue, protects purchases up to $200.00, so every product; the 24-hour version keeps $10.00.) Limit each session to 3 protections.

**Owner's area.** `/admin` manages the visitor's own copy of the shop: name, price, stock and whether a product is for sale, with its orders and commissions. The price set there is the one that `/api/price` returns, so the watchers read it. The main shop, which new visitors start with, opens only to a passkey whose public key is in `OWNER_PASSKEYS`, after it has signed a fresh challenge; a session cookie or a wallet address is never enough. An item leaves the stock in the same statement that keeps the payment's hash, so the last one cannot be sold twice.

**Payment.** A checkout fixes the prices for 15 minutes. The shopper's wallet signs one token transfer of exactly that amount to the store's account (the "till"), and the payment's number is part of the address they sign. The store sends it, keeps its hash before sending, and creates the orders only when the network has confirmed it. While that transaction may still succeed, no other is sent, so a double click, a crash or a lost answer can neither charge twice nor lose a payment. A new wallet gets $10.00 of test money (`STARTER_CENTS`), and the same again on another day if its owner asks. At most 50 wallets get it in one day (`STARTERS_PER_DAY`), and 3 for each network address. (On the 60-second demo, from 20 December 2026: $200.00, so that the $120.00 keyboard can be bought.) The till holds no role in any contract.

**Commission.** The store sends 5% of every payment (`COMMISSION_PERCENT`) from the till to the pool with `contribute`, whether or not the purchase is protected. It does this by itself in the background, also after a restart, and exactly once for each payment. The money is real testnet money; the 5% is our own assumption, not an agreement with a shop.

**Wallet.** `smart-account-kit` with a relayer that pays network fees. The shared demo relayer may refuse our domain, so deploy our own copy of its relayer proxy. Second choice, for shoppers who have their own Stellar wallet: Varial, with a clear "enable USDC" step that creates the trustline. Such an address signs the same payment and the same protection, and our server checks its signature before it opens any orders.

**Status.** `/status` and `/api/health` ask every part how it is: the database, the network, the pool's free room, the keeper's last round, the watchers, and the shop's accounts. What cannot be asked is "not known", never "works". The monitor reads the public address every minute and writes to the owner by Telegram when something is broken or low twice in a row. It holds no key of any account. A keeper that finishes no round for 10 minutes ends itself and is started afresh.

**Dashboard.** My protections with a status timeline (protected, first reading, waiting, second reading, paid); readings with method and explorer links; pool balance, reserved, free and exposure. Every transaction links to Stellar Expert testnet.

## 8. One-command demo for judges

`pnpm install && pnpm demo` must work from a fresh clone with only Node.js and pnpm. No Rust, keys, browser wallet or Reclaim token. It:

1. creates temporary testnet accounts and funds them from Friendbot;
2. issues a test token labelled `tUSDC`, because Circle's faucet cannot be automated;
3. deploys the prebuilt contracts with watcher readings enabled;
4. starts a local store and three watchers;
5. buys, protects, drops the price, takes two readings and claims;
6. tries a forged reading and a double claim, and shows both rejected;
7. prints each transaction link and a pass or fail summary.

Target: under 4 minutes. Exit with an error code on failure.

## 9. Required tests

| # | Test | Expected |
|---|---|---|
| 1 | Full flow, $120 to $95 | Pays exactly 25 USDC |
| 2 | Drop larger than the cap | Pays the cap |
| 3 | Two readings at different low prices | Uses the higher price |
| 4 | Receipt with changed price, owner or order | Rejected |
| 5 | Reused order or expired receipt | Rejected |
| 6 | One watcher signature; same key twice; unknown key | Rejected |
| 7 | Signature made for another contract or network | Rejected |
| 8 | Stale, future or reused reading | Rejected |
| 9 | Readings 59 seconds apart / exactly 60 | Rejected / accepted |
| 10 | Reading before the policy or after expiry | Rejected |
| 11 | Reading for a different listing | Rejected |
| 12 | Price unchanged or higher | No payout |
| 13 | Claim twice | Second rejected |
| 14 | Expire early; claim after expiry is processed | Rejected |
| 15 | Pool at its exposure limit | New policy rejected; existing ones still pay |
| 16 | Wrong caller on `reserve`, `release`, `settle`, `mark_paid`; second `wire` | Rejected |
| 17 | zkTLS: real fixture | Accepted |
| 18 | zkTLS: changed price, listing or time; valid proof from another website | Rejected |
| 19 | Cents and stroops conversion, including very large values | Exact or a typed error |
| 20 | Random sequence of actions | `reserved <= balance` always |

Tests 17 and 18 apply only if Gate 1 passes.

## 10. Working rules

1. Work in small steps. Run the tests before saying something works, and show the output.
2. Never claim a testnet action succeeded without a transaction hash that you checked.
3. Never replace a failing check with a mock, skip a test or hide an error. Report the blocker.
4. If a library behaves differently from this file, read its installed source and documentation. Do not invent functions.
5. Label every simulated part in the code, the interface and the README.
6. Never commit secrets. Keep `.env.example` current. Keys used by the demo are testnet-only.
7. Write original code. Public projects may be studied, but not copied; `forepay` is AGPL-licensed and `cashtag-stellar` shows no licence.
8. Do not add dependencies or features without saying why.
9. Use clear commit messages. Never backdate commits.
10. End each session by updating `BUILD_LOG.md`: done, evidence (test output, hashes), problems, next step.
