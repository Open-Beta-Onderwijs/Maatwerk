// SPDX-License-Identifier: AGPL-3.0-or-later

//! `maatwerk-cli migrate --dry-run` end to end on the synthetic fixtures `tiny` and `school`
//! (still in the 1.2 format in M3.1), generated and sealed here. It never writes.

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;

/// Every file below `root` with its bytes.
fn contents(root: &Path) -> BTreeMap<PathBuf, Vec<u8>> {
    let mut out = BTreeMap::new();
    let mut todo = vec![root.to_path_buf()];
    while let Some(dir) = todo.pop() {
        for entry in fs::read_dir(dir).unwrap() {
            let path = entry.unwrap().path();
            if path.is_dir() {
                todo.push(path);
            } else {
                let bytes = fs::read(&path).unwrap();
                out.insert(path, bytes);
            }
        }
    }
    out
}

/// Exit code and output for fixture `name`; the folder is the same afterwards. `without`: score
/// folders left out before sealing (that is most of the time `school` takes).
fn dry_run(name: &str, without: &[&str]) -> (i32, String) {
    let tmp = tempfile::tempdir().unwrap();
    let data = tmp.path().join("data");
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tools/fixtures/generate.mjs");
    let node = Command::new("node")
        .arg(script)
        .arg(name)
        .arg(&data)
        .output()
        .expect("node runs");
    assert!(
        node.status.success(),
        "{}",
        String::from_utf8_lossy(&node.stderr)
    );
    for year in fs::read_dir(&data).unwrap() {
        for sectie in without {
            let dir = year.as_ref().unwrap().path().join("scores").join(sectie);
            if dir.is_dir() {
                fs::remove_dir_all(dir).unwrap();
            }
        }
    }
    maatwerk_core::devtools::seal_in_place(&data, &maatwerk_core::vault::Kek::builtin()).unwrap();
    let before = contents(&data);
    let out = Command::new(env!("CARGO_BIN_EXE_maatwerk-cli"))
        .args(["migrate", "--dry-run"])
        .arg(&data)
        .output()
        .unwrap();
    assert!(contents(&data) == before, "the dry run changed the folder");
    (
        out.status.code().unwrap(),
        String::from_utf8(out.stdout).unwrap(),
    )
}

#[track_caller]
fn has(text: &str, line: &str) {
    assert!(text.lines().any(|l| l.trim() == line), "{line}\n{text}");
}

#[test]
fn tiny_has_a_plan_without_errors() {
    let (code, text) = dry_run("tiny", &[]);
    assert_eq!(code, 0, "{text}");
    has(&text, "nat_3.json -> 1023_3.json");
    // Two havo/vwo classes: a heading of their own, no combination.
    has(&text, "2025-2026 · nat · Havo / vwo 3");
    has(
        &text,
        "nat: Havo en Vwo: niet samen (0 toetsen samen, 0 apart, 2 gemengde groepen)",
    );
    assert!(text.contains("301-H -> HV301-H"), "{text}");
}

/// Its wiskunde exams are of A, B, C and D at once: not supported (M3 decision 62), so the plan
/// has exactly those errors.
#[test]
fn school_is_refused_for_its_wiskunde_exams() {
    let (code, text) = dry_run("school", &["bio", "schk", "wi"]);
    assert_eq!(code, 1, "{text}");
    let errors: Vec<&str> = text
        .lines()
        .skip_while(|l| !l.starts_with("FOUTEN"))
        .skip(1)
        .take_while(|l| !l.is_empty())
        .collect();
    assert_eq!(errors.len(), 8, "{errors:#?}");
    assert!(
        errors
            .iter()
            .all(|e| e.contains("toets 6ABCD0") && e.contains("vakken die niet gecombineerd zijn")),
        "{errors:#?}"
    );
    // Havo and vwo share the exams of jaarlaag 6.
    has(&text, "nat: Havo & Vwo");
    has(&text, "2025-2026 · nat · Havo & vwo 6");
    has(&text, "2025-2026: 4a wi (wi)");
}
