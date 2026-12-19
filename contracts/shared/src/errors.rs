//! Error codes. Each contract has its own range, so a code seen in a failed
//! transaction identifies the contract that raised it.

use soroban_sdk::contracterror;

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum PoolError {
    AlreadyWired = 100,
    NotWired = 101,
    InvalidConfig = 102,
    InvalidAmount = 103,
    PoolFull = 104,
    AlreadyReserved = 105,
    ReservationNotFound = 106,
    ExceedsReservation = 107,
    ExposureLimit = 108,
    Overflow = 109,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum PolicyError {
    AlreadyWired = 200,
    NotWired = 201,
    InvalidConfig = 202,
    InvalidListingId = 203,
    InvalidPrice = 204,
    ReceiptExpired = 205,
    OrderAlreadyUsed = 206,
    PolicyNotFound = 207,
    NotActive = 208,
    TooEarlyToExpire = 209,
    Overflow = 210,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum AttestError {
    InvalidConfig = 300,
    MethodDisabled = 301,
    InvalidListingId = 302,
    InvalidPrice = 303,
    ReadingTooOld = 304,
    ReadingInFuture = 305,
    ReadingAlreadyUsed = 306,
    UnknownWatcher = 307,
    DuplicateWatcher = 308,
    NotEnoughSignatures = 309,
    ReadingNotFound = 310,
    Overflow = 311,
    /// The signature is malformed.
    InvalidSignature = 312,
    /// Reclaim's attestor did not sign exactly this reading.
    ProofRejected = 313,
}

#[contracterror]
#[derive(Clone, Copy, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum ClaimError {
    InvalidConfig = 400,
    PolicyNotActive = 401,
    WrongListing = 402,
    ReadingBeforePolicy = 403,
    ReadingAfterExpiry = 404,
    GapTooShort = 405,
    PriceNotLower = 406,
    Overflow = 407,
}
