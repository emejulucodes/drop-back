//! DropBack `pool` contract: holds the USDC that pays shoppers and sets aside
//! the largest possible payout of every active policy.
//!
//! Invariant: `reserved <= balance`, always.
#![no_std]

use dropback_shared::{
    errors::PoolError,
    events::{Contributed, PoolWired, Released, Reserved, Settled, Withdrawn},
    interfaces::PoolInterface,
    ttl,
    types::{Exposure, PoolConfig},
};
use soroban_sdk::{
    contract, contractimpl, contracttype, panic_with_error, token::TokenClient, Address, Env,
};

const BPS: i128 = 10_000;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    /// Sum of all reservations, in stroops.
    TotalReserved,
    /// Stroops set aside for one policy.
    Reservation(u64),
}

#[contract]
pub struct PoolContract;

#[contractimpl]
impl PoolContract {
    pub fn __constructor(env: Env, admin: Address, token: Address, max_exposure_bps: u32) {
        if max_exposure_bps == 0 || i128::from(max_exposure_bps) > BPS {
            panic_with_error!(&env, PoolError::InvalidConfig);
        }
        let config = PoolConfig {
            admin,
            token,
            max_exposure_bps,
            policy: None,
            claim: None,
        };
        env.storage().instance().set(&DataKey::Config, &config);
        set_total_reserved(&env, 0);
    }
}

#[contractimpl]
impl PoolInterface for PoolContract {
    fn wire(env: Env, policy: Address, claim: Address) -> Result<(), PoolError> {
        let mut config = load_config(&env);
        config.admin.require_auth();
        if config.policy.is_some() {
            return Err(PoolError::AlreadyWired);
        }
        config.policy = Some(policy.clone());
        config.claim = Some(claim.clone());
        env.storage().instance().set(&DataKey::Config, &config);
        PoolWired { policy, claim }.publish(&env);
        Ok(())
    }

    fn contribute(env: Env, from: Address, amount: i128) -> Result<(), PoolError> {
        from.require_auth();
        require_positive(amount)?;
        let pool = env.current_contract_address();
        token(&env).transfer(&from, &pool, &amount);
        Contributed { from, amount }.publish(&env);
        Ok(())
    }

    fn reserve(env: Env, policy_id: u64, amount: i128) -> Result<(), PoolError> {
        let config = load_config(&env);
        config.policy.ok_or(PoolError::NotWired)?.require_auth();
        require_positive(amount)?;
        let key = DataKey::Reservation(policy_id);
        if env.storage().persistent().has(&key) {
            return Err(PoolError::AlreadyReserved);
        }
        let reserved = total_reserved(&env)
            .checked_add(amount)
            .ok_or(PoolError::Overflow)?;
        if !within_limit(reserved, balance(&env), config.max_exposure_bps)? {
            return Err(PoolError::PoolFull);
        }
        env.storage().persistent().set(&key, &amount);
        env.storage()
            .persistent()
            .extend_ttl(&key, ttl::THRESHOLD, ttl::EXTEND_TO);
        set_total_reserved(&env, reserved);
        Reserved { policy_id, amount }.publish(&env);
        Ok(())
    }

    fn release(env: Env, policy_id: u64) -> Result<(), PoolError> {
        let config = load_config(&env);
        config.policy.ok_or(PoolError::NotWired)?.require_auth();
        let amount = remove_reservation(&env, policy_id)?;
        Released { policy_id, amount }.publish(&env);
        Ok(())
    }

    fn settle(env: Env, policy_id: u64, to: Address, amount: i128) -> Result<(), PoolError> {
        let config = load_config(&env);
        config.claim.ok_or(PoolError::NotWired)?.require_auth();
        require_positive(amount)?;
        let reservation = remove_reservation(&env, policy_id)?;
        if amount > reservation {
            return Err(PoolError::ExceedsReservation);
        }
        let released = reservation.checked_sub(amount).ok_or(PoolError::Overflow)?;
        token(&env).transfer(&env.current_contract_address(), &to, &amount);
        Settled {
            policy_id,
            to,
            paid: amount,
            released,
        }
        .publish(&env);
        Ok(())
    }

    fn withdraw_free(env: Env, to: Address, amount: i128) -> Result<(), PoolError> {
        let config = load_config(&env);
        config.admin.require_auth();
        require_positive(amount)?;
        let remaining = balance(&env)
            .checked_sub(amount)
            .ok_or(PoolError::Overflow)?;
        if remaining < 0 || !within_limit(total_reserved(&env), remaining, config.max_exposure_bps)?
        {
            return Err(PoolError::ExposureLimit);
        }
        token(&env).transfer(&env.current_contract_address(), &to, &amount);
        Withdrawn { to, amount }.publish(&env);
        Ok(())
    }

    fn exposure(env: Env) -> Result<Exposure, PoolError> {
        let balance = balance(&env);
        let reserved = total_reserved(&env);
        Ok(Exposure {
            balance,
            reserved,
            free: balance.checked_sub(reserved).ok_or(PoolError::Overflow)?,
            used_bps: used_bps(reserved, balance).ok_or(PoolError::Overflow)?,
        })
    }

    fn config(env: Env) -> PoolConfig {
        load_config(&env)
    }
}

/// `reserved / balance <= max_bps / 10_000`, multiplied out to avoid rounding.
fn within_limit(reserved: i128, balance: i128, max_bps: u32) -> Result<bool, PoolError> {
    let used = reserved.checked_mul(BPS).ok_or(PoolError::Overflow)?;
    let allowed = balance
        .checked_mul(i128::from(max_bps))
        .ok_or(PoolError::Overflow)?;
    Ok(used <= allowed)
}

/// Rounded up, so the pool never looks emptier than it is.
fn used_bps(reserved: i128, balance: i128) -> Option<u32> {
    if balance == 0 {
        return Some(0);
    }
    let rounding = balance.checked_sub(1)?;
    let used = reserved
        .checked_mul(BPS)?
        .checked_add(rounding)?
        .checked_div(balance)?;
    u32::try_from(used).ok()
}

fn require_positive(amount: i128) -> Result<(), PoolError> {
    if amount > 0 {
        Ok(())
    } else {
        Err(PoolError::InvalidAmount)
    }
}

/// Deletes one reservation, lowers the total and returns the amount freed.
fn remove_reservation(env: &Env, policy_id: u64) -> Result<i128, PoolError> {
    let key = DataKey::Reservation(policy_id);
    let amount: i128 = env
        .storage()
        .persistent()
        .get(&key)
        .ok_or(PoolError::ReservationNotFound)?;
    let reserved = total_reserved(env)
        .checked_sub(amount)
        .ok_or(PoolError::Overflow)?;
    env.storage().persistent().remove(&key);
    set_total_reserved(env, reserved);
    Ok(amount)
}

/// Every contract call loads the configuration, so this also keeps the contract
/// itself active.
fn load_config(env: &Env) -> PoolConfig {
    let instance = env.storage().instance();
    instance.extend_ttl(ttl::THRESHOLD, ttl::EXTEND_TO);
    match instance.get(&DataKey::Config) {
        Some(config) => config,
        // The constructor always stores it.
        None => panic_with_error!(env, PoolError::InvalidConfig),
    }
}

fn total_reserved(env: &Env) -> i128 {
    env.storage()
        .instance()
        .get(&DataKey::TotalReserved)
        .unwrap_or(0)
}

fn set_total_reserved(env: &Env, amount: i128) {
    env.storage()
        .instance()
        .set(&DataKey::TotalReserved, &amount);
}

fn token(env: &Env) -> TokenClient<'_> {
    TokenClient::new(env, &load_config(env).token)
}

fn balance(env: &Env) -> i128 {
    token(env).balance(&env.current_contract_address())
}

#[cfg(test)]
extern crate std;
#[cfg(test)]
mod test;
