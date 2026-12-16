// SPDX-License-Identifier: AGPL-3.0-or-later

//! Embeds the vendored Typst packages (`assets/packages/<namespace>/<name>/<version>/...`): writes
//! `$OUT_DIR/packages.rs` with one `include_bytes!` per file, sorted by path.
//!
//! Writes `$OUT_DIR/kek.rs` with the master key of a release build (`src/vault/master_key.rs`).
//! Nothing here prints the key: only `rerun-if` lines and a warning without the value.

use std::fs;
use std::path::{Path, PathBuf};

#[allow(dead_code)]
#[path = "src/vault/master_key.rs"]
mod master_key;

fn main() {
    write_kek();
    write_packages();
}

/// Debug and test builds: `None` (public test key), without reading the key. Release builds:
/// the key from the environment or `.env`, split; a missing or bad key fails the build.
fn write_kek() {
    let out = PathBuf::from(std::env::var("OUT_DIR").expect("OUT_DIR")).join("kek.rs");
    let release = std::env::var("PROFILE").as_deref() == Ok("release");
    let value = if release {
        let dotenv_path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../.env");
        println!("cargo:rerun-if-env-changed={}", master_key::ENV_VAR);
        println!("cargo:rerun-if-env-changed={}", master_key::TEST_KEY_ENV);
        println!("cargo:rerun-if-changed={}", dotenv_path.display());
        let env = std::env::var(master_key::ENV_VAR).ok();
        #[allow(
            clippy::disallowed_methods,
            reason = "the developer's own .env, read at build time"
        )]
        let dotenv = fs::read_to_string(&dotenv_path).ok();
        let allow_test = std::env::var(master_key::TEST_KEY_ENV).as_deref() == Ok("1");
        match master_key::release_key(env.as_deref(), dotenv.as_deref(), allow_test) {
            Ok(Some(key)) => format!("Some({:?})", master_key::split(&key)),
            Ok(None) => {
                println!(
                    "cargo:warning=release build with the PUBLIC TEST KEY ({}=1): not for schools",
                    master_key::TEST_KEY_ENV
                );
                "None".to_owned()
            }
            // The message names the variable and the problem, never the value.
            Err(message) => panic!("{message}"),
        }
    } else {
        "None".to_owned()
    };
    fs::write(
        out,
        format!("pub(super) const RELEASE_KEK: Option<[[u8; 32]; 2]> = {value};\n"),
    )
    .expect("write kek.rs");
}

fn write_packages() {
    let root = Path::new(env!("CARGO_MANIFEST_DIR"))
        .join("assets")
        .join("packages");
    println!("cargo:rerun-if-changed={}", root.display());

    let mut files = Vec::new();
    walk(&root, &mut files);
    // Sorted by the key string, which the binary search in `assets` relies on.
    let mut entries: Vec<(String, PathBuf)> = files
        .into_iter()
        .map(|file| {
            let rel: Vec<String> = file
                .strip_prefix(&root)
                .expect("walked below the root")
                .components()
                .map(|c| c.as_os_str().to_str().expect("UTF-8 path").to_owned())
                .collect();
            (rel.join("/"), file)
        })
        // Only what Typst reads; READMEs stay in the repo for reference.
        .filter(|(rel, _)| !rel.ends_with("README.md"))
        .collect();
    entries.sort();

    let mut out = String::from("pub(crate) static PACKAGE_FILES: &[(&str, &[u8])] = &[\n");
    for (rel, file) in &entries {
        out.push_str(&format!(
            "    ({rel:?}, include_bytes!({:?})),\n",
            file.display().to_string()
        ));
    }
    out.push_str("];\n");

    let dest = PathBuf::from(std::env::var("OUT_DIR").expect("OUT_DIR")).join("packages.rs");
    fs::write(dest, out).expect("write packages.rs");
}

fn walk(dir: &Path, files: &mut Vec<PathBuf>) {
    for entry in fs::read_dir(dir).expect("read assets/packages") {
        let path = entry.expect("dir entry").path();
        if path.is_dir() {
            println!("cargo:rerun-if-changed={}", path.display());
            walk(&path, files);
        } else {
            files.push(path);
        }
    }
}
