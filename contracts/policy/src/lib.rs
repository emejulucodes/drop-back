//! DropBack `policy` contract. Empty scaffold: no functions are implemented yet.
#![no_std]

use soroban_sdk::{contract, contractimpl};

#[contract]
pub struct PolicyContract;

#[contractimpl]
impl PolicyContract {}

#[cfg(test)]
mod tests {
    use super::*;
    use soroban_sdk::Env;

    #[test]
    fn registers() {
        let env = Env::default();
        let id = env.register(PolicyContract, ());
        assert!(id.exists());
    }
}
