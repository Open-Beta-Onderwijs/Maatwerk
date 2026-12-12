// SPDX-License-Identifier: AGPL-3.0-or-later

//! `maatwerk-cli normalise` end to end (step 54a) on an encrypted folder made with the debug
//! build's test key: the dry run writes nothing, --apply sets the marker, a second run has
//! nothing to do.

use std::fs;
use std::path::Path;
use std::process::{Command, Output};

use maatwerk_core::paths::RelPath;
use maatwerk_core::storage::{Expect, Storage, init_encrypted};
use serde_json::json;

fn cli(args: &[&str], data: &Path) -> Output {
    Command::new(env!("CARGO_BIN_EXE_maatwerk-cli"))
        .arg("normalise")
        .arg(data)
        .args(args)
        .output()
        .unwrap()
}

fn text(out: &Output) -> String {
    format!(
        "{}{}",
        String::from_utf8_lossy(&out.stdout),
        String::from_utf8_lossy(&out.stderr)
    )
}

#[test]
fn dry_run_then_apply_on_an_encrypted_folder() {
    let tmp = tempfile::tempdir().unwrap();
    let data = tmp.path().join("shared/data");
    fs::create_dir_all(&data).unwrap();
    init_encrypted(&data).unwrap();
    // A folder from before 0.47: encrypted, not normalised yet.
    fs::write(data.join("config.json"), r#"{"schema_version":4}"#).unwrap();
    let locks = tmp.path().join("locks");
    let rel = |p: &str| RelPath::parse(p).unwrap();
    {
        let s = Storage::open_with_lock_dir(&data, &locks).unwrap();
        s.write_json(
            &rel("school.json"),
            &json!({ "naam": "School", "schoolsoort": ["Havo"], "watermerk": "w.png" }),
            Expect::Any,
        )
        .unwrap();
        s.write_json(
            &rel("observaties/obs-1.json"),
            &json!({ "id": "obs-1", "naam": "Oud", "subject": "nat", "jaarlagen": ["3"] }),
            Expect::Any,
        )
        .unwrap();
    }

    let dry = cli(&["--dry-run"], &data);
    assert!(dry.status.success(), "{}", text(&dry));
    let report = text(&dry);
    assert!(report.contains("N8 subject: 1"), "{report}");
    assert!(report.contains("N21 watermerk: 1"), "{report}");
    let s = Storage::open_with_lock_dir(&data, &locks).unwrap();
    let obs = s
        .read_json(&rel("observaties/obs-1.json"))
        .unwrap()
        .unwrap();
    assert_eq!(obs["subject"], "nat", "the dry run writes nothing");

    let backups = tmp.path().join("backups");
    let apply = cli(
        &["--apply", "--backup-dir", backups.to_str().unwrap()],
        &data,
    );
    assert!(apply.status.success(), "{}", text(&apply));
    let obs = s
        .read_json(&rel("observaties/obs-1.json"))
        .unwrap()
        .unwrap();
    assert_eq!(obs["subjects"], json!(["nat"]));
    assert!(maatwerk_core::migrate::normalised(&s).unwrap());

    let again = cli(&["--dry-run"], &data);
    assert!(
        text(&again).contains("Bestanden gewijzigd: 0"),
        "{}",
        text(&again)
    );
}
