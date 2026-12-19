//! DropBack `claim` contract. Empty scaffold: no functions are implemented yet.
#![no_std]

use soroban_sdk::{contract, contractimpl};

#[contract]
pub struct ClaimContract;

#[contractimpl]
impl ClaimContract {}

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::Env;

    #[test]
    fn registers() {
        let env = Env::default();
        let id = env.register(ClaimContract, ());
        assert!(id.exists());
    }
}
