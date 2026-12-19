//! DropBack `claim` contract: checks two proven readings against a policy and
//! pays the shopper the difference.
//!
//! Anyone may call it, because the money can go only to the policy's owner. It
//! holds no funds and has no admin.
#![no_std]

use dropback_shared::{
    errors::ClaimError,
    events::ClaimPaid,
    interfaces::{AttestClient, ClaimInterface, PolicyClient, PoolClient},
    money::cents_to_stroops,
    ttl,
    types::{ClaimConfig, Policy, PolicyStatus, Reading},
};
use soroban_sdk::{contract, contractimpl, contracttype, panic_with_error, Address, Env};

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
}

#[contract]
pub struct ClaimContract;

#[contractimpl]
impl ClaimContract {
    pub fn __constructor(
        env: Env,
        policy: Address,
        attest: Address,
        pool: Address,
        min_gap_secs: u64,
    ) {
        // Without a gap, one reading could be used as both.
        if min_gap_secs == 0 {
            panic_with_error!(&env, ClaimError::InvalidConfig);
        }
        let config = ClaimConfig {
            policy,
            attest,
            pool,
            min_gap_secs,
        };
        env.storage().instance().set(&DataKey::Config, &config);
    }
}

#[contractimpl]
impl ClaimInterface for ClaimContract {
    fn claim(
        env: Env,
        policy_id: u64,
        first_reading: u64,
        second_reading: u64,
    ) -> Result<i128, ClaimError> {
        let config = load_config(&env);
        let policies = PolicyClient::new(&env, &config.policy);
        let readings = AttestClient::new(&env, &config.attest);

        let policy = policies.get_policy(&policy_id);
        let first = readings.get_reading(&first_reading);
        let second = readings.get_reading(&second_reading);
        let payout_cents = payout_cents(&policy, &first, &second, config.min_gap_secs)?;
        let amount = cents_to_stroops(payout_cents);

        // Close the policy before any money moves.
        policies.mark_paid(&policy_id);
        PoolClient::new(&env, &config.pool).settle(&policy_id, &policy.owner, &amount);

        ClaimPaid {
            policy_id,
            owner: policy.owner,
            first_reading,
            second_reading,
            amount,
        }
        .publish(&env);
        Ok(amount)
    }

    fn config(env: Env) -> ClaimConfig {
        load_config(&env)
    }
}

/// The five conditions of a valid claim, then the amount owed.
fn payout_cents(
    policy: &Policy,
    first: &Reading,
    second: &Reading,
    min_gap_secs: u64,
) -> Result<u64, ClaimError> {
    if policy.status != PolicyStatus::Active {
        return Err(ClaimError::PolicyNotActive);
    }
    for reading in [first, second] {
        if reading.listing_id != policy.listing_id {
            return Err(ClaimError::WrongListing);
        }
        if reading.observed_at <= policy.created_at {
            return Err(ClaimError::ReadingBeforePolicy);
        }
        if reading.observed_at > policy.expires_at {
            return Err(ClaimError::ReadingAfterExpiry);
        }
    }
    let earliest_second = first
        .observed_at
        .checked_add(min_gap_secs)
        .ok_or(ClaimError::Overflow)?;
    if second.observed_at < earliest_second {
        return Err(ClaimError::GapTooShort);
    }
    // The higher of the two prices is the cautious choice. If it is below the
    // price paid, so is the other one.
    let proven_price = first.price_cents.max(second.price_cents);
    if proven_price >= policy.price_paid_cents {
        return Err(ClaimError::PriceNotLower);
    }
    let drop = policy
        .price_paid_cents
        .checked_sub(proven_price)
        .ok_or(ClaimError::Overflow)?;
    Ok(drop.min(policy.cap_cents))
}

/// Every claim loads the configuration, so this also keeps the contract active.
fn load_config(env: &Env) -> ClaimConfig {
    let instance = env.storage().instance();
    instance.extend_ttl(ttl::THRESHOLD, ttl::EXTEND_TO);
    match instance.get(&DataKey::Config) {
        Some(config) => config,
        // The constructor always stores it.
        None => panic_with_error!(env, ClaimError::InvalidConfig),
    }
}

#[cfg(test)]
extern crate std;
#[cfg(test)]
mod test;
