//! In-memory review digests only. No file access or authentication role.
use sha2::{Digest, Sha256};

pub(super) fn sha256(input: &[u8]) -> String {
    format!("{:x}", Sha256::digest(input))
}

#[test]
fn vectors() {
    assert_eq!(
        sha256(b"abc"),
        "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"
    );
    assert_eq!(
        sha256(b"abcdbcdecdefdefgefghfghighijhijkijkljklmklmnlmnomnopnopq"),
        "248d6a61d20638b8e5c026930c3e6039a33ce45964ff2167f6ecedd419db06c1"
    );
}
