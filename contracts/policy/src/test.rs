#![allow(clippy::arithmetic_side_effects)]

use dropback_pool::{PoolContract, PoolContractClient};
use dropback_shared::{
    errors::{PolicyError, PoolError},
    signing::{signed_digest, RECEIPT_TAG},
    types::{PolicyStatus, Receipt},
};
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{
    testutils::{storage::Persistent as _, Address as _, Ledger as _, MockAuth, MockAuthInvoke},
    token::StellarAssetClient,
    Address, BytesN, Env, IntoVal, String,
};

use crate::{DataKey, PolicyContract, PolicyContractClient};

const USDC: i128 = 10_000_000;
const NOW: u64 = 1_800_000_000;
const WINDOW: u64 = 2_592_000;
const GRACE: u64 = 120;
const DAY_LEDGERS: u32 = 17_280;

struct Setup {
    env: Env,
    policy: PolicyContractClient<'static>,
    pool: PoolContractClient<'static>,
    store: SigningKey,
    claim: Address,
}

fn setup(pool_balance: i128) -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(NOW);
    let admin = Address::generate(&env);
    let token = env
        .register_stellar_asset_contract_v2(Address::generate(&env))
        .address();
    let pool = PoolContractClient::new(
        &env,
        &env.register(PoolContract, (&admin, &token, 8_000u32)),
    );
    let store = SigningKey::from_bytes(&[7; 32]);
    let store_key = BytesN::from_array(&env, &store.verifying_key().to_bytes());
    let id = env.register(
        PolicyContract,
        (&admin, &pool.address, &store_key, WINDOW, GRACE, 2_500u32),
    );
    let policy = PolicyContractClient::new(&env, &id);
    let claim = Address::generate(&env);
    pool.wire(&id, &claim);
    policy.wire(&claim);
    if pool_balance > 0 {
        let funder = Address::generate(&env);
        StellarAssetClient::new(&env, &token).mint(&funder, &pool_balance);
        pool.contribute(&funder, &pool_balance);
    }
    Setup {
        env,
        policy,
        pool,
        store,
        claim,
    }
}

impl Setup {
    /// A $120.00 purchase.
    fn receipt(&self, order: u8) -> Receipt {
        Receipt {
            order_id: BytesN::from_array(&self.env, &[order; 32]),
            owner: Address::generate(&self.env),
            listing_id: String::from_str(&self.env, "kb-7f3a"),
            price_paid_cents: 12_000,
            issued_at: NOW,
            expires_at: NOW + 600,
        }
    }

    fn sign_for(&self, contract: &Address, receipt: &Receipt) -> BytesN<64> {
        let digest = signed_digest(&self.env, RECEIPT_TAG, contract, receipt.clone());
        BytesN::from_array(&self.env, &self.store.sign(&digest.to_array()).to_bytes())
    }

    fn sign(&self, receipt: &Receipt) -> BytesN<64> {
        self.sign_for(&self.policy.address, receipt)
    }

    fn assert_nothing_created(&self) {
        assert_eq!(
            self.policy.try_get_policy(&1),
            Err(Ok(PolicyError::PolicyNotFound))
        );
        assert_eq!(self.pool.exposure().reserved, 0);
    }
}

#[test]
fn a_signed_receipt_creates_a_policy_and_reserves_the_cap() {
    let s = setup(100 * USDC);
    let r = s.receipt(1);
    let id = s.policy.create_policy(&r, &s.sign(&r));
    let p = s.policy.get_policy(&id);
    assert_eq!(id, 1);
    assert_eq!(p.owner, r.owner);
    assert_eq!(p.listing_id, r.listing_id);
    assert_eq!((p.price_paid_cents, p.cap_cents), (12_000, 3_000));
    assert_eq!((p.created_at, p.expires_at), (NOW, NOW + WINDOW));
    assert_eq!(p.status, PolicyStatus::Active);
    assert_eq!(s.pool.exposure().reserved, 30 * USDC);

    let second = s.receipt(2);
    assert_eq!(s.policy.create_policy(&second, &s.sign(&second)), 2);
}

// Section 9, test 4.
#[test]
fn a_changed_receipt_is_rejected() {
    let s = setup(100 * USDC);
    let genuine = s.receipt(1);
    let signature = s.sign(&genuine);
    let change = |edit: &dyn Fn(&mut Receipt)| {
        let mut forged = genuine.clone();
        edit(&mut forged);
        assert!(s.policy.try_create_policy(&forged, &signature).is_err());
    };
    change(&|r| r.price_paid_cents = 100_000);
    change(&|r| r.owner = Address::generate(&s.env));
    change(&|r| r.order_id = BytesN::from_array(&s.env, &[9; 32]));
    change(&|r| r.listing_id = String::from_str(&s.env, "kb-0000"));
    change(&|r| r.issued_at += 1);
    change(&|r| r.expires_at += 1);
    s.assert_nothing_created();
    s.policy.create_policy(&genuine, &signature);
}

#[test]
fn a_receipt_signed_by_anyone_else_is_rejected() {
    let mut s = setup(100 * USDC);
    s.store = SigningKey::from_bytes(&[8; 32]);
    let r = s.receipt(1);
    assert!(s.policy.try_create_policy(&r, &s.sign(&r)).is_err());
    s.assert_nothing_created();
}

// Section 9, test 7, applied to receipts.
#[test]
fn a_signature_for_another_contract_network_or_message_type_is_rejected() {
    let s = setup(100 * USDC);
    let r = s.receipt(1);

    let other_contract = s.sign_for(&Address::generate(&s.env), &r);
    assert!(s.policy.try_create_policy(&r, &other_contract).is_err());

    let digest = signed_digest(
        &s.env,
        dropback_shared::signing::READING_TAG,
        &s.policy.address,
        r.clone(),
    );
    let other_tag = BytesN::from_array(&s.env, &s.store.sign(&digest.to_array()).to_bytes());
    assert!(s.policy.try_create_policy(&r, &other_tag).is_err());

    let here = s.env.ledger().network_id();
    s.env.ledger().set_network_id([1; 32]);
    let other_network = s.sign(&r);
    s.env.ledger().set_network_id(here.to_array());
    assert!(s.policy.try_create_policy(&r, &other_network).is_err());
    s.assert_nothing_created();
}

// Section 9, test 5.
#[test]
fn an_order_can_be_protected_only_once() {
    let s = setup(100 * USDC);
    let r = s.receipt(1);
    s.policy.create_policy(&r, &s.sign(&r));
    assert_eq!(
        s.policy.try_create_policy(&r, &s.sign(&r)),
        Err(Ok(PolicyError::OrderAlreadyUsed))
    );
    // Also when the store signs a new receipt for the same order.
    let mut again = s.receipt(1);
    again.price_paid_cents = 11_000;
    assert_eq!(
        s.policy.try_create_policy(&again, &s.sign(&again)),
        Err(Ok(PolicyError::OrderAlreadyUsed))
    );
    assert_eq!(s.pool.exposure().reserved, 30 * USDC);
}

#[test]
fn a_receipt_expires_after_its_last_second() {
    let s = setup(100 * USDC);
    let (a, b) = (s.receipt(1), s.receipt(2));
    s.env.ledger().set_timestamp(a.expires_at);
    s.policy.create_policy(&a, &s.sign(&a));
    s.env.ledger().set_timestamp(b.expires_at + 1);
    assert_eq!(
        s.policy.try_create_policy(&b, &s.sign(&b)),
        Err(Ok(PolicyError::ReceiptExpired))
    );
}

#[test]
fn listing_ids_are_validated() {
    let s = setup(100 * USDC);
    let max = "a".repeat(40);
    let too_long = "a".repeat(41);
    for bad in ["", "KB-1", "a/b", "a b", "é", too_long.as_str()] {
        let mut r = s.receipt(1);
        r.listing_id = String::from_str(&s.env, bad);
        assert_eq!(
            s.policy.try_create_policy(&r, &s.sign(&r)),
            Err(Ok(PolicyError::InvalidListingId)),
            "{bad}"
        );
    }
    let mut r = s.receipt(1);
    r.listing_id = String::from_str(&s.env, &max);
    s.policy.create_policy(&r, &s.sign(&r));
}

// Section 9, test 19.
#[test]
fn caps_round_down_and_extreme_prices_are_typed_errors() {
    let s = setup(100 * USDC);
    // 25% of 999 cents is 249.75.
    let mut r = s.receipt(1);
    r.price_paid_cents = 999;
    let id = s.policy.create_policy(&r, &s.sign(&r));
    assert_eq!(s.policy.get_policy(&id).cap_cents, 249);
    assert_eq!(s.pool.exposure().reserved, 24_900_000);

    for worthless in [0, 3] {
        let mut r = s.receipt(2);
        r.price_paid_cents = worthless;
        assert_eq!(
            s.policy.try_create_policy(&r, &s.sign(&r)),
            Err(Ok(PolicyError::InvalidPrice))
        );
    }
    let mut r = s.receipt(3);
    r.price_paid_cents = u64::MAX;
    assert!(s.policy.try_create_policy(&r, &s.sign(&r)).is_err());
    assert_eq!(s.pool.exposure().reserved, 24_900_000);
}

// Section 9, test 15: new policies are refused when the pool is full.
#[test]
fn a_full_pool_refuses_new_policies_and_keeps_the_order_usable() {
    let s = setup(37 * USDC + USDC / 2);
    let first = s.receipt(1);
    s.policy.create_policy(&first, &s.sign(&first));
    assert_eq!(s.pool.exposure().used_bps, 8_000);

    let second = s.receipt(2);
    let signature = s.sign(&second);
    let error = s.policy.try_create_policy(&second, &signature).unwrap_err();
    assert_eq!(
        error.unwrap_err(),
        soroban_sdk::InvokeError::Contract(PoolError::PoolFull as u32)
    );

    let funder = Address::generate(&s.env);
    StellarAssetClient::new(&s.env, &s.pool.config().token).mint(&funder, &(100 * USDC));
    s.pool.contribute(&funder, &(100 * USDC));
    assert_eq!(s.policy.create_policy(&second, &signature), 2);
}

#[test]
fn the_owner_must_authorise() {
    let s = setup(100 * USDC);
    let r = s.receipt(1);
    let signature = s.sign(&r);
    let stranger = Address::generate(&s.env);
    for (who, accepted) in [(&stranger, false), (&r.owner, true)] {
        s.env.mock_auths(&[MockAuth {
            address: who,
            invoke: &MockAuthInvoke {
                contract: &s.policy.address,
                fn_name: "create_policy",
                args: (&r, &signature).into_val(&s.env),
                sub_invokes: &[],
            },
        }]);
        assert_eq!(s.policy.try_create_policy(&r, &signature).is_ok(), accepted);
    }
}

// Section 9, test 14 (policy half).
#[test]
fn expiry_waits_for_the_grace_period_and_happens_once() {
    let s = setup(100 * USDC);
    let r = s.receipt(1);
    let id = s.policy.create_policy(&r, &s.sign(&r));
    s.env.ledger().set_timestamp(NOW + WINDOW + GRACE);
    assert_eq!(
        s.policy.try_expire(&id),
        Err(Ok(PolicyError::TooEarlyToExpire))
    );
    s.env.ledger().set_timestamp(NOW + WINDOW + GRACE + 1);
    s.env.mock_auths(&[]); // anyone may call
    s.policy.expire(&id);
    assert_eq!(s.policy.get_policy(&id).status, PolicyStatus::Expired);
    assert_eq!(s.pool.exposure().reserved, 0);
    assert_eq!(s.policy.try_expire(&id), Err(Ok(PolicyError::NotActive)));
    s.env.mock_all_auths();
    assert_eq!(s.policy.try_mark_paid(&id), Err(Ok(PolicyError::NotActive)));
}

#[test]
fn a_paid_policy_cannot_be_paid_or_expired_again() {
    let s = setup(100 * USDC);
    let r = s.receipt(1);
    let id = s.policy.create_policy(&r, &s.sign(&r));
    s.policy.mark_paid(&id);
    assert_eq!(s.policy.get_policy(&id).status, PolicyStatus::Paid);
    assert_eq!(s.policy.try_mark_paid(&id), Err(Ok(PolicyError::NotActive)));
    s.env.ledger().set_timestamp(NOW + WINDOW * 2);
    assert_eq!(s.policy.try_expire(&id), Err(Ok(PolicyError::NotActive)));
}

// Section 9, test 16 (policy half).
#[test]
fn only_the_claim_contract_can_mark_paid() {
    let s = setup(100 * USDC);
    let r = s.receipt(1);
    let id = s.policy.create_policy(&r, &s.sign(&r));
    let admin = s.policy.config().admin;
    for (who, accepted) in [(&r.owner, false), (&admin, false), (&s.claim, true)] {
        s.env.mock_auths(&[MockAuth {
            address: who,
            invoke: &MockAuthInvoke {
                contract: &s.policy.address,
                fn_name: "mark_paid",
                args: (id,).into_val(&s.env),
                sub_invokes: &[],
            },
        }]);
        assert_eq!(s.policy.try_mark_paid(&id).is_ok(), accepted);
    }
}

#[test]
fn wire_works_once_and_only_for_the_admin() {
    let s = setup(0);
    assert_eq!(
        s.policy.try_wire(&s.claim),
        Err(Ok(PolicyError::AlreadyWired))
    );

    let a = Address::generate(&s.env);
    let key = BytesN::from_array(&s.env, &[1; 32]);
    let fresh = PolicyContractClient::new(
        &s.env,
        &s.env
            .register(PolicyContract, (&a, &a, &key, 1u64, 1u64, 1u32)),
    );
    assert_eq!(fresh.try_mark_paid(&1), Err(Ok(PolicyError::NotWired)));
    s.env.mock_auths(&[]);
    assert!(fresh.try_wire(&a).is_err());
    assert_eq!(fresh.config().claim, None);
}

#[test]
#[should_panic(expected = "Error(Contract, #202)")]
fn constructor_rejects_a_cap_above_the_price() {
    let env = Env::default();
    let a = Address::generate(&env);
    let key = BytesN::from_array(&env, &[1; 32]);
    env.register(PolicyContract, (&a, &a, &key, 1u64, 1u64, 10_001u32));
}

#[test]
fn policies_and_used_orders_live_at_least_45_days() {
    let s = setup(100 * USDC);
    let r = s.receipt(1);
    let id = s.policy.create_policy(&r, &s.sign(&r));
    s.env.as_contract(&s.policy.address, || {
        let storage = s.env.storage().persistent();
        for key in [DataKey::Policy(id), DataKey::UsedOrder(r.order_id.clone())] {
            let ttl = storage.get_ttl(&key);
            assert!(ttl >= 45 * DAY_LEDGERS, "{ttl}");
        }
    });
}

/// Data that is not extended is archived, not deleted, and the network restores
/// it when it is needed again. So a used order never becomes usable again.
#[test]
fn an_order_stays_used_after_its_storage_lifetime() {
    let s = setup(100 * USDC);
    let mut receipt = s.receipt(1);
    receipt.expires_at = u64::MAX; // so that only the used order can stop it
    let signature = s.sign(&receipt);
    s.policy.create_policy(&receipt, &signature);
    let sequence = s.env.ledger().sequence();
    s.env
        .ledger()
        .set_sequence_number(sequence + dropback_shared::ttl::EXTEND_TO + 1);

    assert_eq!(
        s.policy.try_create_policy(&receipt, &signature),
        Err(Ok(PolicyError::OrderAlreadyUsed))
    );
    let mut fresh = s.receipt(2);
    fresh.expires_at = u64::MAX;
    assert_eq!(s.policy.create_policy(&fresh, &s.sign(&fresh)), 2);
}
