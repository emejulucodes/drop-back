//! Listing IDs match `[a-z0-9-]{1,40}`, because they go into a URL.

use soroban_sdk::String;

const MAX_LEN: usize = 40;

pub fn is_valid_listing_id(id: &String) -> bool {
    let mut buffer = [0u8; MAX_LEN];
    let Some(bytes) = buffer.get_mut(..id.len() as usize) else {
        return false;
    };
    id.copy_into_slice(bytes);
    !bytes.is_empty()
        && bytes
            .iter()
            .all(|b| matches!(b, b'a'..=b'z' | b'0'..=b'9' | b'-'))
}
