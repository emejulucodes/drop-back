#![allow(clippy::arithmetic_side_effects)]

use dropback_shared::{
    errors::AttestError,
    signing::{signed_digest, READING_TAG, RECEIPT_TAG},
    types::{Method, Reading, WatcherMessage, WatcherSignature, ZkTlsConfig},
};
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{
    testutils::{storage::Persistent as _, Address as _, Ledger as _},
    vec, Address, BytesN, Env, String, Vec,
};

use crate::{AttestContract, AttestContractClient, DataKey};

const NOW: u64 = 1_800_000_000;
const MAX_AGE: u64 = 900;
const MAX_SKEW: u64 = 60;
const NO_ZKTLS: Option<ZkTlsConfig> = None;
const DAY_LEDGERS: u32 = 17_280;

fn key(seed: u8) -> SigningKey {
    SigningKey::from_bytes(&[seed; 32])
}

fn public(env: &Env, key: &SigningKey) -> BytesN<32> {
    BytesN::from_array(env, &key.verifying_key().to_bytes())
}

struct Setup {
    env: Env,
    attest: AttestContractClient<'static>,
}

/// Watchers have seeds 1, 2 and 3. No authorisation is mocked, so every test
/// also shows that anyone may submit.
fn setup() -> Setup {
    let env = Env::default();
    env.ledger().set_timestamp(NOW);
    let watchers = vec![
        &env,
        public(&env, &key(1)),
        public(&env, &key(2)),
        public(&env, &key(3)),
    ];
    let methods = vec![&env, Method::Watchers];
    let id = env.register(
        AttestContract,
        (watchers, methods, MAX_AGE, MAX_SKEW, NO_ZKTLS),
    );
    let attest = AttestContractClient::new(&env, &id);
    Setup { env, attest }
}

impl Setup {
    fn message(&self, price_cents: u64, observed_at: u64) -> WatcherMessage {
        WatcherMessage {
            listing_id: String::from_str(&self.env, "kb-7f3a"),
            price_cents,
            observed_at,
        }
    }

    fn sign_as(
        &self,
        tag: &str,
        contract: &Address,
        seeds: &[u8],
        message: &WatcherMessage,
    ) -> Vec<WatcherSignature> {
        let digest = signed_digest(&self.env, tag, contract, message.clone()).to_array();
        let mut signatures = Vec::new(&self.env);
        for seed in seeds {
            signatures.push_back(WatcherSignature {
                public_key: public(&self.env, &key(*seed)),
                signature: BytesN::from_array(&self.env, &key(*seed).sign(&digest).to_bytes()),
            });
        }
        signatures
    }

    fn sign(&self, seeds: &[u8], message: &WatcherMessage) -> Vec<WatcherSignature> {
        self.sign_as(READING_TAG, &self.attest.address, seeds, message)
    }

    fn submit(&self, m: &WatcherMessage, signatures: &Vec<WatcherSignature>) -> Outcome {
        match self.attest.try_submit_watcher_reading(
            &m.listing_id,
            &m.price_cents,
            &m.observed_at,
            signatures,
        ) {
            Ok(id) => Outcome::Accepted(id.unwrap()),
            Err(Ok(error)) => Outcome::Refused(error),
            Err(Err(_)) => Outcome::Aborted,
        }
    }

    fn assert_nothing_stored(&self) {
        let listing = String::from_str(&self.env, "kb-7f3a");
        assert!(self.attest.readings_for(&listing).is_empty());
        assert_eq!(
            self.attest.try_get_reading(&1),
            Err(Ok(AttestError::ReadingNotFound))
        );
    }
}

#[derive(Debug, PartialEq)]
enum Outcome {
    Accepted(u64),
    Refused(AttestError),
    /// The host stopped the transaction: the signature was wrong.
    Aborted,
}
use Outcome::{Aborted, Accepted, Refused};

#[test]
fn any_two_watchers_can_prove_a_price() {
    for (n, seeds) in [[1, 2], [2, 1], [1, 3], [2, 3]].iter().enumerate() {
        let s = setup();
        let m = s.message(9_500, NOW - 5);
        assert_eq!(s.submit(&m, &s.sign(seeds, &m)), Accepted(1), "{n}");
        assert_eq!(
            s.attest.get_reading(&1),
            Reading {
                id: 1,
                listing_id: m.listing_id,
                price_cents: 9_500,
                observed_at: NOW - 5,
                method: Method::Watchers,
            }
        );
    }
}

#[test]
fn all_three_watchers_are_accepted() {
    let s = setup();
    let m = s.message(9_500, NOW);
    assert_eq!(s.submit(&m, &s.sign(&[1, 2, 3], &m)), Accepted(1));
}

// Section 9, test 6.
#[test]
fn too_few_repeated_or_unknown_signers_are_rejected() {
    let s = setup();
    let m = s.message(9_500, NOW);
    let cases: [(&[u8], AttestError); 6] = [
        (&[], AttestError::NotEnoughSignatures),
        (&[1], AttestError::NotEnoughSignatures),
        (&[1, 1], AttestError::DuplicateWatcher),
        (&[1, 2, 1], AttestError::DuplicateWatcher),
        (&[1, 9], AttestError::UnknownWatcher),
        (&[1, 2, 9], AttestError::UnknownWatcher),
    ];
    for (seeds, error) in cases {
        assert_eq!(
            s.submit(&m, &s.sign(seeds, &m)),
            Refused(error),
            "{seeds:?}"
        );
    }
    s.assert_nothing_stored();
}

#[test]
fn a_forged_signature_is_rejected_in_any_position() {
    let s = setup();
    let m = s.message(9_500, NOW);
    let good = s.sign(&[1, 2, 3], &m);
    for i in 0..3 {
        let mut signatures = good.clone();
        let mut forged = signatures.get_unchecked(i);
        forged.signature = BytesN::from_array(&s.env, &[7; 64]);
        signatures.set(i, forged);
        assert_eq!(s.submit(&m, &signatures), Aborted, "position {i}");
    }
    // Watcher 2's signature presented as watcher 3's.
    let mut swapped = s.sign(&[1, 2], &m);
    let mut second = swapped.get_unchecked(1);
    second.public_key = public(&s.env, &key(3));
    swapped.set(1, second);
    assert_eq!(s.submit(&m, &swapped), Aborted);
    s.assert_nothing_stored();
}

#[test]
fn changing_any_signed_field_is_rejected() {
    let s = setup();
    let genuine = s.message(9_500, NOW);
    let signatures = s.sign(&[1, 2], &genuine);
    let mut cheaper = genuine.clone();
    cheaper.price_cents = 1;
    let mut later = genuine.clone();
    later.observed_at += 1;
    let mut elsewhere = genuine.clone();
    elsewhere.listing_id = String::from_str(&s.env, "kb-0000");
    for forged in [cheaper, later, elsewhere] {
        assert_eq!(s.submit(&forged, &signatures), Aborted);
    }
    s.assert_nothing_stored();
    assert_eq!(s.submit(&genuine, &signatures), Accepted(1));
}

#[test]
fn watchers_must_agree_on_the_same_message() {
    let s = setup();
    let (a, b) = (s.message(9_500, NOW), s.message(9_400, NOW));
    let mut mixed = s.sign(&[1], &a);
    mixed.append(&s.sign(&[2], &b));
    assert_eq!(s.submit(&a, &mixed), Aborted);
    assert_eq!(s.submit(&b, &mixed), Aborted);
}

// Section 9, test 7.
#[test]
fn signatures_for_another_contract_network_or_message_type_are_rejected() {
    let s = setup();
    let m = s.message(9_500, NOW);

    let other = Address::generate(&s.env);
    assert_eq!(
        s.submit(&m, &s.sign_as(READING_TAG, &other, &[1, 2], &m)),
        Aborted
    );
    assert_eq!(
        s.submit(&m, &s.sign_as(RECEIPT_TAG, &s.attest.address, &[1, 2], &m)),
        Aborted
    );
    let here = s.env.ledger().network_id();
    s.env.ledger().set_network_id([1; 32]);
    let elsewhere = s.sign(&[1, 2], &m);
    s.env.ledger().set_network_id(here.to_array());
    assert_eq!(s.submit(&m, &elsewhere), Aborted);
    s.assert_nothing_stored();
}

// Section 9, test 8: stale and future readings, at the exact boundaries.
#[test]
fn readings_must_be_recent_and_not_from_the_future() {
    let s = setup();
    let cases = [
        (NOW - MAX_AGE - 1, Refused(AttestError::ReadingTooOld)),
        (NOW - MAX_AGE, Accepted(1)),
        (NOW + MAX_SKEW, Accepted(2)),
        (NOW + MAX_SKEW + 1, Refused(AttestError::ReadingInFuture)),
        (0, Refused(AttestError::ReadingTooOld)),
        (u64::MAX, Refused(AttestError::ReadingInFuture)),
    ];
    for (observed_at, expected) in cases {
        let m = s.message(9_500, observed_at);
        assert_eq!(s.submit(&m, &s.sign(&[1, 2], &m)), expected);
    }
}

// Section 9, test 8: reuse.
#[test]
fn one_observation_is_one_reading_whoever_signs_it() {
    let s = setup();
    let m = s.message(9_500, NOW);
    assert_eq!(s.submit(&m, &s.sign(&[1, 2], &m)), Accepted(1));
    for seeds in [&[1, 2][..], &[2, 1], &[1, 3], &[2, 3], &[1, 2, 3]] {
        assert_eq!(
            s.submit(&m, &s.sign(seeds, &m)),
            Refused(AttestError::ReadingAlreadyUsed),
            "{seeds:?}"
        );
    }
    assert_eq!(s.attest.readings_for(&m.listing_id).len(), 1);
    let next = s.message(9_500, NOW + 1);
    assert_eq!(s.submit(&next, &s.sign(&[1, 2], &next)), Accepted(2));
}

#[test]
fn bad_listing_ids_and_a_zero_price_are_rejected() {
    let s = setup();
    for bad in ["", "KB-1", "a/b"] {
        let mut m = s.message(9_500, NOW);
        m.listing_id = String::from_str(&s.env, bad);
        assert_eq!(
            s.submit(&m, &s.sign(&[1, 2], &m)),
            Refused(AttestError::InvalidListingId)
        );
    }
    let free = s.message(0, NOW);
    assert_eq!(
        s.submit(&free, &s.sign(&[1, 2], &free)),
        Refused(AttestError::InvalidPrice)
    );
}

#[test]
fn readings_for_returns_the_newest_20_of_one_listing() {
    let s = setup();
    let mut other = s.message(500, NOW);
    other.listing_id = String::from_str(&s.env, "mug-01");
    assert_eq!(s.submit(&other, &s.sign(&[1, 2], &other)), Accepted(1));
    for n in 0..25 {
        let m = s.message(9_000 + n, NOW - n);
        assert_eq!(s.submit(&m, &s.sign(&[1, 2], &m)), Accepted(n + 2));
    }
    let listing = String::from_str(&s.env, "kb-7f3a");
    let ids: std::vec::Vec<u64> = s
        .attest
        .readings_for(&listing)
        .iter()
        .map(|r| r.id)
        .collect();
    assert_eq!(ids, (7..=26).rev().collect::<std::vec::Vec<u64>>());
    assert_eq!(s.attest.readings_for(&other.listing_id).len(), 1);
    // Older readings leave the list but can still be used for a claim.
    assert_eq!(s.attest.get_reading(&2).price_cents, 9_000);
}

#[test]
fn config_states_the_enabled_method() {
    let config = setup().attest.config();
    assert_eq!(config.methods.len(), 1);
    assert_eq!(config.methods.get_unchecked(0), Method::Watchers);
    assert_eq!(config.watchers.len(), 3);
}

fn construct(seeds: &[u8], methods: &[Method], max_age: u64) {
    let env = Env::default();
    let mut watchers = Vec::new(&env);
    for seed in seeds {
        watchers.push_back(public(&env, &key(*seed)));
    }
    let methods = Vec::from_slice(&env, methods);
    env.register(
        AttestContract,
        (watchers, methods, max_age, MAX_SKEW, NO_ZKTLS),
    );
}

#[test]
#[should_panic(expected = "Error(Contract, #300)")]
fn constructor_needs_three_watchers() {
    construct(&[1, 2], &[Method::Watchers], MAX_AGE);
}

#[test]
#[should_panic(expected = "Error(Contract, #300)")]
fn constructor_needs_different_watchers() {
    construct(&[1, 2, 1], &[Method::Watchers], MAX_AGE);
}

#[test]
#[should_panic(expected = "Error(Contract, #300)")]
fn constructor_needs_a_method() {
    construct(&[1, 2, 3], &[], MAX_AGE);
}

#[test]
#[should_panic(expected = "Error(Contract, #300)")]
fn constructor_refuses_zktls_without_its_settings() {
    construct(&[1, 2, 3], &[Method::Watchers, Method::ZkTls], MAX_AGE);
}

#[test]
fn everything_stored_lives_at_least_45_days() {
    let s = setup();
    let m = s.message(9_500, NOW);
    s.submit(&m, &s.sign(&[1, 2], &m));
    let digest = signed_digest(&s.env, READING_TAG, &s.attest.address, m.clone());
    s.env.as_contract(&s.attest.address, || {
        let storage = s.env.storage().persistent();
        for key in [
            DataKey::Reading(1),
            DataKey::UsedDigest(digest),
            DataKey::Recent(m.listing_id),
        ] {
            let ttl = storage.get_ttl(&key);
            assert!(ttl >= 45 * DAY_LEDGERS, "{ttl}");
        }
    });
}
