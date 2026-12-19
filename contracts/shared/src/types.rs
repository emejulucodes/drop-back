//! Data stored by, and passed between, the contracts.

use soroban_sdk::{contracttype, Address, BytesN, String, Vec};

/// What the store signs to confirm a purchase.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt {
    pub order_id: BytesN<32>,
    pub owner: Address,
    pub listing_id: String,
    pub price_paid_cents: u64,
    pub issued_at: u64,
    /// 10 minutes after issue.
    pub expires_at: u64,
}

#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum PolicyStatus {
    Active = 0,
    Paid = 1,
    Expired = 2,
}

/// One protected purchase.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Policy {
    pub id: u64,
    pub owner: Address,
    pub listing_id: String,
    pub price_paid_cents: u64,
    pub cap_cents: u64,
    pub created_at: u64,
    pub expires_at: u64,
    pub status: PolicyStatus,
}

/// How a price reading was proven.
#[contracttype]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Method {
    Watchers = 0,
    ZkTls = 1,
}

/// A price that `attest` has accepted as proven.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Reading {
    pub id: u64,
    pub listing_id: String,
    pub price_cents: u64,
    pub observed_at: u64,
    pub method: Method,
}

/// The message each watcher signs.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WatcherMessage {
    pub listing_id: String,
    pub price_cents: u64,
    pub observed_at: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct WatcherSignature {
    pub public_key: BytesN<32>,
    pub signature: BytesN<64>,
}

/// Amounts are in stroops.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Exposure {
    pub balance: i128,
    pub reserved: i128,
    pub free: i128,
    /// Share of the balance that is reserved, in basis points.
    pub used_bps: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PoolConfig {
    pub admin: Address,
    pub token: Address,
    pub max_exposure_bps: u32,
    /// `None` until `wire` is called.
    pub policy: Option<Address>,
    /// `None` until `wire` is called.
    pub claim: Option<Address>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PolicyConfig {
    pub admin: Address,
    pub pool: Address,
    pub store_key: BytesN<32>,
    pub window_secs: u64,
    pub claim_grace_secs: u64,
    pub cap_bps: u32,
    /// `None` until `wire` is called.
    pub claim: Option<Address>,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AttestConfig {
    pub watchers: Vec<BytesN<32>>,
    pub methods: Vec<Method>,
    pub max_reading_age_secs: u64,
    pub max_future_skew_secs: u64,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClaimConfig {
    pub policy: Address,
    pub attest: Address,
    pub pool: Address,
    pub min_gap_secs: u64,
}
