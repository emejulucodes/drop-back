//! Section 9, tests 17 and 18. Every proof here is genuine: `fixtures/reclaim`
//! holds three of our own and one that Reclaim published about another website.
#![allow(clippy::arithmetic_side_effects)]

use dropback_shared::{
    errors::AttestError,
    types::{Method, Reading, ZkTlsConfig, ZkTlsProof},
};
use serde_json::Value;
use soroban_sdk::{
    contract, contractimpl, crypto::Hash, testutils::Ledger as _, vec, Address, BytesN, Env,
    String, Vec,
};

use crate::{AttestContract, AttestContractClient};

const LISTING: &str = "kb-7f3a";
const PRICE: u64 = 12_000;
const MAX_AGE: u64 = 900;
const MAX_SKEW: u64 = 60;

const PINNED: &str = include_str!("../../../deploy/zktls.json");
const OURS: [&str; 3] = [
    include_str!("../../../fixtures/reclaim/price-1.json"),
    include_str!("../../../fixtures/reclaim/price-2.json"),
    include_str!("../../../fixtures/reclaim/price-3.json"),
];
const OTHER_WEBSITE: &str = include_str!("../../../fixtures/reclaim/other-website.json");

/// STAND-IN for Reclaim's contract, which only exists on the network. It makes
/// the same single check: the attestor signed the digest.
#[contract]
struct Verifier;

const ATTESTOR: &str = "0x244897572368eadf65bfbc5aec98d8e5443a9072";

#[contractimpl]
impl Verifier {
    pub fn verify_proof(
        env: Env,
        message_digest: BytesN<32>,
        signature: BytesN<64>,
        recovery_id: u32,
    ) {
        let key = env
            .crypto_hazmat()
            .secp256k1_recover(&message_digest, &signature, recovery_id)
            .to_array();
        let point = soroban_sdk::Bytes::from_slice(&env, &key[1..]);
        let hash: Hash<32> = env.crypto().keccak256(&point);
        assert_eq!(hash.to_array()[12..], unhex::<20>(ATTESTOR));
    }
}

fn unhex<const N: usize>(text: &str) -> [u8; N] {
    let digits = text.trim_start_matches("0x").replace('-', "");
    let bytes: std::vec::Vec<u8> = (0..digits.len())
        .step_by(2)
        .map(|i| u8::from_str_radix(&digits[i..i + 2], 16).unwrap())
        .collect();
    bytes.try_into().unwrap()
}

fn signature(env: &Env, text: &str) -> (BytesN<64>, u32) {
    let bytes = unhex::<65>(text);
    let recovery_id = u32::from(bytes[64]) - 27;
    (
        BytesN::from_array(env, bytes[..64].try_into().unwrap()),
        recovery_id,
    )
}

fn pinned(env: &Env, verifier: &Address) -> ZkTlsConfig {
    let json: Value = serde_json::from_str(PINNED).unwrap();
    let text = |name: &str| {
        let mut pieces = Vec::new(env);
        for piece in json[name].as_array().unwrap() {
            pieces.push_back(String::from_str(env, piece.as_str().unwrap()));
        }
        pieces
    };
    ZkTlsConfig {
        verifier: verifier.clone(),
        parameters: text("parameters"),
        provider: text("provider"),
        context: text("context"),
    }
}

#[derive(Clone)]
struct Submission {
    listing_id: String,
    price_cents: u64,
    observed_at: u64,
    proof: ZkTlsProof,
}

/// What a caller sends for one of our saved proofs.
fn ours(env: &Env, n: usize) -> Submission {
    let json: Value = serde_json::from_str(OURS[n]).unwrap();
    let claim = &json["claimData"];
    let context: Value = serde_json::from_str(claim["context"].as_str().unwrap()).unwrap();
    let (signature, recovery_id) = signature(env, json["signatures"][0].as_str().unwrap());
    Submission {
        listing_id: String::from_str(env, LISTING),
        price_cents: PRICE,
        observed_at: claim["timestampS"].as_u64().unwrap(),
        proof: ZkTlsProof {
            owner: BytesN::from_array(env, &unhex(claim["owner"].as_str().unwrap())),
            session_id: BytesN::from_array(
                env,
                &unhex(context["tee_session_id"].as_str().unwrap()),
            ),
            signature,
            recovery_id,
        },
    }
}

struct Setup {
    env: Env,
    attest: AttestContractClient<'static>,
}

fn setup_with(change: impl FnOnce(&Env, &mut ZkTlsConfig)) -> Setup {
    let env = Env::default();
    let verifier = env.register(Verifier, ());
    let mut config = pinned(&env, &verifier);
    change(&env, &mut config);
    let watchers: Vec<BytesN<32>> = Vec::new(&env);
    let id = env.register(
        AttestContract,
        (
            watchers,
            vec![&env, Method::ZkTls],
            MAX_AGE,
            MAX_SKEW,
            Some(config),
        ),
    );
    let attest = AttestContractClient::new(&env, &id);
    Setup { env, attest }
}

fn setup() -> Setup {
    setup_with(|_, _| {})
}

impl Setup {
    fn submit_at(&self, now: u64, s: &Submission) -> Result<u64, AttestError> {
        self.env.ledger().set_timestamp(now);
        match self.attest.try_submit_zktls_reading(
            &s.listing_id,
            &s.price_cents,
            &s.observed_at,
            &s.proof,
        ) {
            Ok(id) => Ok(id.unwrap()),
            Err(error) => Err(error.expect("a typed error, not an abort")),
        }
    }

    fn submit(&self, s: &Submission) -> Result<u64, AttestError> {
        self.submit_at(s.observed_at + 5, s)
    }
}

// Test 17.
#[test]
fn our_real_proofs_are_accepted() {
    let s = setup();
    for n in 0..OURS.len() {
        let real = ours(&s.env, n);
        let id = n as u64 + 1;
        assert_eq!(s.submit(&real), Ok(id));
        assert_eq!(
            s.attest.get_reading(&id),
            Reading {
                id,
                listing_id: real.listing_id,
                price_cents: PRICE,
                observed_at: real.observed_at,
                method: Method::ZkTls,
            }
        );
    }
}

// Test 18.
#[test]
fn changing_anything_the_attestor_signed_is_rejected() {
    let s = setup();
    let real = ours(&s.env, 0);
    let other = ours(&s.env, 1);
    type Change<'a> = &'a dyn Fn(&mut Submission);
    let changes: [(&str, Change); 8] = [
        ("price", &|x| x.price_cents = 9_500),
        ("price by a digit", &|x| x.price_cents = 1_200),
        ("listing", &|x| {
            x.listing_id = String::from_str(&s.env, "kb-7f3b");
        }),
        ("time", &|x| x.observed_at += 1),
        ("owner", &|x| x.proof.owner = other.proof.owner.clone()),
        ("session", &|x| {
            x.proof.session_id = other.proof.session_id.clone();
        }),
        ("signature", &|x| {
            x.proof.signature = other.proof.signature.clone();
        }),
        ("recovery ID", &|x| x.proof.recovery_id ^= 1),
    ];
    for (what, change) in changes {
        let mut forged = real.clone();
        change(&mut forged);
        assert_eq!(s.submit(&forged), Err(AttestError::ProofRejected), "{what}");
    }
    assert!(s.attest.readings_for(&real.listing_id).is_empty());
    // A refusal leaves nothing behind that could block the real proof.
    assert_eq!(s.submit(&real), Ok(1));
}

// Test 18, the important one: Reclaim's contract accepts this proof.
#[test]
fn a_genuine_proof_from_another_website_is_rejected() {
    let s = setup();
    let json: Value = serde_json::from_str(OTHER_WEBSITE).unwrap();
    let (signature, recovery_id) = signature(&s.env, json["signature"].as_str().unwrap());
    let digest = BytesN::from_array(&s.env, &unhex(json["digest"].as_str().unwrap()));
    let verifier = s.attest.zktls_config().unwrap().verifier;
    VerifierClient::new(&s.env, &verifier).verify_proof(&digest, &signature, &recovery_id);

    let mut foreign = ours(&s.env, 0);
    foreign.observed_at = json["timestampS"].as_u64().unwrap();
    foreign.proof.owner = BytesN::from_array(&s.env, &unhex(json["owner"].as_str().unwrap()));
    foreign.proof.signature = signature;
    foreign.proof.recovery_id = recovery_id;
    assert_eq!(s.submit(&foreign), Err(AttestError::ProofRejected));
}

#[test]
fn every_pinned_text_matters() {
    // One changed character in any piece: another domain, rule or fingerprint.
    for text in 0..3 {
        for piece in 0..4 {
            let s = setup_with(|env, config| {
                let pieces = match text {
                    0 => &mut config.parameters,
                    1 => &mut config.provider,
                    _ => &mut config.context,
                };
                let old = std::string::ToString::to_string(&pieces.get_unchecked(piece));
                let new = std::format!("{old}x");
                pieces.set(piece, String::from_str(env, &new));
            });
            let real = ours(&s.env, 0);
            assert_eq!(
                s.submit(&real),
                Err(AttestError::ProofRejected),
                "{text} {piece}"
            );
        }
    }
}

#[test]
fn a_proof_counts_once() {
    let s = setup();
    let real = ours(&s.env, 0);
    assert_eq!(s.submit(&real), Ok(1));
    assert_eq!(s.submit(&real), Err(AttestError::ReadingAlreadyUsed));
}

#[test]
fn proofs_must_be_recent_and_not_from_the_future() {
    let s = setup();
    let time = |n| ours(&s.env, n).observed_at;
    let cases = [
        (0, time(0) + MAX_AGE + 1, Err(AttestError::ReadingTooOld)),
        (0, time(0) + MAX_AGE, Ok(1)),
        (1, time(1) - MAX_SKEW - 1, Err(AttestError::ReadingInFuture)),
        (1, time(1) - MAX_SKEW, Ok(2)),
    ];
    for (n, now, expected) in cases {
        assert_eq!(s.submit_at(now, &ours(&s.env, n)), expected);
    }
}

#[test]
fn out_of_range_signatures_get_a_readable_error() {
    const ORDER: &str = "fffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141";
    let s = setup();
    let real = ours(&s.env, 0);
    let bytes = real.proof.signature.to_array();
    let (r, low_s) = bytes.split_at(32);
    // The same signature written with the other valid `s`: order - s.
    let mut high_s = unhex::<32>(ORDER);
    let mut borrow = 0i32;
    for i in (0..32).rev() {
        let difference = i32::from(high_s[i]) - i32::from(low_s[i]) - borrow;
        borrow = i32::from(difference < 0);
        high_s[i] = difference.rem_euclid(256) as u8;
    }
    let order = unhex::<32>(ORDER);
    let flipped = real.proof.recovery_id ^ 1;
    let cases = [
        ("high s", r, &high_s[..], flipped),
        ("zero r", &[0; 32][..], low_s, 0),
        ("zero s", r, &[0; 32][..], 0),
        ("r is the order", &order[..], low_s, 0),
        ("recovery ID", r, low_s, 2),
    ];
    for (what, r, s_value, recovery_id) in cases {
        let mut bad = real.clone();
        let joined: [u8; 64] = [r, s_value].concat().try_into().unwrap();
        bad.proof.signature = BytesN::from_array(&s.env, &joined);
        bad.proof.recovery_id = recovery_id;
        assert_eq!(s.submit(&bad), Err(AttestError::InvalidSignature), "{what}");
    }
}

#[test]
fn bad_listing_ids_and_a_zero_price_are_rejected() {
    let s = setup();
    for bad in ["", "KB-1", "a/b", "a\"b"] {
        let mut x = ours(&s.env, 0);
        x.listing_id = String::from_str(&s.env, bad);
        assert_eq!(s.submit(&x), Err(AttestError::InvalidListingId));
    }
    let mut free = ours(&s.env, 0);
    free.price_cents = 0;
    assert_eq!(s.submit(&free), Err(AttestError::InvalidPrice));
}

#[test]
fn each_method_works_only_where_it_is_enabled() {
    let s = setup();
    let x = ours(&s.env, 0);
    s.env.ledger().set_timestamp(x.observed_at);
    assert_eq!(
        s.attest.try_submit_watcher_reading(
            &x.listing_id,
            &x.price_cents,
            &x.observed_at,
            &Vec::new(&s.env)
        ),
        Err(Ok(AttestError::MethodDisabled))
    );

    let env = Env::default();
    let keys = [[1; 32], [2; 32], [3; 32]].map(|key| BytesN::from_array(&env, &key));
    let no_zktls: Option<ZkTlsConfig> = None;
    let id = env.register(
        AttestContract,
        (
            Vec::from_array(&env, keys),
            vec![&env, Method::Watchers],
            MAX_AGE,
            MAX_SKEW,
            no_zktls,
        ),
    );
    let attest = AttestContractClient::new(&env, &id);
    let x = ours(&env, 0);
    env.ledger().set_timestamp(x.observed_at);
    assert_eq!(
        attest.try_submit_zktls_reading(&x.listing_id, &x.price_cents, &x.observed_at, &x.proof),
        Err(Ok(AttestError::MethodDisabled))
    );
}

/// Whether the constructor accepts these settings.
fn constructs(watchers: u8, methods: &[Method], zktls: bool, pieces: u32) -> bool {
    std::panic::catch_unwind(|| {
        let env = Env::default();
        let verifier = env.register(Verifier, ());
        let mut config = pinned(&env, &verifier);
        while config.context.len() > pieces {
            config.context.pop_back();
        }
        let mut keys = Vec::new(&env);
        for n in 0..watchers {
            keys.push_back(BytesN::from_array(&env, &[n; 32]));
        }
        let methods = Vec::from_slice(&env, methods);
        env.register(
            AttestContract,
            (keys, methods, MAX_AGE, MAX_SKEW, zktls.then_some(config)),
        );
    })
    .is_ok()
}

#[test]
fn the_constructor_wants_settings_for_exactly_the_enabled_methods() {
    use Method::{Watchers, ZkTls};
    assert!(constructs(0, &[ZkTls], true, 4));
    assert!(constructs(3, &[Watchers], false, 4));
    assert!(constructs(3, &[Watchers, ZkTls], true, 4));

    assert!(!constructs(0, &[ZkTls], false, 4));
    assert!(!constructs(3, &[ZkTls], true, 4));
    assert!(!constructs(3, &[Watchers], true, 4));
    assert!(!constructs(0, &[Watchers, ZkTls], true, 4));
    assert!(!constructs(0, &[ZkTls, ZkTls], true, 4));
    assert!(!constructs(0, &[ZkTls], true, 3));
}
