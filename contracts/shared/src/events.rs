//! One event for every state change. Amounts are in stroops.

use soroban_sdk::{contractevent, Address, BytesN, String};

use crate::types::Method;

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PoolWired {
    pub policy: Address,
    pub claim: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Contributed {
    #[topic]
    pub from: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Reserved {
    #[topic]
    pub policy_id: u64,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Released {
    #[topic]
    pub policy_id: u64,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Settled {
    #[topic]
    pub policy_id: u64,
    #[topic]
    pub to: Address,
    pub paid: i128,
    pub released: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Withdrawn {
    #[topic]
    pub to: Address,
    pub amount: i128,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PolicyWired {
    pub claim: Address,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PolicyCreated {
    #[topic]
    pub policy_id: u64,
    #[topic]
    pub owner: Address,
    pub order_id: BytesN<32>,
    pub listing_id: String,
    pub price_paid_cents: u64,
    pub cap_cents: u64,
    pub expires_at: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PolicyPaid {
    #[topic]
    pub policy_id: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct PolicyExpired {
    #[topic]
    pub policy_id: u64,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ReadingAccepted {
    #[topic]
    pub listing_id: String,
    #[topic]
    pub reading_id: u64,
    pub price_cents: u64,
    pub observed_at: u64,
    pub method: Method,
}

#[contractevent]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct ClaimPaid {
    #[topic]
    pub policy_id: u64,
    #[topic]
    pub owner: Address,
    pub first_reading: u64,
    pub second_reading: u64,
    pub amount: i128,
}
