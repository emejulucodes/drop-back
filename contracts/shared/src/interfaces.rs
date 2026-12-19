//! Function signatures of the four contracts, with a generated client for each.
//!
//! Constructors are not part of these traits because other contracts never call
//! them; `docs/interfaces.md` lists their arguments.

use soroban_sdk::{contractclient, Address, BytesN, Env, String, Vec};

use crate::errors::{AttestError, ClaimError, PolicyError, PoolError};
use crate::types::{
    AttestConfig, ClaimConfig, Exposure, Policy, PolicyConfig, PoolConfig, Reading, Receipt,
    WatcherSignature, ZkTlsConfig, ZkTlsProof,
};

#[contractclient(name = "PoolClient")]
pub trait PoolInterface {
    fn wire(env: Env, policy: Address, claim: Address) -> Result<(), PoolError>;
    fn contribute(env: Env, from: Address, amount: i128) -> Result<(), PoolError>;
    fn reserve(env: Env, policy_id: u64, amount: i128) -> Result<(), PoolError>;
    fn release(env: Env, policy_id: u64) -> Result<(), PoolError>;
    fn settle(env: Env, policy_id: u64, to: Address, amount: i128) -> Result<(), PoolError>;
    fn withdraw_free(env: Env, to: Address, amount: i128) -> Result<(), PoolError>;
    fn exposure(env: Env) -> Result<Exposure, PoolError>;
    fn config(env: Env) -> PoolConfig;
}

#[contractclient(name = "PolicyClient")]
pub trait PolicyInterface {
    fn wire(env: Env, claim: Address) -> Result<(), PolicyError>;
    fn create_policy(
        env: Env,
        receipt: Receipt,
        store_signature: BytesN<64>,
    ) -> Result<u64, PolicyError>;
    fn get_policy(env: Env, id: u64) -> Result<Policy, PolicyError>;
    fn mark_paid(env: Env, id: u64) -> Result<(), PolicyError>;
    fn expire(env: Env, id: u64) -> Result<(), PolicyError>;
    fn config(env: Env) -> PolicyConfig;
}

#[contractclient(name = "AttestClient")]
pub trait AttestInterface {
    fn submit_watcher_reading(
        env: Env,
        listing_id: String,
        price_cents: u64,
        observed_at: u64,
        signatures: Vec<WatcherSignature>,
    ) -> Result<u64, AttestError>;
    fn submit_zktls_reading(
        env: Env,
        listing_id: String,
        price_cents: u64,
        observed_at: u64,
        proof: ZkTlsProof,
    ) -> Result<u64, AttestError>;
    fn get_reading(env: Env, id: u64) -> Result<Reading, AttestError>;
    fn readings_for(env: Env, listing_id: String) -> Vec<Reading>;
    fn config(env: Env) -> AttestConfig;
    /// `None` if `ZkTls` is not enabled.
    fn zktls_config(env: Env) -> Option<ZkTlsConfig>;
}

#[contractclient(name = "ClaimClient")]
pub trait ClaimInterface {
    fn claim(
        env: Env,
        policy_id: u64,
        first_reading: u64,
        second_reading: u64,
    ) -> Result<i128, ClaimError>;
    fn config(env: Env) -> ClaimConfig;
}

/// Reclaim's verifier. It checks only that its attestor signed the digest; it
/// knows nothing about the website, the price, the time or reuse.
#[contractclient(name = "ReclaimClient")]
pub trait ReclaimInterface {
    fn verify_proof(env: Env, message_digest: BytesN<32>, signature: BytesN<64>, recovery_id: u32);
}
