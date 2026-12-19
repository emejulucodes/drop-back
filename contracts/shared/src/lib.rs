//! Types, errors, events and interfaces shared by the four DropBack contracts.
//!
//! It also holds the few helpers that more than one contract needs: money
//! conversion, listing ID validation, the signed digest and storage lifetimes.
//! `docs/interfaces.md` describes the rules; keep the two in step.
#![no_std]

pub mod errors;
pub mod events;
pub mod interfaces;
pub mod listing;
pub mod money;
pub mod signing;
pub mod ttl;
pub mod types;

#[cfg(test)]
extern crate std;
