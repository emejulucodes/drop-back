#![allow(clippy::arithmetic_side_effects)]

use dropback_shared::{errors::PoolError, types::Exposure};
use soroban_sdk::{
    testutils::{storage::Persistent as _, Address as _, MockAuth, MockAuthInvoke},
    token::{StellarAssetClient, TokenClient},
    Address, Env, IntoVal,
};

use crate::{DataKey, PoolContract, PoolContractClient};

const USDC: i128 = 10_000_000;
const DAY_LEDGERS: u32 = 17_280;

struct Setup {
    env: Env,
    pool: PoolContractClient<'static>,
    token: TokenClient<'static>,
    policy: Address,
    claim: Address,
}

/// A wired pool holding `balance`, with an 80% exposure limit. Every signature
/// is accepted, so tests of *who* may call must use `only_signed_by`.
fn setup(balance: i128) -> Setup {
    let env = Env::default();
    env.mock_all_auths();
    let admin = Address::generate(&env);
    let token = env
        .register_stellar_asset_contract_v2(Address::generate(&env))
        .address();
    let id = env.register(PoolContract, (&admin, &token, 8_000u32));
    let pool = PoolContractClient::new(&env, &id);
    let (policy, claim) = (Address::generate(&env), Address::generate(&env));
    pool.wire(&policy, &claim);
    if balance > 0 {
        let funder = Address::generate(&env);
        StellarAssetClient::new(&env, &token).mint(&funder, &balance);
        pool.contribute(&funder, &balance);
    }
    let token = TokenClient::new(&env, &token);
    Setup {
        env,
        pool,
        token,
        policy,
        claim,
    }
}

#[test]
fn contribute_moves_tokens_in() {
    let s = setup(100 * USDC);
    assert_eq!(s.token.balance(&s.pool.address), 100 * USDC);
    assert_eq!(
        s.pool.exposure(),
        Exposure {
            balance: 100 * USDC,
            reserved: 0,
            free: 100 * USDC,
            used_bps: 0
        }
    );
}

#[test]
fn empty_pool_reports_zero_exposure() {
    assert_eq!(setup(0).pool.exposure().used_bps, 0);
}

#[test]
fn amounts_must_be_positive() {
    let s = setup(100 * USDC);
    let who = Address::generate(&s.env);
    for bad in [0, -1, i128::MIN] {
        let expected = Err(Ok(PoolError::InvalidAmount));
        assert_eq!(s.pool.try_contribute(&who, &bad), expected);
        assert_eq!(s.pool.try_reserve(&1, &bad), expected);
        assert_eq!(s.pool.try_withdraw_free(&who, &bad), expected);
    }
    s.pool.reserve(&1, &USDC);
    for bad in [0, -1] {
        assert_eq!(
            s.pool.try_settle(&1, &who, &bad),
            Err(Ok(PoolError::InvalidAmount))
        );
    }
}

// Section 9, test 15 (pool half).
#[test]
fn reserve_stops_exactly_at_the_exposure_limit() {
    let s = setup(100 * USDC);
    s.pool.reserve(&1, &(80 * USDC - 1));
    assert_eq!(s.pool.try_reserve(&2, &2), Err(Ok(PoolError::PoolFull)));
    s.pool.reserve(&2, &1);
    assert_eq!(s.pool.try_reserve(&3, &1), Err(Ok(PoolError::PoolFull)));
    assert_eq!(s.pool.exposure().used_bps, 8_000);
}

#[test]
fn exposure_rounding_never_favours_the_caller() {
    // 80% of 9 stroops is 7.2, so 7 fits and 8 does not.
    let s = setup(9);
    assert_eq!(s.pool.try_reserve(&1, &8), Err(Ok(PoolError::PoolFull)));
    s.pool.reserve(&1, &7);
    // 7/9 is 77.77...%; the figure shown is rounded up.
    assert_eq!(s.pool.exposure().used_bps, 7_778);
}

#[test]
fn huge_reservation_is_a_typed_error() {
    let s = setup(100 * USDC);
    s.pool.reserve(&1, &1);
    assert_eq!(
        s.pool.try_reserve(&2, &i128::MAX),
        Err(Ok(PoolError::Overflow))
    );
}

#[test]
fn a_policy_cannot_reserve_twice() {
    let s = setup(100 * USDC);
    s.pool.reserve(&1, &USDC);
    assert_eq!(
        s.pool.try_reserve(&1, &USDC),
        Err(Ok(PoolError::AlreadyReserved))
    );
}

#[test]
fn release_frees_the_reservation_once() {
    let s = setup(100 * USDC);
    s.pool.reserve(&1, &(30 * USDC));
    s.pool.release(&1);
    assert_eq!(s.pool.exposure().reserved, 0);
    assert_eq!(
        s.pool.try_release(&1),
        Err(Ok(PoolError::ReservationNotFound))
    );
}

#[test]
fn settle_pays_and_frees_the_rest() {
    let s = setup(100 * USDC);
    let shopper = Address::generate(&s.env);
    s.pool.reserve(&1, &(30 * USDC));
    s.pool.reserve(&2, &(10 * USDC));
    s.pool.settle(&1, &shopper, &(25 * USDC));
    assert_eq!(s.token.balance(&shopper), 25 * USDC);
    let e = s.pool.exposure();
    assert_eq!((e.balance, e.reserved), (75 * USDC, 10 * USDC));
    assert_eq!(
        s.pool.try_settle(&1, &shopper, &1),
        Err(Ok(PoolError::ReservationNotFound))
    );
}

#[test]
fn settle_cannot_exceed_the_reservation() {
    let s = setup(100 * USDC);
    let shopper = Address::generate(&s.env);
    s.pool.reserve(&1, &(30 * USDC));
    assert_eq!(
        s.pool.try_settle(&1, &shopper, &(30 * USDC + 1)),
        Err(Ok(PoolError::ExceedsReservation))
    );
    assert_eq!(s.pool.exposure().reserved, 30 * USDC);
    s.pool.settle(&1, &shopper, &(30 * USDC));
    assert_eq!(s.token.balance(&shopper), 30 * USDC);
}

// Section 9, test 15: a full pool still pays policies it already holds.
#[test]
fn a_full_pool_still_settles() {
    let s = setup(100 * USDC);
    let shopper = Address::generate(&s.env);
    s.pool.reserve(&1, &(40 * USDC));
    s.pool.reserve(&2, &(40 * USDC));
    s.pool.settle(&1, &shopper, &(40 * USDC));
    s.pool.settle(&2, &shopper, &(40 * USDC));
    let e = s.pool.exposure();
    assert_eq!((e.balance, e.reserved), (20 * USDC, 0));
}

#[test]
fn withdrawal_keeps_the_exposure_limit() {
    let s = setup(100 * USDC);
    let to = Address::generate(&s.env);
    s.pool.reserve(&1, &(40 * USDC));
    // 40 reserved at 80% needs a balance of at least 50.
    assert_eq!(
        s.pool.try_withdraw_free(&to, &(50 * USDC + 1)),
        Err(Ok(PoolError::ExposureLimit))
    );
    s.pool.withdraw_free(&to, &(50 * USDC));
    assert_eq!(s.token.balance(&to), 50 * USDC);
    assert_eq!(
        s.pool.try_withdraw_free(&to, &(51 * USDC)),
        Err(Ok(PoolError::ExposureLimit))
    );
}

#[test]
fn an_unused_pool_can_be_emptied_but_not_overdrawn() {
    let s = setup(100 * USDC);
    let to = Address::generate(&s.env);
    assert_eq!(
        s.pool.try_withdraw_free(&to, &(100 * USDC + 1)),
        Err(Ok(PoolError::ExposureLimit))
    );
    s.pool.withdraw_free(&to, &(100 * USDC));
    assert_eq!(s.pool.exposure().balance, 0);
}

#[test]
fn unwired_pool_refuses_contract_calls() {
    let env = Env::default();
    env.mock_all_auths();
    let a = Address::generate(&env);
    let pool = PoolContractClient::new(&env, &env.register(PoolContract, (&a, &a, 8_000u32)));
    let expected = Err(Ok(PoolError::NotWired));
    assert_eq!(pool.try_reserve(&1, &1), expected);
    assert_eq!(pool.try_release(&1), expected);
    assert_eq!(pool.try_settle(&1, &a, &1), expected);
    assert_eq!(pool.config().policy, None);
}

#[test]
#[should_panic(expected = "Error(Contract, #102)")]
fn constructor_rejects_a_limit_above_the_whole_pool() {
    let env = Env::default();
    let a = Address::generate(&env);
    env.register(PoolContract, (&a, &a, 10_001u32));
}

// Section 9, test 16 (pool half).
#[test]
fn wire_works_once() {
    let s = setup(0);
    assert_eq!(
        s.pool.try_wire(&s.policy, &s.claim),
        Err(Ok(PoolError::AlreadyWired))
    );
}

#[test]
fn only_the_right_caller_is_accepted() {
    let s = setup(100 * USDC);
    s.pool.reserve(&1, &USDC);
    let admin = s.pool.config().admin;
    let stranger = Address::generate(&s.env);
    let everyone = [&s.policy, &s.claim, &admin, &stranger];

    for caller in everyone {
        let attempt = |function: &'static str, args: soroban_sdk::Vec<soroban_sdk::Val>| {
            s.env.mock_auths(&[MockAuth {
                address: caller,
                invoke: &MockAuthInvoke {
                    contract: &s.pool.address,
                    fn_name: function,
                    args,
                    sub_invokes: &[],
                },
            }]);
        };
        if caller != &s.policy {
            attempt("reserve", (2u64, 1i128).into_val(&s.env));
            assert!(s.pool.try_reserve(&2, &1).is_err(), "reserve");
            attempt("release", (1u64,).into_val(&s.env));
            assert!(s.pool.try_release(&1).is_err(), "release");
        }
        if caller != &s.claim {
            attempt("settle", (1u64, &stranger, 1i128).into_val(&s.env));
            assert!(s.pool.try_settle(&1, &stranger, &1).is_err(), "settle");
        }
        if caller != &admin {
            attempt("withdraw_free", (&stranger, 1i128).into_val(&s.env));
            assert!(s.pool.try_withdraw_free(&stranger, &1).is_err(), "withdraw");
        }
    }
    assert_eq!(s.pool.exposure().reserved, USDC);

    // The same technique succeeds for the right callers, so the rejections
    // above come from the caller and not from a badly built authorisation.
    let allow = |address: &Address, fn_name: &'static str, args| {
        s.env.mock_auths(&[MockAuth {
            address,
            invoke: &MockAuthInvoke {
                contract: &s.pool.address,
                fn_name,
                args,
                sub_invokes: &[],
            },
        }]);
    };
    allow(&s.policy, "reserve", (2u64, 1i128).into_val(&s.env));
    s.pool.reserve(&2, &1);
    allow(&s.policy, "release", (2u64,).into_val(&s.env));
    s.pool.release(&2);
    allow(
        &s.claim,
        "settle",
        (1u64, &stranger, 1i128).into_val(&s.env),
    );
    s.pool.settle(&1, &stranger, &1);
    allow(&admin, "withdraw_free", (&stranger, 1i128).into_val(&s.env));
    s.pool.withdraw_free(&stranger, &1);
}

#[test]
fn only_the_admin_can_wire() {
    let env = Env::default();
    let a = Address::generate(&env);
    let pool = PoolContractClient::new(&env, &env.register(PoolContract, (&a, &a, 8_000u32)));
    assert!(pool.try_wire(&a, &a).is_err());
    assert_eq!(pool.config().policy, None);
}

#[test]
fn reservations_live_at_least_45_days() {
    let s = setup(100 * USDC);
    s.pool.reserve(&1, &USDC);
    let ttl = s.env.as_contract(&s.pool.address, || {
        s.env
            .storage()
            .persistent()
            .get_ttl(&DataKey::Reservation(1))
    });
    assert!(ttl >= 45 * DAY_LEDGERS, "{ttl}");
}
