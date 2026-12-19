//! How long stored data stays active.
//!
//! The product rule is at least 45 days from each write. Lifetimes are counted
//! in ledgers, not seconds, so data is extended to 60 days at today's
//! 5 seconds per ledger. That still covers 45 days if ledgers speed up to 3.75
//! seconds.

use soroban_sdk::{Env, IntoVal, Val};

pub const LEDGERS_PER_DAY: u32 = 17_280;

/// Extend when less than this is left.
pub const THRESHOLD: u32 = 59 * LEDGERS_PER_DAY;

/// Extend to this.
pub const EXTEND_TO: u32 = 60 * LEDGERS_PER_DAY;

/// Writes a value to persistent storage and extends its lifetime.
pub fn store<K, V>(env: &Env, key: &K, value: &V)
where
    K: IntoVal<Env, Val>,
    V: IntoVal<Env, Val>,
{
    let storage = env.storage().persistent();
    storage.set(key, value);
    storage.extend_ttl(key, THRESHOLD, EXTEND_TO);
}
