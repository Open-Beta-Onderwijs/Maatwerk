// SPDX-License-Identifier: AGPL-3.0-or-later

//! `maatwerk-cli admin reset-pin` and `admin list` end to end.

use std::fs;
use std::process::Command;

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

/// M2.1: the ids that `reset-pin --user` takes, on an encrypted folder (the ids are not in the
/// file names there).
#[test]
fn admin_list_shows_every_admin_with_id_name_state_and_pin() {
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
        let users = [
            json!({ "id": "admin", "voornaam": "Beheer", "isAdmin": true, "actief": true,
                    "pinHash": "$argon2id$x" }),
            json!({ "id": "gebr-17", "voornaam": "Anna", "tussenvoegsel": "van", "achternaam": "Dam",
                    "isAdmin": true, "actief": false, "pinHash": "$argon2id$t",
                    "pinTemporary": "$argon2id$t" }),
            json!({ "id": "gebr-1", "voornaam": "Docent", "isAdmin": false, "actief": true }),
        ];
        for user in users {
            let path = rel(&format!("gebruikers/{}.json", user["id"].as_str().unwrap()));
            s.write_json(&path, &user, Expect::Any).unwrap();
        }
    }

    let out = Command::new(env!("CARGO_BIN_EXE_maatwerk-cli"))
        .args(["admin", "list"])
        .arg(&data)
        .output()
        .unwrap();
    let stdout = String::from_utf8_lossy(&out.stdout);
    assert!(
        out.status.success(),
        "{}",
        String::from_utf8_lossy(&out.stderr)
    );
    let lines: Vec<&str> = stdout.lines().collect();
    let admin = lines.iter().find(|l| l.contains("admin ")).expect(&stdout);
    assert!(
        admin.contains("Beheer") && admin.contains("actief") && admin.contains("eigen pincode"),
        "{admin}"
    );
    let anna = lines.iter().find(|l| l.contains("gebr-17")).expect(&stdout);
    assert!(
        anna.contains("Anna van Dam")
            && anna.contains("inactief")
            && anna.contains("tijdelijke pincode"),
        "{anna}"
    );
    assert!(
        !stdout.contains("gebr-1 ") && !stdout.contains("Docent"),
        "{stdout}"
    );
    assert!(
        stdout.contains("reset-pin"),
        "names the next step: {stdout}"
    );
}

/// Review 1.0 m43: a mistyped data folder is refused, not created empty.
#[test]
fn a_missing_data_folder_is_refused_and_not_created() {
    let tmp = tempfile::tempdir().unwrap();
    let missing = tmp.path().join("dta");
    let out_dir = tmp.path().join("out");
    let commands: [Vec<&std::ffi::OsStr>; 5] = [
        vec!["admin".as_ref(), "reset-pin".as_ref(), missing.as_ref()],
        vec!["admin".as_ref(), "list".as_ref(), missing.as_ref()],
        vec![
            "numbers".as_ref(),
            missing.as_ref(),
            "--year".as_ref(),
            "2025-2026".as_ref(),
            "--vak".as_ref(),
            "nat".as_ref(),
        ],
        vec!["rubric".as_ref(), "check".as_ref(), missing.as_ref()],
        vec!["render-serve".as_ref(), missing.as_ref(), out_dir.as_ref()],
    ];
    for args in commands {
        let out = Command::new(env!("CARGO_BIN_EXE_maatwerk-cli"))
            .args(&args)
            .output()
            .unwrap();
        assert!(!out.status.success(), "{args:?}");
        assert!(
            String::from_utf8_lossy(&out.stderr).contains("not an existing folder"),
            "{args:?}: {}",
            String::from_utf8_lossy(&out.stderr)
        );
        assert!(!missing.exists(), "{args:?} created the folder");
        assert!(!out_dir.exists(), "{args:?} created the out folder");
    }
}
