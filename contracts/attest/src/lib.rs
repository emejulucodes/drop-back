//! DropBack `attest` contract: turns signed price observations into readings
//! that `claim` can rely on.
//!
//! Anyone may submit. What counts is the proof. Either at least two of the three
//! watchers signed exactly the same listing, price and time, or Reclaim's
//! attestor signed exactly the message that this contract rebuilds (`zktls`).
#![no_std]

mod zktls;

use dropback_shared::{
    errors::AttestError,
    events::ReadingAccepted,
    interfaces::{AttestInterface, ReclaimClient},
    listing::is_valid_listing_id,
    signing::{signed_digest, READING_TAG},
    ttl,
    types::{
        AttestConfig, Method, Reading, WatcherMessage, WatcherSignature, ZkTlsConfig, ZkTlsProof,
    },
};
use soroban_sdk::{
    contract, contractimpl, contracttype, panic_with_error, BytesN, Env, IntoVal, String,
    TryFromVal, Val, Vec,
};

const WATCHERS: u32 = 3;
const MIN_SIGNATURES: u32 = 2;
/// How many readings `readings_for` returns.
const RECENT: u32 = 20;

#[contracttype]
#[derive(Clone)]
pub enum DataKey {
    Config,
    /// Stored only if `ZkTls` is enabled.
    ZkTlsConfig,
    /// ID of the newest reading. IDs start at 1 and are never reused.
    LastId,
    Reading(u64),
    /// IDs of a listing's latest readings, newest first.
    Recent(String),
    /// Digest of an observation that has already become a reading.
    UsedDigest(BytesN<32>),
}

#[contract]
pub struct AttestContract;

#[contractimpl]
impl AttestContract {
    pub fn __constructor(
        env: Env,
        watchers: Vec<BytesN<32>>,
        methods: Vec<Method>,
        max_reading_age_secs: u64,
        max_future_skew_secs: u64,
        zktls: Option<ZkTlsConfig>,
    ) {
        // Settings for a method that is off would mislead whoever reads them.
        let watchers_ok = if methods.contains(Method::Watchers) {
            watchers.len() == WATCHERS && all_different(&watchers)
        } else {
            watchers.is_empty()
        };
        let zktls_ok = match &zktls {
            Some(settings) => methods.contains(Method::ZkTls) && zktls::is_complete(settings),
            None => !methods.contains(Method::ZkTls),
        };
        let methods_ok = !methods.is_empty() && all_different(&methods);
        if !methods_ok || !watchers_ok || !zktls_ok || max_reading_age_secs == 0 {
            panic_with_error!(&env, AttestError::InvalidConfig);
        }
        let config = AttestConfig {
            watchers,
            methods,
            max_reading_age_secs,
            max_future_skew_secs,
        };
        env.storage().instance().set(&DataKey::Config, &config);
        if let Some(settings) = zktls {
            env.storage()
                .instance()
                .set(&DataKey::ZkTlsConfig, &settings);
        }
    }
}

#[contractimpl]
impl AttestInterface for AttestContract {
    fn submit_watcher_reading(
        env: Env,
        listing_id: String,
        price_cents: u64,
        observed_at: u64,
        signatures: Vec<WatcherSignature>,
    ) -> Result<u64, AttestError> {
        let config = load_config(&env);
        if !config.methods.contains(Method::Watchers) {
            return Err(AttestError::MethodDisabled);
        }
        check_values(&env, &config, &listing_id, price_cents, observed_at)?;
        check_signers(&config.watchers, &signatures)?;

        let message = WatcherMessage {
            listing_id: listing_id.clone(),
            price_cents,
            observed_at,
        };
        let digest = signed_digest(&env, READING_TAG, &env.current_contract_address(), message);
        for signer in signatures.iter() {
            // Aborts the transaction if the signature is wrong.
            env.crypto().ed25519_verify(
                &signer.public_key,
                &digest.clone().into(),
                &signer.signature,
            );
        }
        // Reuse is judged by what was signed, not by who signed it. Otherwise
        // watchers A+B and then A+C could turn one observation into two.
        mark_used(&env, digest)?;
        save_reading(&env, listing_id, price_cents, observed_at, Method::Watchers)
    }

    fn submit_zktls_reading(
        env: Env,
        listing_id: String,
        price_cents: u64,
        observed_at: u64,
        proof: ZkTlsProof,
    ) -> Result<u64, AttestError> {
        let config = load_config(&env);
        // The constructor stores these settings only if the method is enabled.
        let Some(settings) = Self::zktls_config(env.clone()) else {
            return Err(AttestError::MethodDisabled);
        };
        check_values(&env, &config, &listing_id, price_cents, observed_at)?;
        if !zktls::is_well_formed(&proof) {
            return Err(AttestError::InvalidSignature);
        }
        let digest = zktls::digest(
            &env,
            &settings,
            &listing_id,
            price_cents,
            observed_at,
            &proof,
        );
        mark_used(&env, digest.clone())?;
        let id = save_reading(&env, listing_id, price_cents, observed_at, Method::ZkTls)?;
        // State is written before the call to another contract. An error undoes
        // all of it.
        match ReclaimClient::new(&env, &settings.verifier).try_verify_proof(
            &digest,
            &proof.signature,
            &proof.recovery_id,
        ) {
            Ok(Ok(())) => Ok(id),
            _ => Err(AttestError::ProofRejected),
        }
    }

    fn get_reading(env: Env, id: u64) -> Result<Reading, AttestError> {
        load_reading(&env, id).ok_or(AttestError::ReadingNotFound)
    }

    fn readings_for(env: Env, listing_id: String) -> Vec<Reading> {
        let mut readings = Vec::new(&env);
        for id in recent_ids(&env, &DataKey::Recent(listing_id)).iter() {
            if let Some(reading) = load_reading(&env, id) {
                readings.push_back(reading);
            }
        }
        readings
    }

    fn config(env: Env) -> AttestConfig {
        load_config(&env)
    }

    fn zktls_config(env: Env) -> Option<ZkTlsConfig> {
        env.storage().instance().get(&DataKey::ZkTlsConfig)
    }
}

fn check_values(
    env: &Env,
    config: &AttestConfig,
    listing_id: &String,
    price_cents: u64,
    observed_at: u64,
) -> Result<(), AttestError> {
    if !is_valid_listing_id(listing_id) {
        return Err(AttestError::InvalidListingId);
    }
    if price_cents == 0 {
        return Err(AttestError::InvalidPrice);
    }
    check_time(env, config, observed_at)
}

/// Refuses a digest that has already become a reading.
fn mark_used(env: &Env, digest: BytesN<32>) -> Result<(), AttestError> {
    let used = DataKey::UsedDigest(digest);
    if env.storage().persistent().has(&used) {
        return Err(AttestError::ReadingAlreadyUsed);
    }
    ttl::store(env, &used, &true);
    Ok(())
}

fn check_time(env: &Env, config: &AttestConfig, observed_at: u64) -> Result<(), AttestError> {
    let now = env.ledger().timestamp();
    // One of these two differences is always zero.
    if now.saturating_sub(observed_at) > config.max_reading_age_secs {
        return Err(AttestError::ReadingTooOld);
    }
    if observed_at.saturating_sub(now) > config.max_future_skew_secs {
        return Err(AttestError::ReadingInFuture);
    }
    Ok(())
}

/// Every signer must be a known watcher, appear once, and there must be at
/// least two of them. This does not check the signatures themselves.
fn check_signers(
    watchers: &Vec<BytesN<32>>,
    signatures: &Vec<WatcherSignature>,
) -> Result<(), AttestError> {
    let mut seen = Vec::new(watchers.env());
    for signer in signatures.iter() {
        if !watchers.contains(&signer.public_key) {
            return Err(AttestError::UnknownWatcher);
        }
        if seen.contains(&signer.public_key) {
            return Err(AttestError::DuplicateWatcher);
        }
        seen.push_back(signer.public_key);
    }
    if seen.len() < MIN_SIGNATURES {
        return Err(AttestError::NotEnoughSignatures);
    }
    Ok(())
}

fn all_different<T>(items: &Vec<T>) -> bool
where
    T: IntoVal<Env, Val> + TryFromVal<Env, Val> + Clone,
{
    let mut seen = Vec::new(items.env());
    for item in items.iter() {
        if seen.contains(item.clone()) {
            return false;
        }
        seen.push_back(item);
    }
    true
}

/// Stores a proven price, adds it to its listing's recent list and returns its
/// ID. The caller must have checked the proof.
fn save_reading(
    env: &Env,
    listing_id: String,
    price_cents: u64,
    observed_at: u64,
    method: Method,
) -> Result<u64, AttestError> {
    let id = env
        .storage()
        .instance()
        .get(&DataKey::LastId)
        .unwrap_or(0u64)
        .checked_add(1)
        .ok_or(AttestError::Overflow)?;
    env.storage().instance().set(&DataKey::LastId, &id);

    let reading = Reading {
        id,
        listing_id: listing_id.clone(),
        price_cents,
        observed_at,
        method,
    };
    ttl::store(env, &DataKey::Reading(id), &reading);

    let key = DataKey::Recent(listing_id.clone());
    let mut recent = recent_ids(env, &key);
    recent.push_front(id);
    if recent.len() > RECENT {
        recent.pop_back();
    }
    ttl::store(env, &key, &recent);

    ReadingAccepted {
        listing_id,
        reading_id: id,
        price_cents,
        observed_at,
        method,
    }
    .publish(env);
    Ok(id)
}

fn recent_ids(env: &Env, key: &DataKey) -> Vec<u64> {
    env.storage()
        .persistent()
        .get(key)
        .unwrap_or_else(|| Vec::new(env))
}

fn load_reading(env: &Env, id: u64) -> Option<Reading> {
    env.storage().persistent().get(&DataKey::Reading(id))
}

/// Every submission loads the configuration, so this also keeps the contract
/// itself active.
fn load_config(env: &Env) -> AttestConfig {
    let instance = env.storage().instance();
    instance.extend_ttl(ttl::THRESHOLD, ttl::EXTEND_TO);
    match instance.get(&DataKey::Config) {
        Some(config) => config,
        // The constructor always stores it.
        None => panic_with_error!(env, AttestError::InvalidConfig),
    }
}

#[cfg(test)]
extern crate std;
#[cfg(test)]
mod test;
#[cfg(test)]
mod zktls_test;
