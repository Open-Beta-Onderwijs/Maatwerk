// SPDX-License-Identifier: AGPL-3.0-or-later

//! `maatwerk-cli numbers` end to end: on the sealed numbers golden folder of `maatwerk-core` it
//! prints exactly the golden (review 1.0 m42: the CLI shows what the screens show).

use std::fs;
use std::path::{Path, PathBuf};
use std::process::{Command, Output};

use serde_json::{Value, json};

fn golden() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../maatwerk-core/tests/fixtures/numbers")
}

fn copy_dir(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let target = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy_dir(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), target).unwrap();
        }
    }
}

/// The golden data folder with Cijfergemiddelden "afronden, 1 decimal" (case `a1-a1`), sealed
/// as the app stores it (debug build: the test key).
fn data_folder(root: &Path) {
    copy_dir(&golden().join("data"), root);
    let settings = root.join("instellingen.json");
    let mut inst: Value = serde_json::from_str(&fs::read_to_string(&settings).unwrap()).unwrap();
    let a1 = json!({ "methode": "afronden", "decimalen": 1 });
    inst["gemiddelden"] = json!({ "r": a1, "se": a1 });
    fs::write(&settings, inst.to_string()).unwrap();
    maatwerk_core::devtools::seal_in_place(root, &maatwerk_core::vault::Kek::builtin()).unwrap();
}

fn run(data: &Path, args: &[&str]) -> Output {
    Command::new(env!("CARGO_BIN_EXE_maatwerk-cli"))
        .arg("numbers")
        .arg(data)
        .args(args)
        .output()
        .unwrap()
}

#[test]
fn prints_what_the_screens_show() {
    let dir = tempfile::tempdir().unwrap();
    let data = dir.path().join("data");
    data_folder(&data);
    let expected_dir = golden().join("expected/a1-a1");
    let mut checked = 0;
    for file in fs::read_dir(&expected_dir).unwrap() {
        let file = file.unwrap().path();
        let stem = file.file_stem().unwrap().to_string_lossy().into_owned();
        let (year, vak) = stem.split_at(9);
        let out = run(&data, &["--year", year, "--vak", &vak[1..]]);
        assert!(
            out.status.success(),
            "{}",
            String::from_utf8_lossy(&out.stderr)
        );
        let actual: Value = serde_json::from_slice(&out.stdout).unwrap();
        let expected: Value = serde_json::from_str(&fs::read_to_string(&file).unwrap()).unwrap();
        assert!(actual == expected, "{stem} differs from the golden");
        checked += 1;
    }
    assert!(checked >= 1, "golden case missing");
}

#[test]
fn the_stats_command_is_gone() {
    let dir = tempfile::tempdir().unwrap();
    let out = Command::new(env!("CARGO_BIN_EXE_maatwerk-cli"))
        .args(["stats"])
        .arg(dir.path())
        .args(["--year", "2025-2026", "--vak", "nat"])
        .output()
        .unwrap();
    assert_eq!(out.status.code(), Some(2));
}
