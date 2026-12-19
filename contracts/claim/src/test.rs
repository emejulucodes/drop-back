//! These tests use the four real contracts and Stellar's real token contract.
#![allow(clippy::arithmetic_side_effects)]

use dropback_attest::{AttestContract, AttestContractClient};
use dropback_policy::{PolicyContract, PolicyContractClient};
use dropback_pool::{PoolContract, PoolContractClient};
use dropback_shared::{
    errors::{ClaimError, PolicyError},
    signing::{signed_digest, READING_TAG, RECEIPT_TAG},
    types::{Method, PolicyStatus, Receipt, WatcherMessage, WatcherSignature, ZkTlsConfig},
};
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{
    testutils::{Address as _, Ledger as _},
    token::{StellarAssetClient, TokenClient},
    vec, Address, BytesN, Env, InvokeError, String,
};

use crate::{ClaimContract, ClaimContractClient};

const USDC: i128 = 10_000_000;
const CENT: i128 = 100_000;
const START: u64 = 1_800_000_000;
const WINDOW: u64 = 2_592_000;
const GRACE: u64 = 120;
const GAP: u64 = 60;
const LISTING: &str = "kb-7f3a";

fn key(seed: u8) -> SigningKey {
    SigningKey::from_bytes(&[seed; 32])
}

fn public(env: &Env, key: &SigningKey) -> BytesN<32> {
    BytesN::from_array(env, &key.verifying_key().to_bytes())
}

struct World {
    env: Env,
    token: TokenClient<'static>,
    pool: PoolContractClient<'static>,
    policy: PolicyContractClient<'static>,
    attest: AttestContractClient<'static>,
    claim: ClaimContractClient<'static>,
    orders: core::cell::Cell<u32>,
}

fn world(pool_balance: i128) -> World {
    let env = Env::default();
    env.cost_estimate().budget().reset_unlimited();
    env.mock_all_auths();
    env.ledger().set_timestamp(START);
    let admin = Address::generate(&env);
    let token = env
        .register_stellar_asset_contract_v2(Address::generate(&env))
        .address();

    let watchers = vec![
        &env,
        public(&env, &key(1)),
        public(&env, &key(2)),
        public(&env, &key(3)),
    ];
    let methods = vec![&env, Method::Watchers];
    let no_zktls: Option<ZkTlsConfig> = None;
    let attest = env.register(AttestContract, (watchers, methods, 900u64, 60u64, no_zktls));
    let pool = env.register(PoolContract, (&admin, &token, 8_000u32));
    let store = public(&env, &key(7));
    let policy = env.register(
        PolicyContract,
        (&admin, &pool, &store, WINDOW, GRACE, 2_500u32),
    );
    let claim = env.register(ClaimContract, (&policy, &attest, &pool, GAP));

    let w = World {
        token: TokenClient::new(&env, &token),
        pool: PoolContractClient::new(&env, &pool),
        policy: PolicyContractClient::new(&env, &policy),
        attest: AttestContractClient::new(&env, &attest),
        claim: ClaimContractClient::new(&env, &claim),
        orders: core::cell::Cell::new(0),
        env,
    };
    w.pool.wire(&policy, &claim);
    w.policy.wire(&claim);
    if pool_balance > 0 {
        w.contribute(pool_balance);
    }
    w
}

impl World {
    fn at(&self, time: u64) {
        self.env.ledger().set_timestamp(time);
    }

    fn now(&self) -> u64 {
        self.env.ledger().timestamp()
    }

    fn contribute(&self, amount: i128) {
        let funder = Address::generate(&self.env);
        StellarAssetClient::new(&self.env, &self.token.address).mint(&funder, &amount);
        self.pool.contribute(&funder, &amount);
    }

    /// Buys an item and protects it now. `None` if the pool is full.
    fn try_protect(&self, listing: &str, price_paid_cents: u64) -> Option<(u64, Address)> {
        self.orders.set(self.orders.get() + 1);
        let mut order = [0u8; 32];
        order[..4].copy_from_slice(&self.orders.get().to_be_bytes());
        let receipt = Receipt {
            order_id: BytesN::from_array(&self.env, &order),
            owner: Address::generate(&self.env),
            listing_id: String::from_str(&self.env, listing),
            price_paid_cents,
            issued_at: self.now(),
            expires_at: self.now() + 600,
        };
        let digest = signed_digest(
            &self.env,
            RECEIPT_TAG,
            &self.policy.address,
            receipt.clone(),
        );
        let signature = BytesN::from_array(&self.env, &key(7).sign(&digest.to_array()).to_bytes());
        match self.policy.try_create_policy(&receipt, &signature) {
            Ok(id) => Some((id.unwrap(), receipt.owner)),
            Err(error) => {
                assert_eq!(error, Err(InvokeError::Contract(104)));
                None
            }
        }
    }

    fn protect(&self, price_paid_cents: u64) -> (u64, Address) {
        self.try_protect(LISTING, price_paid_cents).unwrap()
    }

    /// Moves the clock to `time` and proves a price observed at that moment.
    fn read_at(&self, listing: &str, time: u64, price_cents: u64) -> u64 {
        self.at(time);
        self.prove(listing, time, price_cents)
    }

    fn prove(&self, listing: &str, observed_at: u64, price_cents: u64) -> u64 {
        let message = WatcherMessage {
            listing_id: String::from_str(&self.env, listing),
            price_cents,
            observed_at,
        };
        let digest = signed_digest(
            &self.env,
            READING_TAG,
            &self.attest.address,
            message.clone(),
        )
        .to_array();
        let signed = |seed: u8| WatcherSignature {
            public_key: public(&self.env, &key(seed)),
            signature: BytesN::from_array(&self.env, &key(seed).sign(&digest).to_bytes()),
        };
        self.attest.submit_watcher_reading(
            &message.listing_id,
            &price_cents,
            &observed_at,
            &vec![&self.env, signed(1), signed(2)],
        )
    }

    fn refused(&self, policy: u64, first: u64, second: u64, error: ClaimError) {
        let before = self.pool.exposure();
        assert_eq!(
            self.claim.try_claim(&policy, &first, &second),
            Err(Ok(error))
        );
        assert_eq!(self.pool.exposure(), before);
    }
}

// Section 9, test 1.
#[test]
fn a_drop_from_120_to_95_pays_exactly_25_usdc() {
    let w = world(100 * USDC);
    let (id, shopper) = w.protect(12_000);
    let first = w.read_at(LISTING, START + 10, 9_500);
    let second = w.read_at(LISTING, START + 70, 9_500);
    w.env.mock_auths(&[]); // anyone may call
    assert_eq!(w.claim.claim(&id, &first, &second), 25 * USDC);
    assert_eq!(w.token.balance(&shopper), 25 * USDC);
    assert_eq!(w.policy.get_policy(&id).status, PolicyStatus::Paid);
    let pool = w.pool.exposure();
    assert_eq!((pool.balance, pool.reserved), (75 * USDC, 0));
}

// Section 9, test 2.
#[test]
fn a_drop_beyond_the_cap_pays_the_cap() {
    for (price, paid) in [(9_001, 2_999), (9_000, 3_000), (8_999, 3_000), (1, 3_000)] {
        let w = world(100 * USDC);
        let (id, shopper) = w.protect(12_000);
        let first = w.read_at(LISTING, START + 10, price);
        let second = w.read_at(LISTING, START + 70, price);
        assert_eq!(w.claim.claim(&id, &first, &second), paid * CENT);
        assert_eq!(w.token.balance(&shopper), paid * CENT);
    }
}

// Section 9, test 3.
#[test]
fn the_higher_of_two_low_prices_is_used() {
    for (a, b) in [(9_500, 10_000), (10_000, 9_500)] {
        let w = world(100 * USDC);
        let (id, _) = w.protect(12_000);
        let first = w.read_at(LISTING, START + 10, a);
        let second = w.read_at(LISTING, START + 70, b);
        assert_eq!(w.claim.claim(&id, &first, &second), 20 * USDC);
    }
}

// Section 9, test 9.
#[test]
fn the_gap_must_be_at_least_60_seconds() {
    let w = world(100 * USDC);
    let (id, _) = w.protect(12_000);
    let first = w.read_at(LISTING, START + 10, 9_500);
    let at_59 = w.read_at(LISTING, START + 69, 9_500);
    let at_60 = w.read_at(LISTING, START + 70, 9_500);
    w.refused(id, first, at_59, ClaimError::GapTooShort);
    w.refused(id, at_59, at_60, ClaimError::GapTooShort);
    w.refused(id, first, first, ClaimError::GapTooShort);
    w.refused(id, at_60, first, ClaimError::GapTooShort);
    w.claim.claim(&id, &first, &at_60);
}

// Section 9, test 10.
#[test]
fn readings_must_fall_inside_the_protection_period() {
    let w = world(100 * USDC);
    let before = w.read_at(LISTING, START - 1, 9_500);
    w.at(START);
    let (id, _) = w.protect(12_000);
    let same_second = w.read_at(LISTING, START, 9_500);
    let first = w.read_at(LISTING, START + 1, 9_500);
    let end = START + WINDOW;
    let last = w.read_at(LISTING, end, 9_500);
    let late = w.read_at(LISTING, end + 1, 9_500);
    w.refused(id, before, last, ClaimError::ReadingBeforePolicy);
    w.refused(id, same_second, last, ClaimError::ReadingBeforePolicy);
    w.refused(id, first, late, ClaimError::ReadingAfterExpiry);
    assert_eq!(w.claim.claim(&id, &first, &last), 25 * USDC);
}

// Section 9, test 11.
#[test]
fn readings_for_another_listing_are_rejected() {
    let w = world(100 * USDC);
    let (id, _) = w.protect(12_000);
    let first = w.read_at(LISTING, START + 10, 9_500);
    let other_first = w.prove("mug-01", START + 10, 500);
    let second = w.read_at(LISTING, START + 70, 9_500);
    let other_second = w.prove("mug-01", START + 70, 500);
    w.refused(id, first, other_second, ClaimError::WrongListing);
    w.refused(id, other_first, second, ClaimError::WrongListing);
    w.refused(id, other_first, other_second, ClaimError::WrongListing);
}

// Section 9, test 12.
#[test]
fn both_prices_must_be_below_the_price_paid() {
    let w = world(100 * USDC);
    let (id, _) = w.protect(12_000);
    let low = w.read_at(LISTING, START + 10, 9_500);
    let same = w.read_at(LISTING, START + 70, 12_000);
    let higher = w.read_at(LISTING, START + 130, 12_001);
    let low_again = w.read_at(LISTING, START + 190, 11_999);
    w.refused(id, low, same, ClaimError::PriceNotLower);
    w.refused(id, low, higher, ClaimError::PriceNotLower);
    w.refused(id, same, low_again, ClaimError::PriceNotLower);
    assert_eq!(w.claim.claim(&id, &low, &low_again), CENT);
}

// Section 9, test 13.
#[test]
fn a_policy_pays_once() {
    let w = world(100 * USDC);
    let (id, shopper) = w.protect(12_000);
    let first = w.read_at(LISTING, START + 10, 9_500);
    let second = w.read_at(LISTING, START + 70, 9_500);
    let third = w.read_at(LISTING, START + 130, 9_000);
    w.claim.claim(&id, &first, &second);
    w.refused(id, first, second, ClaimError::PolicyNotActive);
    w.refused(id, first, third, ClaimError::PolicyNotActive);
    assert_eq!(w.token.balance(&shopper), 25 * USDC);
}

#[test]
fn one_pair_of_readings_can_pay_several_policies_once_each() {
    let w = world(200 * USDC);
    let (a, shopper_a) = w.protect(12_000);
    let (b, shopper_b) = w.protect(10_000);
    let first = w.read_at(LISTING, START + 10, 9_500);
    let second = w.read_at(LISTING, START + 70, 9_500);
    w.claim.claim(&a, &first, &second);
    w.claim.claim(&b, &first, &second);
    assert_eq!(w.token.balance(&shopper_a), 25 * USDC);
    assert_eq!(w.token.balance(&shopper_b), 5 * USDC);
}

// Section 9, test 14.
#[test]
fn claims_work_until_expiry_is_processed() {
    let w = world(100 * USDC);
    let (a, _) = w.protect(12_000);
    let (b, shopper_b) = w.protect(12_000);
    let first = w.read_at(LISTING, START + 10, 9_500);
    let second = w.read_at(LISTING, START + 70, 9_500);
    w.at(START + WINDOW + GRACE);
    assert_eq!(
        w.policy.try_expire(&a),
        Err(Ok(PolicyError::TooEarlyToExpire))
    );
    w.claim.claim(&a, &first, &second);
    w.at(START + WINDOW + GRACE + 1);
    w.policy.expire(&b);
    w.refused(b, first, second, ClaimError::PolicyNotActive);
    assert_eq!(w.token.balance(&shopper_b), 0);
}

// Section 9, test 15.
#[test]
fn a_full_pool_refuses_new_policies_but_pays_existing_ones() {
    // Two $30 caps fill 80% of 75 USDC exactly.
    let w = world(75 * USDC);
    let (a, shopper_a) = w.protect(12_000);
    let (b, shopper_b) = w.protect(12_000);
    assert_eq!(w.try_protect(LISTING, 12_000), None);
    let first = w.read_at(LISTING, START + 10, 5_000);
    let second = w.read_at(LISTING, START + 70, 5_000);
    w.claim.claim(&a, &first, &second);
    w.claim.claim(&b, &first, &second);
    assert_eq!(w.token.balance(&shopper_a), 30 * USDC);
    assert_eq!(w.token.balance(&shopper_b), 30 * USDC);
    let pool = w.pool.exposure();
    assert_eq!((pool.balance, pool.reserved), (15 * USDC, 0));
}

#[test]
fn unknown_policies_and_readings_are_rejected() {
    let w = world(100 * USDC);
    let (id, _) = w.protect(12_000);
    let first = w.read_at(LISTING, START + 10, 9_500);
    let code = |result: Result<_, Result<ClaimError, InvokeError>>| match result {
        Err(Err(InvokeError::Contract(code))) => code,
        _ => 0,
    };
    assert_eq!(
        code(w.claim.try_claim(&99, &first, &first).map(|_| ())),
        207
    );
    assert_eq!(code(w.claim.try_claim(&id, &first, &99).map(|_| ())), 310);
}

#[test]
fn config_lists_the_contracts_and_gap() {
    let w = world(0);
    let config = w.claim.config();
    assert_eq!(config.policy, w.policy.address);
    assert_eq!(config.attest, w.attest.address);
    assert_eq!(config.pool, w.pool.address);
    assert_eq!(config.min_gap_secs, GAP);
}

#[test]
#[should_panic(expected = "Error(Contract, #400)")]
fn constructor_refuses_a_zero_gap() {
    let env = Env::default();
    let a = Address::generate(&env);
    env.register(ClaimContract, (&a, &a, &a, 0u64));
}

/// A small repeatable random number generator (SplitMix64).
struct Random(u64);

impl Random {
    fn below(&mut self, limit: u64) -> u64 {
        self.0 = self.0.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = self.0;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        (z ^ (z >> 31)) % limit
    }
}

// Section 9, test 20.
#[test]
fn random_actions_never_break_the_pool() {
    let (mut paid, mut expired, mut full, mut refused) = (0, 0, 0, 0);
    for seed in 0..12 {
        let mut r = Random(seed);
        let w = world(i128::from(r.below(200)) * USDC);
        let outside = Address::generate(&w.env);
        let mut funded = w.pool.exposure().balance;
        let mut policies: std::vec::Vec<(u64, Address)> = std::vec![];
        let mut readings: std::vec::Vec<u64> = std::vec![];

        for _ in 0..80 {
            match r.below(10) {
                0 => {
                    let amount = i128::from(1 + r.below(40)) * USDC;
                    w.contribute(amount);
                    funded += amount;
                }
                1..=3 => match w.try_protect(LISTING, 4 + r.below(20_000)) {
                    Some(policy) => policies.push(policy),
                    None => full += 1,
                },
                4..=5 => {
                    let time = w.now() + 1 + r.below(120);
                    readings.push(w.read_at(LISTING, time, 1 + r.below(12_000)));
                }
                6..=7 if !policies.is_empty() && !readings.is_empty() => {
                    // Half the time take two new readings first, because old
                    // ones rarely fit a recent policy.
                    if r.below(2) == 0 {
                        for _ in 0..2 {
                            let time = w.now() + 30 + r.below(120);
                            readings.push(w.read_at(LISTING, time, 1 + r.below(8_000)));
                        }
                    }
                    // Mostly recent choices, so that many claims are valid.
                    let recent = policies.len().saturating_sub(5);
                    let policy =
                        &policies[recent + r.below((policies.len() - recent) as u64) as usize];
                    let recent = readings.len().saturating_sub(3);
                    let mut pick =
                        || readings[recent + r.below((readings.len() - recent) as u64) as usize];
                    let (a, b) = (pick(), pick());
                    let before = w.token.balance(&policy.1);
                    match w.claim.try_claim(&policy.0, &a.min(b), &a.max(b)) {
                        Ok(amount) => {
                            let cap = w.policy.get_policy(&policy.0).cap_cents;
                            let amount = amount.unwrap();
                            assert_eq!(before, 0, "paid twice");
                            assert_eq!(w.token.balance(&policy.1), amount);
                            assert!(amount > 0 && amount <= i128::from(cap) * CENT);
                            paid += 1;
                        }
                        Err(error) => {
                            assert!(error.is_ok(), "untyped failure: {error:?}");
                            refused += 1;
                        }
                    }
                }
                8 => {
                    // Sometimes jump past the end of the protection period.
                    if r.below(6) == 0 {
                        w.at(w.now() + WINDOW + GRACE + 1);
                    }
                    for (id, _) in &policies {
                        if w.policy.try_expire(id).is_ok() {
                            expired += 1;
                        }
                    }
                }
                _ => {
                    let amount = i128::from(1 + r.below(60)) * USDC;
                    let _ = w.pool.try_withdraw_free(&outside, &amount);
                }
            }

            let pool = w.pool.exposure();
            assert!(pool.reserved <= pool.balance, "seed {seed}: {pool:?}");
            let active: i128 = policies
                .iter()
                .map(|(id, _)| w.policy.get_policy(id))
                .filter(|p| p.status == PolicyStatus::Active)
                .map(|p| i128::from(p.cap_cents) * CENT)
                .sum();
            assert_eq!(pool.reserved, active, "seed {seed}");
            let held: i128 = policies.iter().map(|(_, who)| w.token.balance(who)).sum();
            assert_eq!(
                pool.balance + held + w.token.balance(&outside),
                funded,
                "seed {seed}"
            );
        }
    }
    // The run is worthless if it never reached these cases.
    let reached = [paid, expired, full, refused];
    assert!(
        reached.iter().all(|count| *count > 10),
        "paid, expired, full, refused: {reached:?}"
    );
}

// Attacks from the review in docs/security-review.md.

/// Anyone may claim for a shopper, so a stranger may choose the readings. That
/// can settle the policy for a smaller proven drop, but it never pays anyone
/// else or more than was proven. AGENTS.md accepts this: a policy pays once.
#[test]
fn a_stranger_who_claims_can_only_pay_the_owner_a_proven_drop() {
    let w = world(1_000 * USDC);
    let (policy, owner) = w.protect(12_000);
    let small = w.read_at(LISTING, START + 10, 11_900);
    let large = w.read_at(LISTING, START + 70, 9_500);
    let larger = w.read_at(LISTING, START + 130, 9_500);

    w.env.set_auths(&[]); // nobody signs anything
    assert_eq!(w.claim.claim(&policy, &small, &large), 100 * CENT);
    assert_eq!(w.token.balance(&owner), 100 * CENT);
    w.env.mock_all_auths();
    w.refused(policy, large, larger, ClaimError::PolicyNotActive);
}

/// Pushing a reading out of the latest 20 does not stop a claim that uses it.
#[test]
fn flooding_a_listing_with_readings_does_not_block_its_claims() {
    let w = world(1_000 * USDC);
    let (policy, owner) = w.protect(12_000);
    let first = w.read_at(LISTING, START + 1, 9_500);
    for second in 2..=40 {
        w.read_at(LISTING, START + second, 9_500);
    }
    let recent = w.attest.readings_for(&String::from_str(&w.env, LISTING));
    assert!(recent.iter().all(|reading| reading.id != first));
    let second = w.read_at(LISTING, START + 61, 9_500);
    assert_eq!(w.claim.claim(&policy, &first, &second), 25 * USDC);
    assert_eq!(w.token.balance(&owner), 25 * USDC);
}

/// However many small policies there are, and however they are claimed, the pool
/// never owes more than it set aside.
#[test]
fn many_small_policies_cannot_drain_more_than_their_reservations() {
    let w = world(USDC);
    let mut policies = std::vec![];
    while let Some(policy) = w.try_protect(LISTING, 7) {
        policies.push(policy); // 25% of 7 cents is 1 cent
    }
    assert_eq!(policies.len(), 80); // 80% of the pool
    let first = w.read_at(LISTING, START + 1, 1);
    let second = w.read_at(LISTING, START + 61, 1);
    for (policy, owner) in &policies {
        assert_eq!(w.claim.claim(policy, &first, &second), CENT);
        assert_eq!(w.token.balance(owner), CENT);
    }
    let pool = w.pool.exposure();
    assert_eq!((pool.balance, pool.reserved), (20 * CENT, 0));
}
