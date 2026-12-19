//! Rebuilds the message that Reclaim's attestor signed, from text pinned in the
//! constructor and values this contract has checked.
//!
//! This is what makes a proof mean something. Reclaim's own contract accepts its
//! attestor's signature about any website, so nothing that decides the website,
//! the price or the time may come from the caller as text. AGENTS.md section 6
//! gives the format; `fixtures/reclaim` holds real proofs that it must match.

use dropback_shared::types::{ZkTlsConfig, ZkTlsProof};
use soroban_sdk::{Bytes, BytesN, Env, String, Vec};

/// Each pinned text has three gaps.
const PIECES: u32 = 4;
/// Reclaim writes this epoch into every enclave proof.
const EPOCH: &[u8] = b"1";
const HEX: &[u8; 16] = b"0123456789abcdef";

/// The order of the secp256k1 group, and half of it rounded down.
const ORDER: [u8; 32] = [
    0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xfe,
    0xba, 0xae, 0xdc, 0xe6, 0xaf, 0x48, 0xa0, 0x3b, 0xbf, 0xd2, 0x5e, 0x8c, 0xd0, 0x36, 0x41, 0x41,
];
const HALF_ORDER: [u8; 32] = [
    0x7f, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff, 0xff,
    0x5d, 0x57, 0x6e, 0x73, 0x57, 0xa4, 0x50, 0x1d, 0xdf, 0xe9, 0x2f, 0x46, 0x68, 0x1b, 0x20, 0xa0,
];

pub fn is_complete(config: &ZkTlsConfig) -> bool {
    [&config.parameters, &config.provider, &config.context]
        .iter()
        .all(|text| text.len() == PIECES)
}

/// Whether the signature's numbers are in range. The host stops the whole
/// transaction on a high `s`, so this gives a readable error instead.
pub fn is_well_formed(proof: &ZkTlsProof) -> bool {
    let signature = proof.signature.to_array();
    let (r, s) = signature.split_at(32);
    let zero = [0u8; 32];
    r > &zero[..]
        && r < &ORDER[..]
        && s > &zero[..]
        && s <= &HALF_ORDER[..]
        && proof.recovery_id <= 1
}

/// The digest that the attestor signs for exactly this reading.
pub fn digest(
    env: &Env,
    config: &ZkTlsConfig,
    listing_id: &String,
    price_cents: u64,
    observed_at: u64,
    proof: &ZkTlsProof,
) -> BytesN<32> {
    let listing = Bytes::from(listing_id);
    let same = [&listing, &listing, &listing];
    let provider_hash = keccak_hex(env, &fill(env, &config.provider, same));

    let mut claim = Bytes::from_slice(env, b"http\n");
    claim.append(&fill(env, &config.parameters, same));
    claim.push_back(b'\n');
    claim.append(&fill(
        env,
        &config.context,
        [
            &decimal(env, price_cents),
            &provider_hash,
            &uuid(env, &proof.session_id),
        ],
    ));

    let mut sign_data = Bytes::from_slice(env, b"0x");
    sign_data.append(&keccak_hex(env, &claim));
    sign_data.extend_from_slice(b"\n0x");
    sign_data.append(&hex(env, &proof.owner.to_array()));
    sign_data.push_back(b'\n');
    sign_data.append(&decimal(env, observed_at));
    sign_data.push_back(b'\n');
    sign_data.extend_from_slice(EPOCH);

    let mut message = Bytes::from_slice(env, b"\x19Ethereum Signed Message:\n");
    message.append(&decimal(env, u64::from(sign_data.len())));
    message.append(&sign_data);
    env.crypto().keccak256(&message).to_bytes()
}

/// Joins the pinned pieces with one value in each gap.
fn fill(env: &Env, pieces: &Vec<String>, values: [&Bytes; 3]) -> Bytes {
    let mut text = Bytes::new(env);
    let mut values = values.into_iter();
    for piece in pieces.iter() {
        text.append(&Bytes::from(piece));
        if let Some(value) = values.next() {
            text.append(value);
        }
    }
    text
}

fn keccak_hex(env: &Env, data: &Bytes) -> Bytes {
    hex(env, &env.crypto().keccak256(data).to_array())
}

fn hex(env: &Env, bytes: &[u8]) -> Bytes {
    let mut text = Bytes::new(env);
    for byte in bytes {
        text.extend_from_array(&hex_pair(*byte));
    }
    text
}

fn hex_pair(byte: u8) -> [u8; 2] {
    [HEX[usize::from(byte >> 4)], HEX[usize::from(byte & 0x0f)]]
}

/// `8ab7e4e4-4723-4f81-ba3d-720102f5ef36`. Taking the ID as 16 bytes leaves the
/// caller no way to put other text into the message.
fn uuid(env: &Env, id: &BytesN<16>) -> Bytes {
    let mut text = Bytes::new(env);
    for (i, byte) in id.to_array().iter().enumerate() {
        if matches!(i, 4 | 6 | 8 | 10) {
            text.push_back(b'-');
        }
        text.extend_from_array(&hex_pair(*byte));
    }
    text
}

// The only arithmetic is division and remainder by 10, which cannot fail.
#[allow(clippy::arithmetic_side_effects)]
fn decimal(env: &Env, mut value: u64) -> Bytes {
    let mut digits = [0u8; 20]; // u64::MAX has 20 digits
    let mut first = digits.len();
    for (i, digit) in digits.iter_mut().enumerate().rev() {
        *digit = b'0' + (value % 10) as u8;
        first = i;
        value /= 10;
        if value == 0 {
            break;
        }
    }
    Bytes::from_slice(env, &digits[first..])
}
