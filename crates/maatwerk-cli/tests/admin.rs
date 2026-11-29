// SPDX-License-Identifier: AGPL-3.0-or-later

//! `maatwerk-cli admin reset-pin` end to end.

use std::fs;
use std::process::Command;

#[test]
fn reset_pin_clears_the_admin_pin_and_codes_only() {
    let tmp = tempfile::tempdir().unwrap();
    let data = tmp.path().join("data");
    fs::create_dir_all(data.join("gebruikers")).unwrap();
    fs::write(data.join("config.json"), r#"{"schema_version":3}"#).unwrap();
    fs::write(
        data.join("gebruikers/admin.json"),
        r#"{"id":"admin","isAdmin":true,"pinHash":"$argon2id$x","recoveryCodeHashes":["a"]}"#,
    )
    .unwrap();
    fs::write(
        data.join("gebruikers/gebr-1.json"),
        r#"{"id":"gebr-1","isAdmin":false,"pinHash":"$argon2id$y"}"#,
    )
    .unwrap();

    let out = Command::new(env!("CARGO_BIN_EXE_maatwerk-cli"))
        .args(["admin", "reset-pin"])
        .arg(&data)
        .output()
        .unwrap();
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    assert!(String::from_utf8_lossy(&out.stdout).contains("admin"));

    let admin = fs::read_to_string(data.join("gebruikers/admin.json")).unwrap();
    assert!(
        !admin.contains("pinHash") && !admin.contains("recoveryCodeHashes"),
        "{admin}"
    );
    let teacher = fs::read_to_string(data.join("gebruikers/gebr-1.json")).unwrap();
    assert!(teacher.contains("pinHash"));
}

/// The real case since 0.33 (step 42 audit): a locked-out admin on an encrypted folder. The
/// debug CLI opens it with the test key, as the debug app does.
#[test]
fn reset_pin_works_on_an_encrypted_folder() {
    use maatwerk_core::paths::RelPath;
    use maatwerk_core::storage::{Expect, Storage, init_encrypted};
    use serde_json::json;

    let tmp = tempfile::tempdir().unwrap();
    let data = tmp.path().join("data");
    fs::create_dir_all(&data).unwrap();
    init_encrypted(&data).unwrap();
    let rel = |p: &str| RelPath::parse(p).unwrap();
    {
        let s = Storage::open_with_lock_dir(&data, &tmp.path().join("locks")).unwrap();
        assert!(s.codec().is_encrypted());
        let admin = json!({ "id": "admin", "isAdmin": true, "pinHash": "$argon2id$x",
                            "recoveryCodeHashes": ["a"] });
        let teacher = json!({ "id": "gebr-1", "isAdmin": false, "pinHash": "$argon2id$y" });
        s.write_json(&rel("gebruikers/admin.json"), &admin, Expect::Any)
            .unwrap();
        s.write_json(&rel("gebruikers/gebr-1.json"), &teacher, Expect::Any)
            .unwrap();
    }

    let out = Command::new(env!("CARGO_BIN_EXE_maatwerk-cli"))
        .args(["admin", "reset-pin"])
        .arg(&data)
        .output()
        .unwrap();
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );

    let s = Storage::open_with_lock_dir(&data, &tmp.path().join("locks")).unwrap();
    let admin = s.read_json(&rel("gebruikers/admin.json")).unwrap().unwrap();
    assert!(admin.get("pinHash").is_none(), "{admin}");
    assert!(admin.get("recoveryCodeHashes").is_none(), "{admin}");
    assert_eq!(admin["isAdmin"], true);
    let teacher = s
        .read_json(&rel("gebruikers/gebr-1.json"))
        .unwrap()
        .unwrap();
    assert_eq!(teacher["pinHash"], "$argon2id$y");
}
