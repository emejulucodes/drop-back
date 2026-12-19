# Contract interfaces

The team codes against this file. It matches `contracts/shared/src`; change both together. To be frozen on the night of day 2.

**Status:** all four contracts are implemented, tested and on testnet.

## Conventions

- Prices are `u64` US cents. Token amounts are `i128` stroops. The only conversion is `cents_to_stroops` (`cents * 100_000`), which is exact for every `u64`.
- Times are Unix seconds. The contracts' "now" is the ledger close time.
- Basis points: 10,000 = 100%.
- "Admin" and "owner" must authorise the call. "`claim` contract" means only that contract's address, as set by `wire`, may call.
- Stored data is extended to 60 days of ledgers on each write, so it stays active for the required 45 days even if ledgers become faster.
- Constructors emit no events; `config()` shows what they stored.

## Deployment order and the circular dependency

`pool` must know `policy` and `claim`, `policy` must know `pool` and `claim`, and `claim` must know all three others. No order lets every address be a constructor argument.

```
constructor arguments:  policy -> pool      claim -> policy, attest, pool
set later by wire():    pool -> policy, claim      policy -> claim
```

1. Deploy `attest` and `pool`; they need no other DropBack contract.
2. Deploy `policy(pool)`.
3. Deploy `claim(policy, attest, pool)`.
4. Call `pool.wire(policy, claim)` and `policy.wire(claim)`.

Only the admin can call `wire`, once per contract. Until then, functions that depend on it fail with `NotWired`. `attest` and `claim` have no admin and nothing to change after deployment.

## `pool`

Constructor: `(admin: Address, token: Address, max_exposure_bps: u32)`

| Function | Caller | Returns | Errors | Event |
|---|---|---|---|---|
| `wire(policy, claim)` | Admin, once | – | `AlreadyWired` | `PoolWired` |
| `contribute(from, amount)` | `from` | – | `InvalidAmount`, `Overflow` | `Contributed` |
| `reserve(policy_id, amount)` | `policy` contract | – | `NotWired`, `InvalidAmount`, `AlreadyReserved`, `PoolFull`, `Overflow` | `Reserved` |
| `release(policy_id)` | `policy` contract | – | `NotWired`, `ReservationNotFound` | `Released` |
| `settle(policy_id, to, amount)` | `claim` contract | – | `NotWired`, `InvalidAmount`, `ReservationNotFound`, `ExceedsReservation`, `Overflow` | `Settled` |
| `withdraw_free(to, amount)` | Admin | – | `InvalidAmount`, `ExposureLimit`, `Overflow` | `Withdrawn` |
| `exposure()` | Anyone | `Exposure` | `Overflow` | – |
| `config()` | Anyone | `PoolConfig` | – | – |

- `reserve` requires `(reserved + amount) * 10_000 <= balance * max_exposure_bps`. Multiplying instead of dividing avoids rounding.
- `withdraw_free` requires the same inequality to hold after the withdrawal.
- `Exposure.free` is `balance - reserved`. It is not the amount that can still be reserved, which the exposure limit makes smaller.
- `Exposure.used_bps` is rounded up, and is 0 for an empty pool.
- Invariant: `reserved <= balance`.

## `policy`

Constructor: `(admin: Address, pool: Address, store_key: BytesN<32>, window_secs: u64, claim_grace_secs: u64, cap_bps: u32)`

| Function | Caller | Returns | Errors | Event |
|---|---|---|---|---|
| `wire(claim)` | Admin, once | – | `AlreadyWired` | `PolicyWired` |
| `create_policy(receipt, store_signature)` | `receipt.owner` | `u64` policy ID | `InvalidListingId`, `InvalidPrice`, `ReceiptExpired`, `OrderAlreadyUsed`, `Overflow`; a bad signature aborts (see below); `pool.reserve` errors | `PolicyCreated` |
| `get_policy(id)` | Anyone | `Policy` | `PolicyNotFound` | – |
| `mark_paid(id)` | `claim` contract | – | `NotWired`, `PolicyNotFound`, `NotActive` | `PolicyPaid` |
| `expire(id)` | Anyone | – | `PolicyNotFound`, `NotActive`, `TooEarlyToExpire` | `PolicyExpired` |
| `config()` | Anyone | `PolicyConfig` | – | – |

- A receipt is expired when `now > receipt.expires_at`.
- `cap_cents = floor(price_paid_cents * cap_bps / 10_000)`. A cap of 0 fails with `InvalidPrice`, because it could never pay.
- `Policy.expires_at = created_at + window_secs`.
- If the pool is full, `create_policy` fails with the pool's own code, 104 (`PoolFull`), and the order can be used again later. The generated `policy` client does not know pool codes, so check for 104 explicitly.
- `expire` is allowed when `now > expires_at + claim_grace_secs`.

## `attest`

Constructor: `(watchers: Vec<BytesN<32>>, methods: Vec<Method>, max_reading_age_secs: u64, max_future_skew_secs: u64, zktls: Option<ZkTlsConfig>)`. At least one method. With `Watchers`, exactly 3 different keys; without it, none. `zktls` is set exactly when `ZkTls` is enabled.

| Function | Caller | Returns | Errors | Event |
|---|---|---|---|---|
| `submit_watcher_reading(listing_id, price_cents, observed_at, signatures)` | Anyone | `u64` reading ID | `MethodDisabled`, `InvalidListingId`, `InvalidPrice`, `ReadingTooOld`, `ReadingInFuture`, `ReadingAlreadyUsed`, `UnknownWatcher`, `DuplicateWatcher`, `NotEnoughSignatures`, `Overflow`; a bad signature aborts | `ReadingAccepted` |
| `submit_zktls_reading(listing_id, price_cents, observed_at, proof)` | Anyone | `u64` reading ID | `MethodDisabled`, `InvalidListingId`, `InvalidPrice`, `ReadingTooOld`, `ReadingInFuture`, `InvalidSignature`, `ReadingAlreadyUsed`, `ProofRejected`, `Overflow` | `ReadingAccepted` |
| `get_reading(id)` | Anyone | `Reading` | `ReadingNotFound` | – |
| `readings_for(listing_id)` | Anyone | `Vec<Reading>`, latest 20, newest first | – | – |
| `config()` | Anyone | `AttestConfig` | – | – |
| `zktls_config()` | Anyone | `Option<ZkTlsConfig>` | – | – |

- Too old: `now - observed_at > max_reading_age_secs`. In the future: `observed_at - now > max_future_skew_secs`.
- "Already used" is judged by the signed digest, not the signatures. Otherwise watchers A+B and then A+C could turn one observation into two readings.
- One reading may support several policies on the same listing. Each policy still pays once.
- zkTLS: Reclaim's contract accepts its attestor's signature about **any** website. So `attest` rebuilds the signed message itself, from text pinned in the constructor (`deploy/zktls.json`) and the listing ID, price and time it has checked, and asks Reclaim's contract only who signed that. Any difference gives `ProofRejected`.
- The caller also passes the requester's address, the session ID and the signature, as fixed-length bytes. The address and session ID are part of the signed message but say nothing about the price, and as bytes they cannot smuggle in other text.
- Reclaim's attestor does not check which version of the enclave software ran; it only writes the two fingerprints into the proof. The pinned text fixes both. When Reclaim updates that software, proofs are refused until `attest` is deployed again with the new fingerprints, along with `claim`, `policy` and `pool`, which are wired to it.
- "Newest" means last submitted, not last observed. A reading that leaves the latest 20 can still be used by ID.

## `claim`

Constructor: `(policy: Address, attest: Address, pool: Address, min_gap_secs: u64)`

| Function | Caller | Returns | Errors | Event |
|---|---|---|---|---|
| `claim(policy_id, first_reading, second_reading)` | Anyone | `i128` stroops paid | `PolicyNotActive`, `WrongListing`, `ReadingBeforePolicy`, `ReadingAfterExpiry`, `GapTooShort`, `PriceNotLower`, `Overflow`; errors from the contracts it calls | `ClaimPaid` |
| `config()` | Anyone | `ClaimConfig` | – | – |

- Both readings: `created_at < observed_at <= expires_at`.
- `second.observed_at >= first.observed_at + min_gap_secs`. Readings in the wrong order fail with `GapTooShort`.
- `payout_cents = min(price_paid - max(first, second), cap_cents)`.
- Order of effects: `policy.mark_paid`, then `pool.settle`.
- `min_gap_secs` must be above 0; otherwise one reading could be used as both.
- An unknown policy fails with 207 and an unknown reading with 310, the codes of the contracts that raise them.
- A claim still works after `expires_at`, with readings from inside the period, until someone calls `policy.expire`.
- An ordinary `G-` address needs a trustline for the token. Without one the payout fails, the policy stays active and the claim can be repeated.

## Signed messages

`digest = sha256(XDR(value))`, signed with ed25519. `value` is one `ScVal`: a vector of four items.

| # | Item | `ScVal` type |
|---|---|---|
| 0 | `DROPBACK_RECEIPT_V1` or `DROPBACK_READING_V1` | `Symbol` |
| 1 | Network ID: `sha256(network passphrase)` | `Bytes`, 32 bytes |
| 2 | Contract that checks the signature: `policy` or `attest` | `Address` |
| 3 | `Receipt` or `WatcherMessage` | `Map` with `Symbol` keys in alphabetical order |

The 32-byte digest is the message given to ed25519. Use `packages/shared/src/signing.ts` in TypeScript and `contracts/shared/src/signing.rs` in Rust. Both are tested against `fixtures/signing/v1.json`.

## Errors

Each contract has its own range, so a code identifies its contract: `pool` 100–109, `policy` 200–210, `attest` 300–313, `claim` 400–407. `InvalidConfig` (102, 202, 300, 400) is raised only by constructors. Numbers are in `contracts/shared/src/errors.rs`.

**A wrong signature has no DropBack error code.** Soroban's `ed25519_verify` aborts the whole transaction rather than returning a result. The transaction is still rejected, but clients must treat that host error, `Error(Crypto, InvalidInput)`, as "invalid signature".

**Reading errors in TypeScript.** The generated clients return a typed contract error as a value: check `call.result.isErr()`, then read the code from `call.simulation.error`. Only host errors, such as a wrong signature, are thrown.

## Events

Amounts are in stroops. Fields marked * are topics.

| Event | Fields |
|---|---|
| `PoolWired` | `policy`, `claim` |
| `Contributed` | `from`*, `amount` |
| `Reserved`, `Released` | `policy_id`*, `amount` |
| `Settled` | `policy_id`*, `to`*, `paid`, `released` |
| `Withdrawn` | `to`*, `amount` |
| `PolicyWired` | `claim` |
| `PolicyCreated` | `policy_id`*, `owner`*, `order_id`, `listing_id`, `price_paid_cents`, `cap_cents`, `expires_at` |
| `PolicyPaid`, `PolicyExpired` | `policy_id`* |
| `ReadingAccepted` | `listing_id`*, `reading_id`*, `price_cents`, `observed_at`, `method` |
| `ClaimPaid` | `policy_id`*, `owner`*, `first_reading`, `second_reading`, `amount` |
