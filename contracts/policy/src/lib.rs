//! DropBack `policy` contract: turns a store-signed receipt into a protected
//! purchase and reserves its largest possible payout from `pool`.
//!
//! The price paid is accepted only from a receipt signed by the store. Without
//! that, a shopper could claim to have paid any price.
#![no_std]

use dropback_shared::{
    errors::PolicyError,
    events::{PolicyCreated, PolicyExpired, PolicyPaid, PolicyWired},
    interfaces::{PolicyInterface, PoolClient},
    listing::is_valid_listing_id,
    money::cents_to_stroops,
    signing::{signed_digest, RECEIPT_TAG},
    ttl,
    types::{Policy, PolicyConfig, PolicyStatus, Receipt},
};
use soroban_sdk::{contract, contractimpl, contracttype, panic_with_error, Address, BytesN, Env};

const BPS: u32 = 10_000;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    /// ID of the newest policy. IDs start at 1 and are never reused.
    LastId,
    Policy(u64),
    UsedOrder(BytesN<32>),
}

#[contract]
pub struct PolicyContract;

#[contractimpl]
impl PolicyContract {
    pub fn __constructor(
        env: Env,
        admin: Address,
        pool: Address,
        store_key: BytesN<32>,
        window_secs: u64,
        claim_grace_secs: u64,
        cap_bps: u32,
    ) {
        if window_secs == 0 || cap_bps == 0 || cap_bps > BPS {
            panic_with_error!(&env, PolicyError::InvalidConfig);
        }
        let config = PolicyConfig {
            admin,
            pool,
            store_key,
            window_secs,
            claim_grace_secs,
            cap_bps,
            claim: None,
        };
        env.storage().instance().set(&DataKey::Config, &config);
    }
}

#[contractimpl]
impl PolicyInterface for PolicyContract {
    fn wire(env: Env, claim: Address) -> Result<(), PolicyError> {
        let mut config = load_config(&env);
        config.admin.require_auth();
        if config.claim.is_some() {
            return Err(PolicyError::AlreadyWired);
        }
        config.claim = Some(claim.clone());
        env.storage().instance().set(&DataKey::Config, &config);
        PolicyWired { claim }.publish(&env);
        Ok(())
    }

    fn create_policy(
        env: Env,
        receipt: Receipt,
        store_signature: BytesN<64>,
    ) -> Result<u64, PolicyError> {
        receipt.owner.require_auth();
        let config = load_config(&env);
        if !is_valid_listing_id(&receipt.listing_id) {
            return Err(PolicyError::InvalidListingId);
        }
        let now = env.ledger().timestamp();
        if now > receipt.expires_at {
            return Err(PolicyError::ReceiptExpired);
        }
        verify_store_signature(&env, &config.store_key, &receipt, &store_signature);

        let order = DataKey::UsedOrder(receipt.order_id.clone());
        if env.storage().persistent().has(&order) {
            return Err(PolicyError::OrderAlreadyUsed);
        }
        let cap_cents =
            cap_cents(receipt.price_paid_cents, config.cap_bps).ok_or(PolicyError::Overflow)?;
        // A cap of zero could never pay anything.
        if cap_cents == 0 {
            return Err(PolicyError::InvalidPrice);
        }
        let id = next_id(&env)?;
        let expires_at = now
            .checked_add(config.window_secs)
            .ok_or(PolicyError::Overflow)?;
        let policy = Policy {
            id,
            owner: receipt.owner,
            listing_id: receipt.listing_id,
            price_paid_cents: receipt.price_paid_cents,
            cap_cents,
            created_at: now,
            expires_at,
            status: PolicyStatus::Active,
        };
        store(&env, &order, &true);
        store(&env, &DataKey::Policy(id), &policy);
        env.storage().instance().set(&DataKey::LastId, &id);

        // If the pool is full this fails and undoes everything above, so the
        // order can be used again later.
        PoolClient::new(&env, &config.pool).reserve(&id, &cents_to_stroops(cap_cents));

        PolicyCreated {
            policy_id: id,
            owner: policy.owner,
            order_id: receipt.order_id,
            listing_id: policy.listing_id,
            price_paid_cents: policy.price_paid_cents,
            cap_cents,
            expires_at,
        }
        .publish(&env);
        Ok(id)
    }

    fn get_policy(env: Env, id: u64) -> Result<Policy, PolicyError> {
        load_policy(&env, id)
    }

    fn mark_paid(env: Env, id: u64) -> Result<(), PolicyError> {
        load_config(&env)
            .claim
            .ok_or(PolicyError::NotWired)?
            .require_auth();
        close(&env, load_policy(&env, id)?, PolicyStatus::Paid)?;
        PolicyPaid { policy_id: id }.publish(&env);
        Ok(())
    }

    fn expire(env: Env, id: u64) -> Result<(), PolicyError> {
        let config = load_config(&env);
        let policy = load_policy(&env, id)?;
        let last_claim_time = policy
            .expires_at
            .checked_add(config.claim_grace_secs)
            .ok_or(PolicyError::Overflow)?;
        if policy.status == PolicyStatus::Active && env.ledger().timestamp() <= last_claim_time {
            return Err(PolicyError::TooEarlyToExpire);
        }
        close(&env, policy, PolicyStatus::Expired)?;
        PoolClient::new(&env, &config.pool).release(&id);
        PolicyExpired { policy_id: id }.publish(&env);
        Ok(())
    }

    fn config(env: Env) -> PolicyConfig {
        load_config(&env)
    }
}

/// Aborts the transaction if the signature is wrong; Soroban offers no way to
/// return a typed error instead.
fn verify_store_signature(
    env: &Env,
    store_key: &BytesN<32>,
    receipt: &Receipt,
    signature: &BytesN<64>,
) {
    let contract = env.current_contract_address();
    let digest = signed_digest(env, RECEIPT_TAG, &contract, receipt.clone());
    env.crypto()
        .ed25519_verify(store_key, &digest.into(), signature);
}

/// Rounded down.
fn cap_cents(price_cents: u64, cap_bps: u32) -> Option<u64> {
    let cap = u128::from(price_cents)
        .checked_mul(u128::from(cap_bps))?
        .checked_div(u128::from(BPS))?;
    u64::try_from(cap).ok()
}

/// Moves an active policy to its final status. A policy closes only once.
fn close(env: &Env, mut policy: Policy, status: PolicyStatus) -> Result<(), PolicyError> {
    if policy.status != PolicyStatus::Active {
        return Err(PolicyError::NotActive);
    }
    policy.status = status;
    store(env, &DataKey::Policy(policy.id), &policy);
    Ok(())
}

fn next_id(env: &Env) -> Result<u64, PolicyError> {
    env.storage()
        .instance()
        .get(&DataKey::LastId)
        .unwrap_or(0u64)
        .checked_add(1)
        .ok_or(PolicyError::Overflow)
}

fn load_policy(env: &Env, id: u64) -> Result<Policy, PolicyError> {
    env.storage()
        .persistent()
        .get(&DataKey::Policy(id))
        .ok_or(PolicyError::PolicyNotFound)
}

fn store<V>(env: &Env, key: &DataKey, value: &V)
where
    V: soroban_sdk::IntoVal<Env, soroban_sdk::Val>,
{
    let storage = env.storage().persistent();
    storage.set(key, value);
    storage.extend_ttl(key, ttl::THRESHOLD, ttl::EXTEND_TO);
}

/// Every state-changing call loads the configuration, so this also keeps the
/// contract itself active.
fn load_config(env: &Env) -> PolicyConfig {
    let instance = env.storage().instance();
    instance.extend_ttl(ttl::THRESHOLD, ttl::EXTEND_TO);
    match instance.get(&DataKey::Config) {
        Some(config) => config,
        // The constructor always stores it.
        None => panic_with_error!(env, PolicyError::InvalidConfig),
    }
}

#[cfg(test)]
extern crate std;
#[cfg(test)]
mod test;
