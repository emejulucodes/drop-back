//! The digest that the store and the watchers sign.
//!
//! `sha256(XDR([domain_tag, network_id, contract_address, message]))`. The tag,
//! network and contract stop a signature being reused elsewhere.

use soroban_sdk::{xdr::ToXdr, Address, BytesN, Env, IntoVal, Symbol, Val};

pub const RECEIPT_TAG: &str = "DROPBACK_RECEIPT_V1";
pub const READING_TAG: &str = "DROPBACK_READING_V1";

/// `contract` is the contract that checks the signature.
pub fn signed_digest<M>(env: &Env, tag: &str, contract: &Address, message: M) -> BytesN<32>
where
    M: IntoVal<Env, Val>,
{
    let message: Val = message.into_val(env);
    let envelope = (
        Symbol::new(env, tag),
        env.ledger().network_id(),
        contract.clone(),
        message,
    );
    env.crypto().sha256(&envelope.to_xdr(env)).to_bytes()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::types::{Receipt, WatcherMessage};
    use ed25519_dalek::{Signer, SigningKey};
    use serde_json::Value;
    use soroban_sdk::{testutils::Ledger as _, Bytes, String};
    use std::{string::String as StdString, vec::Vec};

    // packages/shared/test/signing.test.ts checks the same file.
    const VECTORS: &str = include_str!("../../../fixtures/signing/v1.json");

    fn bytes<const N: usize>(value: &Value) -> [u8; N] {
        let text = value.as_str().unwrap();
        let decoded: Vec<u8> = text
            .as_bytes()
            .chunks(2)
            .map(|pair| u8::from_str_radix(core::str::from_utf8(pair).unwrap(), 16).unwrap())
            .collect();
        decoded.try_into().unwrap()
    }

    fn check<M: IntoVal<Env, Val>>(env: &Env, vectors: &Value, tag: &str, case: &Value, m: M) {
        let contract = Address::from_str(env, vectors["contract_id"].as_str().unwrap());
        let digest = signed_digest(env, tag, &contract, m).to_array();
        assert_eq!(digest, bytes::<32>(&case["digest"]));
        let key = SigningKey::from_bytes(&bytes(&vectors["signer_seed"]));
        assert_eq!(
            key.sign(&digest).to_bytes(),
            bytes::<64>(&case["signature"])
        );
    }

    #[test]
    fn rust_matches_the_vectors_shared_with_typescript() {
        let vectors: Value = serde_json::from_str(VECTORS).unwrap();
        let env = Env::default();
        let passphrase: StdString = vectors["network_passphrase"].as_str().unwrap().into();
        let network = env
            .crypto()
            .sha256(&Bytes::from_slice(&env, passphrase.as_bytes()));
        env.ledger().set_network_id(network.to_array());
        let text = |v: &Value| String::from_str(&env, v.as_str().unwrap());

        let receipts = vectors["receipts"].as_array().unwrap();
        assert_eq!(receipts.len(), 2);
        for case in receipts {
            let receipt = Receipt {
                order_id: BytesN::from_array(&env, &bytes(&case["order_id"])),
                owner: Address::from_str(&env, case["owner"].as_str().unwrap()),
                listing_id: text(&case["listing_id"]),
                price_paid_cents: case["price_paid_cents"].as_u64().unwrap(),
                issued_at: case["issued_at"].as_u64().unwrap(),
                expires_at: case["expires_at"].as_u64().unwrap(),
            };
            check(&env, &vectors, RECEIPT_TAG, case, receipt);
        }

        let readings = vectors["readings"].as_array().unwrap();
        assert_eq!(readings.len(), 1);
        for case in readings {
            let message = WatcherMessage {
                listing_id: text(&case["listing_id"]),
                price_cents: case["price_cents"].as_u64().unwrap(),
                observed_at: case["observed_at"].as_u64().unwrap(),
            };
            check(&env, &vectors, READING_TAG, case, message);
        }
    }
}
