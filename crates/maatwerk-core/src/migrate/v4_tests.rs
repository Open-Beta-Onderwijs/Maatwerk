// SPDX-License-Identifier: AGPL-3.0-or-later

//! The v3 -> v4 step (encrypted storage, step 41b sub-task 5) on the synthetic v3 golden folder
//! `tests/fixtures/migrate/v3` and on the v2 fixture (both steps in one run). No real data.

use std::collections::BTreeMap;
use std::fs;
use std::io::Write as _;
use std::path::{Path, PathBuf};

use serde_json::{Value, json};
use tempfile::TempDir;
use time::OffsetDateTime;

use super::*;
use crate::paths::RelPath;
use crate::storage::{Codec, Storage, encrypts};

fn fixtures() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/migrate")
}

/// 2026-11-28 09:30 UTC.
fn now() -> OffsetDateTime {
    OffsetDateTime::from_unix_timestamp(1_795_772_000).unwrap()
}

struct Rig {
    tmp: TempDir,
    data: PathBuf,
    backups: PathBuf,
}

fn rig(name: &str) -> Rig {
    let tmp = TempDir::new().unwrap();
    let data = tmp.path().join("shared/data");
    copy_tree(&fixtures().join(name).join("data"), &data);
    let backups = tmp.path().join("backups");
    Rig { tmp, data, backups }
}

fn copy_tree(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let target = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy_tree(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), target).unwrap();
        }
    }
}

/// Every file below `root` with its bytes, by (physical) path.
fn tree(root: &Path) -> BTreeMap<String, Vec<u8>> {
    walk_all(root)
        .unwrap()
        .into_iter()
        .map(|rel| {
            let mut p = root.to_path_buf();
            p.extend(rel.split('/'));
            (rel, fs::read(p).unwrap())
        })
        .collect()
}

/// A snapshot zip as an older app wrote it: plain names and contents.
fn plain_snapshot(data: &Path, name: &str) {
    let dir = data.join("snapshots");
    fs::create_dir_all(&dir).unwrap();
    let mut zip = zip::ZipWriter::new(fs::File::create(dir.join(name)).unwrap());
    zip.start_file("school.json", zip::write::SimpleFileOptions::default())
        .unwrap();
    zip.write_all(&fs::read(data.join("school.json")).unwrap())
        .unwrap();
    zip.finish().unwrap();
}

fn open(r: &Rig) -> Storage {
    Storage::open_with_lock_dir(&r.data, &r.tmp.path().join("locks")).unwrap()
}

#[test]
fn v4_the_v3_folder_is_encrypted_and_reads_back_the_same() {
    let r = rig("v3");
    plain_snapshot(&r.data, "2026-11-01 0800.zip");
    let before = tree(&r.data);
    let check_before = crate::validate::validate(&r.data).unwrap();

    let report = migrate(&r.data, Some(&r.backups), now(), "PC-1").unwrap();
    assert!(report.applied);
    assert_eq!((report.from_version, report.to_version), (3, 4));
    assert!(
        report.backup.is_some(),
        "a plain backup zip outside the folder"
    );
    assert_eq!(folder_version(&r.data).unwrap(), 4);
    assert!(!r.data.join(CLAIM_FILE).exists(), "the claim is released");

    let s = open(&r);
    assert!(s.codec().is_encrypted());
    let after = tree(&r.data);
    for (rel, bytes) in &before {
        if rel.starts_with("snapshots/") {
            continue;
        }
        if encrypts(rel) {
            assert!(!after.contains_key(rel), "{rel} still plain");
            let back = s.read_bytes(&RelPath::parse(rel).unwrap()).unwrap();
            if rel == "school.json" {
                let school: Value = serde_json::from_slice(&back.unwrap()).unwrap();
                assert_eq!(school["minAppVersion"], crate::app_version::APP_VERSION);
            } else {
                assert_eq!(back.as_ref(), Some(bytes), "{rel}");
            }
        } else if rel != "config.json" {
            assert_eq!(after.get(rel), Some(bytes), "{rel} stays as it was");
        }
    }
    let config: Value = serde_json::from_slice(&after["config.json"]).unwrap();
    assert_eq!(config["schema_version"], 4);
    assert_eq!(
        config["activeYear"],
        json!("2025-2026"),
        "other fields kept"
    );
    assert_eq!(
        after["sleutels.json"], after["snapshots/sleutels.json"],
        "the key file and its copy"
    );
    // The plain snapshot is gone, an encrypted one is there.
    let zips: Vec<&String> = after
        .keys()
        .filter(|k| k.starts_with("snapshots/") && k.ends_with(".zip"))
        .collect();
    assert_eq!(zips.len(), 1, "{zips:?}");
    assert!(!zips[0].contains("2026-11-01"));
    assert!(!report.changes.is_empty());

    // Gegevenscontrole finds what it found before (the key file is extra, not an issue).
    let check_after = crate::validate::validate(&r.data).unwrap();
    assert_eq!(check_after.issues, check_before.issues);

    // Running it again does nothing.
    let again = migrate(&r.data, Some(&r.backups), now(), "PC-1").unwrap();
    assert!(!again.applied);
}

#[test]
fn v4_an_interrupted_run_continues_with_the_same_key() {
    let r = rig("v3");
    // As a crash left it: this PC's claim, the key file, one file converted, one written
    // encrypted but its plain original not removed yet.
    let claim = json!({ "by": "PC-1", "at": 0, "to": 4 });
    fs::write(r.data.join(CLAIM_FILE), claim.to_string()).unwrap();
    let codec = crate::storage::create_key_file(&r.data).unwrap();
    let key_file = fs::read(r.data.join("sleutels.json")).unwrap();
    let originals = tree(&r.data);
    // The first fully converted, the second written but its plain original still there.
    for (i, rel) in [
        "gebruikers/admin.json",
        "observaties/obs-1756713600100.json",
    ]
    .into_iter()
    .enumerate()
    {
        let logical = RelPath::parse(rel).unwrap();
        let physical = codec.physical(&logical).unwrap();
        let sealed = codec.seal(&logical, &originals[rel]).unwrap();
        fs::write(r.data.join(physical.as_str()), sealed).unwrap();
        if i == 0 {
            fs::remove_file(r.data.join(rel)).unwrap();
        }
    }

    migrate(&r.data, Some(&r.backups), now(), "PC-1").unwrap();
    assert_eq!(folder_version(&r.data).unwrap(), 4);
    assert_eq!(
        fs::read(r.data.join("sleutels.json")).unwrap(),
        key_file,
        "the existing key is reused, never replaced"
    );
    let s = open(&r);
    for rel in [
        "gebruikers/admin.json",
        "observaties/obs-1756713600100.json",
    ] {
        assert_eq!(
            s.read_bytes(&RelPath::parse(rel).unwrap())
                .unwrap()
                .as_ref(),
            Some(&originals[rel]),
            "{rel}"
        );
        assert!(!r.data.join(rel).exists());
    }
    assert_eq!(
        s.list_dir(&RelPath::parse("gebruikers").unwrap(), false)
            .unwrap()
            .len(),
        fs::read_dir(fixtures().join("v3/data/gebruikers"))
            .unwrap()
            .count(),
        "no file twice"
    );
}

#[test]
fn v4_another_pcs_fresh_claim_blocks_and_a_stale_one_is_taken_over() {
    let r = rig("v3");
    let ms = |t: OffsetDateTime| (t.unix_timestamp_nanos() / 1_000_000) as i64;
    let fresh = json!({ "by": "PC-2", "at": ms(now() - time::Duration::minutes(5)), "to": 4 });
    fs::write(r.data.join(CLAIM_FILE), fresh.to_string()).unwrap();
    let before = tree(&r.data);
    let err = migrate(&r.data, Some(&r.backups), now(), "PC-1").unwrap_err();
    assert_eq!(err.code(), "migration_blocked");
    assert!(err.to_string().contains("PC-2"), "{err}");
    assert_eq!(tree(&r.data), before, "nothing changed");

    let stale = json!({ "by": "PC-2", "at": ms(now() - time::Duration::hours(3)), "to": 4 });
    fs::write(r.data.join(CLAIM_FILE), stale.to_string()).unwrap();
    migrate(&r.data, Some(&r.backups), now(), "PC-1").unwrap();
    assert_eq!(folder_version(&r.data).unwrap(), 4);
}

#[test]
fn v4_a_file_name_too_long_blocks_before_anything_changes() {
    let r = rig("v3");
    let long = format!("observaties/{}.json", "o".repeat(70));
    fs::write(r.data.join(&long), "{}").unwrap();
    let before = tree(&r.data);
    let err = migrate(&r.data, Some(&r.backups), now(), "PC-1").unwrap_err();
    assert_eq!(err.code(), "migration_blocked");
    assert!(err.to_string().contains(&long), "{err}");
    assert_eq!(tree(&r.data), before);
    // The dry run names it too.
    let dry = migrate(&r.data, None, now(), "PC-1").unwrap();
    assert!(dry.warnings.iter().any(|w| w.contains(&long)));
}

#[test]
fn v4_a_logo_under_another_name_gets_its_fixed_plain_name() {
    let r = rig("v3");
    let logo = fs::read(r.data.join("afbeeldingen/school-logo.png")).unwrap();
    fs::rename(
        r.data.join("afbeeldingen/school-logo.png"),
        r.data.join("afbeeldingen/Logo Oud.PNG"),
    )
    .unwrap();
    let mut school: Value =
        serde_json::from_slice(&fs::read(r.data.join("school.json")).unwrap()).unwrap();
    school["logo"] = json!("afbeeldingen/Logo Oud.PNG");
    fs::write(r.data.join("school.json"), school.to_string()).unwrap();

    let report = migrate(&r.data, Some(&r.backups), now(), "PC-1").unwrap();
    assert!(report.warnings.iter().any(|w| w.contains("heet nu")));
    assert_eq!(
        fs::read(r.data.join("afbeeldingen/school-logo.png")).unwrap(),
        logo,
        "plain, under the fixed name"
    );
    assert!(!r.data.join("afbeeldingen/Logo Oud.PNG").exists());
    let s = open(&r);
    let school = s
        .read_json(&RelPath::parse("school.json").unwrap())
        .unwrap()
        .unwrap();
    assert_eq!(school["logo"], "afbeeldingen/school-logo.png");
}

#[test]
fn v4_a_dry_run_lists_the_files_and_changes_nothing() {
    let r = rig("v3");
    let before = tree(&r.data);
    let report = migrate(&r.data, None, now(), "PC-1").unwrap();
    assert!(!report.applied);
    assert_eq!(tree(&r.data), before);
    assert!(report.changes.iter().any(|c| c.path == "school.json"));
    assert!(!report.changes.iter().any(|c| c.path == "config.json"));
    assert!(report.notes.iter().any(|n| n.contains("Afgeschermd")));
}

#[test]
fn v4_a_v2_folder_goes_to_v4_in_one_run() {
    let r = rig("v2");
    let report = migrate(&r.data, Some(&r.backups), now(), "PC-1").unwrap();
    assert!(report.applied);
    assert_eq!((report.from_version, report.to_version), (2, 4));
    assert_eq!(folder_version(&r.data).unwrap(), 4);
    let check = crate::validate::validate(&r.data).unwrap();
    assert_eq!(check.errors(), 0, "{:?}", check.issues);
    assert!(Codec::for_folder(&r.data).unwrap().is_encrypted());
}
