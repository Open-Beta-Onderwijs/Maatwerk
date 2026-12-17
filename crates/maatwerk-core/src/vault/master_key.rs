// SPDX-License-Identifier: AGPL-3.0-or-later

//! The build-time master key (KEK, ADR-0012 item 4, step 41b sub-task 3).
//!
//! `build.rs` includes this file with `#[path]`, so it uses `std` only. Rules:
//!
//! - Only a **release** build reads the key: `MAATWERK_MASTER_KEY` from the environment (CI, a
//!   repository secret), else from `.env` in the workspace root (local, gitignored). Debug and
//!   test builds never read it and use the public test key.
//! - A release build without a key fails, unless `MAATWERK_RELEASE_TEST_KEY=1` asks for the
//!   public test key (CI on fork PRs, which get no secrets and package nothing).
//! - The key is stored split in two (a mask and key XOR mask), only against `strings`.
//! - **No message here contains the key's value**, so build logs never show it.

/// The variable that holds the key: 64 hex characters (32 bytes).
pub const ENV_VAR: &str = "MAATWERK_MASTER_KEY";
/// `1`: a release build without a key uses the public test key instead of failing.
pub const TEST_KEY_ENV: &str = "MAATWERK_RELEASE_TEST_KEY";
/// The value in `.env.example`; refused as a key.
pub(crate) const PLACEHOLDER: &str = "replace-with-64-hex-characters";

/// The public test KEK of debug and test builds. Not a secret: data under it is test data, and
/// a release app refuses it.
pub(crate) const TEST_KEK: [u8; 32] = *b"maatwerk public test key, step41";

/// Parses the key: 64 hex digits (either case), surrounding whitespace and quotes ignored.
pub fn parse(value: &str) -> Result<[u8; 32], &'static str> {
    let value = unquote(value.trim());
    if value == PLACEHOLDER {
        return Err("MAATWERK_MASTER_KEY is still the .env.example placeholder");
    }
    let bad = "MAATWERK_MASTER_KEY must be 64 hex characters (32 bytes)";
    // Hex digits only: `from_str_radix` alone would accept a `+` sign.
    if value.len() != 64 || !value.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(bad);
    }
    let mut key = [0u8; 32];
    for (i, b) in key.iter_mut().enumerate() {
        *b = u8::from_str_radix(&value[2 * i..2 * i + 2], 16).map_err(|_| bad)?;
    }
    if key == TEST_KEK {
        return Err("MAATWERK_MASTER_KEY is the public test key");
    }
    Ok(key)
}

fn unquote(value: &str) -> &str {
    for q in ['"', '\''] {
        if let Some(inner) = value.strip_prefix(q).and_then(|v| v.strip_suffix(q)) {
            return inner;
        }
    }
    value
}

/// The value of `MAATWERK_MASTER_KEY=` in `.env` contents (the first such line). Blank lines
/// and `#` comments are skipped; an `export ` prefix is allowed.
pub fn from_dotenv(contents: &str) -> Option<&str> {
    contents.lines().find_map(|line| {
        let line = line.trim_start_matches('\u{feff}').trim();
        let line = line.strip_prefix("export ").unwrap_or(line);
        let (name, value) = line.split_once('=')?;
        (name.trim() == ENV_VAR).then_some(value)
    })
}

/// The key a release build embeds: `Some` from the environment (non-empty) or else `.env`,
/// `None` for the public test key when `allow_test_key`; an error otherwise.
pub fn release_key(
    env: Option<&str>,
    dotenv: Option<&str>,
    allow_test_key: bool,
) -> Result<Option<[u8; 32]>, String> {
    let env = env.filter(|v| !v.trim().is_empty());
    if let Some(value) = env {
        return parse(value)
            .map(Some)
            .map_err(|e| format!("{e} (environment)"));
    }
    if let Some(value) = dotenv.and_then(from_dotenv) {
        return parse(value).map(Some).map_err(|e| format!("{e} (.env)"));
    }
    if allow_test_key {
        return Ok(None);
    }
    Err(format!(
        "a release build needs {ENV_VAR}: set it in .env in the workspace root (see \
         .env.example) or in the environment; {TEST_KEY_ENV}=1 builds with the public test key \
         instead (never for schools)"
    ))
}

/// Splits a key into a mask and key XOR mask. The mask is fixed (reproducible builds).
pub fn split(key: &[u8; 32]) -> [[u8; 32]; 2] {
    let mut mask = [0u8; 32];
    // splitmix64 from a fixed seed: any mask works, it only has to differ from the key.
    let mut state: u64 = 0x6d61_6174_7765_726b;
    for chunk in mask.chunks_mut(8) {
        state = state.wrapping_add(0x9e37_79b9_7f4a_7c15);
        let mut z = state;
        z = (z ^ (z >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
        z = (z ^ (z >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
        chunk.copy_from_slice(&(z ^ (z >> 31)).to_le_bytes());
    }
    let mut masked = [0u8; 32];
    for (m, (k, x)) in masked.iter_mut().zip(key.iter().zip(mask.iter())) {
        *m = k ^ x;
    }
    [mask, masked]
}

/// The key back from [`split`].
pub fn join(parts: &[[u8; 32]; 2]) -> [u8; 32] {
    let mut key = [0u8; 32];
    for (k, (a, b)) in key.iter_mut().zip(parts[0].iter().zip(parts[1].iter())) {
        *k = a ^ b;
    }
    key
}
