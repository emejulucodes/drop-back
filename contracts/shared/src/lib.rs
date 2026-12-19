//! Types, errors, events and interfaces shared by the four DropBack contracts.
//!
//! This crate holds no contract logic. `docs/interfaces.md` describes the rules
//! behind each item; keep the two in step.
#![no_std]

pub mod errors;
pub mod events;
pub mod interfaces;
pub mod money;
pub mod types;
