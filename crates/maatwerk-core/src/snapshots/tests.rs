// SPDX-License-Identifier: AGPL-3.0-or-later

use std::fs;
use std::time::SystemTime;

use serde_json::json;
use time::macros::datetime;

use super::*;

fn setup() -> (tempfile::TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let storage =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    (tmp, storage)
}

/// Without the settle wait (tests that are not about it).
fn run_if_due(s: &Storage, now: OffsetDateTime, who: &str) -> Result<Outcome> {
    run_if_due_with(s, now, who, &|| true)
}

fn rel(s: &str) -> RelPath {
    RelPath::parse(s).unwrap()
}

/// Writes `bytes` as the logical file `p` behind Storage's back (sealed as Maatwerk would).
fn put(s: &Storage, p: &str, bytes: &[u8]) {
    let path = s.physical_path(&rel(p)).unwrap();
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, s.codec().seal(&rel(p), bytes).unwrap()).unwrap();
}

/// [`contents`] by logical name.
fn logical_contents(s: &Storage) -> Vec<String> {
    contents(s.data_dir().root(), s.codec())
        .unwrap()
        .iter()
        .map(|p| s.codec().logical_of(p).unwrap())
        .collect()
}

fn names(s: &Storage) -> Vec<String> {
    list(s).unwrap().into_iter().map(|s| s.name).collect()
}

fn snap(name: &str) -> Snapshot {
    Snapshot {
        name: name.into(),
        time: parse_name(name).unwrap(),
    }
}

#[test]
fn names_parse_and_others_are_not_snapshots() {
    assert_eq!(
        parse_name("2026-10-31 0815.zip"),
        Some(PrimitiveDateTime::new(
            Date::from_calendar_date(2026, time::Month::October, 31).unwrap(),
            Time::from_hms(8, 15, 0).unwrap()
        ))
    );
    assert!(parse_name("2026-10-31 0815 (2).zip").is_some());
    assert!(
        parse_name("2026-10-31 0815-PC-LOKAAL12.zip").is_some(),
        "OneDrive copy"
    );
    for bad in [
        // Review 7b M1: no path parts, no panic on non-ASCII.
        "2026-10-31 0815 (/../../x).zip",
        r"2026-10-31 0815 (..\x).zip",
        "2026-10-31 081é.zip",
        "2026-10-31 0815é.zip",
        "2026-10-31 0815 ().zip",
        "2026-10-31 0815-a/b.zip",
        "2026-10-31 0815.zip.partial",
        "2026-13-31 0815.zip",
        "2026-10-31 2515.zip",
        "2026-10-31 0815x.zip",
        "state.json",
        "x.zip",
    ] {
        assert_eq!(parse_name(bad), None, "{bad}");
    }
}

#[test]
fn settings_fall_back_to_the_defaults() {
    assert_eq!(Settings::from_json(None), Settings::default());
    let s = Settings::from_json(Some(&json!({
        "snapshots": { "intervalHours": 6, "daily": 3, "weekly": "x", "monthly": -1 }
    })));
    assert_eq!(
        s,
        Settings {
            interval_hours: 6,
            daily: 3,
            ..Settings::default()
        }
    );
    let zero = Settings::from_json(Some(&json!({ "snapshots": { "intervalHours": 0 } })));
    assert_eq!(zero.interval_hours, 24);
}

/// Review 1.0 n26: Gegevenscontrole names what falls back to the default.
#[test]
fn settings_problems_name_what_falls_back() {
    assert!(Settings::problems(&json!({})).is_empty());
    assert!(Settings::problems(&json!({ "snapshots": { "daily": 3, "weekly": null } })).is_empty());
    assert_eq!(
        Settings::problems(&json!({
            "snapshots": { "intervalHours": 0, "daily": 3, "weekly": "x" }
        })),
        [
            "snapshots.intervalHours is geen geheel getal van 1 tot 744: telt als 24",
            "snapshots.weekly is geen geheel getal van 0 tot 520: telt als 4"
        ]
    );
    assert_eq!(Settings::problems(&json!({ "snapshots": [] })).len(), 1);
}

#[test]
fn contents_are_json_typ_and_opdracht_images_only() {
    let (_t, s) = setup();
    for p in [
        "config.json",
        "gebruikers/admin.json",
        "2025-2026/exams/t.json",
        "berichten/opdracht_o1/m1.json",
        "opdrachten/o1/opdracht.json",
        "opdrachten/o1/opdracht.typ",
        "opdrachten/o1/images/a.png",
        "afbeeldingen/admin.jpg",
        "afbeeldingen/x.json",
        "snapshots/state.json",
        "rapporten/x.json",
        "a.json.123.tmp",
        "notes.txt",
        "opdrachten/o1/other.png",
    ] {
        put(&s, p, b"{}");
    }
    let mut found = logical_contents(&s);
    found.sort();
    assert_eq!(
        found,
        [
            "2025-2026/exams/t.json",
            "berichten/opdracht_o1/m1.json", // step 48: messages are in every snapshot
            "config.json",
            "gebruikers/admin.json",
            "opdrachten/o1/images/a.png",
            "opdrachten/o1/opdracht.json",
            "opdrachten/o1/opdracht.typ",
            "sleutels.json",
        ]
    );
}

#[test]
fn retention_keeps_the_newest_per_day_week_and_month() {
    // Newest first, as `list` returns them.
    let all: Vec<Snapshot> = [
        "2026-10-31 1600.zip",
        "2026-10-31 0800.zip", // same day: only the newest counts
        "2026-10-30 0800.zip",
        "2026-10-29 0800.zip",
        "2026-10-20 0800.zip", // ISO week 43
        "2026-10-12 0800.zip", // ISO week 42
        "2026-09-15 0800.zip",
        "2026-08-15 0800.zip",
        "2025-12-01 0800.zip",
    ]
    .iter()
    .map(|n| snap(n))
    .collect();
    let kept = keep(
        &all,
        Settings {
            interval_hours: 24,
            daily: 2,
            weekly: 3,
            monthly: 3,
        },
    );
    let kept: Vec<&str> = kept.iter().map(String::as_str).collect();
    assert_eq!(
        kept,
        [
            "2026-08-15 0800.zip", // monthly (third month)
            "2026-09-15 0800.zip", // monthly
            "2026-10-12 0800.zip", // weekly (week 42)
            "2026-10-20 0800.zip", // weekly (week 43)
            "2026-10-30 0800.zip", // daily
            "2026-10-31 1600.zip", // newest: daily, weekly, monthly
        ]
    );
    let none = keep(
        &all,
        Settings {
            interval_hours: 24,
            daily: 0,
            weekly: 0,
            monthly: 0,
        },
    );
    assert_eq!(none.len(), 1, "the newest always stays");
}

/// M3 decision 67: never removed, and it does not take the place of a daily snapshot.
#[test]
fn the_backup_before_a_migration_is_outside_the_retention() {
    let all: Vec<Snapshot> = [
        "2026-12-22 1400.zip",
        "voor-1.3 2026-12-22 1500.zip",
        "voor-1.3 2024-01-01 0800.zip",
    ]
    .iter()
    .map(|n| snap(n))
    .collect();
    let settings = Settings {
        interval_hours: 24,
        daily: 1,
        weekly: 1,
        monthly: 1,
    };
    let kinds = kinds(&all, settings);
    assert_eq!(kinds.len(), 1);
    assert_eq!(kinds["2026-12-22 1400.zip"], Kind::Dagelijks);
    assert_eq!(keep(&all, settings).len(), 3);
    assert_eq!(parse_name("voor-1.4 2026-12-22 1500.zip"), None);
}

/// Review 26-28 m6: the kinds the Instellingen screen shows come from here (the UI repeated the
/// rule). The example of the UI test it replaces.
#[test]
fn each_kept_snapshot_has_the_first_rule_that_keeps_it() {
    let all: Vec<Snapshot> = [
        "2026-11-04 1118.zip",
        "2026-11-04 0900.zip", // same day, older: kept by nothing
        "2026-11-03 0842.zip",
        "2026-10-28 0905.zip",
        "2026-09-15 0812.zip",
    ]
    .iter()
    .map(|n| snap(n))
    .collect();
    let settings = Settings {
        interval_hours: 24,
        daily: 2,
        weekly: 2,
        monthly: 3,
    };
    let got = kinds(&all, settings);
    let shown: Vec<Option<Kind>> = all.iter().map(|s| got.get(&s.name).copied()).collect();
    assert_eq!(
        shown,
        [
            Some(Kind::Dagelijks),
            None,
            Some(Kind::Dagelijks),
            Some(Kind::Wekelijks),
            Some(Kind::Maandelijks),
        ]
    );
}

#[test]
fn a_due_snapshot_is_written_once_and_holds_the_files() {
    let (_t, s) = setup();
    put(&s, "opdrachten/o1/opdracht.typ", b"= Hallo");
    let now = datetime!(2026-10-31 08:15 UTC);
    let out = run_if_due(&s, now, "PC-1").unwrap();
    let Outcome::Written { name, files, .. } = out else {
        panic!("{out:?}")
    };
    assert_eq!(name, "2026-10-31 0815.zip");
    assert_eq!(files, 3, "config, key file, opdracht source");
    let state = s.read_json(&rel(STATE_FILE)).unwrap().unwrap();
    assert_eq!(state["last"], "2026-10-31 0815.zip");
    assert_eq!(state["lastBy"], "PC-1");
    assert!(state.get("claim").is_none());
    assert_eq!(integrity::check(&state), StampState::Ok);

    // Not due again within the interval, also on another PC.
    let later = datetime!(2026-10-31 20:00 UTC);
    assert_eq!(run_if_due(&s, later, "PC-2").unwrap(), Outcome::NotDue);
    // Due a day later.
    let next = datetime!(2026-11-01 08:16 UTC);
    assert!(matches!(
        run_if_due(&s, next, "PC-2").unwrap(),
        Outcome::Written { .. }
    ));
    assert_eq!(names(&s), ["2026-11-01 0816.zip", "2026-10-31 0815.zip"]);

    let zip =
        ZipArchive::new(File::open(s.data_dir().root().join(DIR).join(&name)).unwrap()).unwrap();
    let mut entries: Vec<String> = zip.file_names().map(|n| n.unwrap().into_owned()).collect();
    entries.sort();
    assert_eq!(
        entries,
        ["config.json", "opdrachten/o1/opdracht.typ", "sleutels.json"]
    );
}

#[test]
fn a_fresh_claim_by_another_app_means_busy_and_a_stale_one_is_taken_over() {
    let (_t, s) = setup();
    let now = datetime!(2026-10-31 08:15 UTC);
    s.write_json(
        &rel(STATE_FILE),
        &json!({ "claim": { "by": "PC-2", "atMs": ms(now) - 60_000 } }),
        Expect::Any,
    )
    .unwrap();
    assert_eq!(run_if_due(&s, now, "PC-1").unwrap(), Outcome::Busy);
    assert!(names(&s).is_empty());
    let much_later = now + time::Duration::hours(1);
    assert!(matches!(
        run_if_due(&s, much_later, "PC-1").unwrap(),
        Outcome::Written { .. }
    ));
}

/// Review 1.0 n23: a claim from a PC whose clock is more than a day ahead does not block
/// snapshots until that time (as `lastAtMs` and the zip names).
#[test]
fn a_claim_dated_far_ahead_is_taken_over() {
    let (_t, s) = setup();
    let now = datetime!(2026-10-31 08:15 UTC);
    let days_ahead = ms(now) + 3 * 24 * 3_600_000;
    s.write_json(
        &rel(STATE_FILE),
        &json!({ "claim": { "by": "PC-2", "atMs": days_ahead } }),
        Expect::Any,
    )
    .unwrap();
    assert!(matches!(
        run_if_due(&s, now, "PC-1").unwrap(),
        Outcome::Written { .. }
    ));
}

#[test]
fn old_snapshots_are_pruned_after_writing() {
    let (_t, s) = setup();
    for n in [
        "2026-10-01 0800.zip",
        "2026-10-02 0800.zip",
        "2026-10-02 0700.zip",
    ] {
        put(&s, &format!("snapshots/{n}"), b"old");
    }
    put(&s, "snapshots/notes.txt", b"not mine");
    s.write_json(
        &rel(SETTINGS_FILE),
        &json!({ "snapshots": { "daily": 2, "weekly": 0, "monthly": 0 } }),
        Expect::Any,
    )
    .unwrap();
    let out = run_if_due(&s, datetime!(2026-10-31 08:15 UTC), "PC-1").unwrap();
    let Outcome::Written { removed, .. } = out else {
        panic!("{out:?}")
    };
    assert_eq!(removed, ["2026-10-02 0700.zip", "2026-10-01 0800.zip"]);
    assert_eq!(names(&s), ["2026-10-31 0815.zip", "2026-10-02 0800.zip"]);
    assert!(
        s.physical_path(&rel("snapshots/notes.txt"))
            .unwrap()
            .exists()
    );
}

#[test]
fn a_file_is_restored_from_the_newest_intact_copy() {
    let (_t, s) = setup();
    let g = rel("gebruikers/gebr-1.json");
    s.write_json(
        &g,
        &json!({ "id": "gebr-1", "voornaam": "Eerste" }),
        Expect::Any,
    )
    .unwrap();
    run_if_due(&s, datetime!(2026-10-30 08:00 UTC), "PC-1").unwrap();
    // Changed outside Maatwerk before the next snapshot: that copy has a bad stamp.
    put(
        &s,
        "gebruikers/gebr-1.json",
        br#"{"id":"gebr-1","voornaam":"Hand","_meta":{"hash":"0"}}"#,
    );
    run_if_due(&s, datetime!(2026-10-31 09:00 UTC), "PC-1").unwrap();

    let found = find_intact_copy(&s, &g).unwrap().unwrap();
    assert_eq!(found.name, "2026-10-30 0800.zip");
    restore_file(&s, &found.name, &g, Some("admin"), SystemTime::now()).unwrap();
    let back = s.read_json(&g).unwrap().unwrap();
    assert_eq!(back["voornaam"], "Eerste");
    assert_eq!(integrity::check(&back), StampState::Ok);

    assert_eq!(find_intact_copy(&s, &rel("school.json")).unwrap(), None);
    let err = (restore_file(
        &s,
        &found.name,
        &rel("school.json"),
        None,
        SystemTime::now(),
    ))
    .unwrap_err()
    .to_string();
    assert!(err.contains("not found: school.json"), "{err}");
    let err = restore_file(&s, "x.zip", &g, None, SystemTime::now())
        .unwrap_err()
        .to_string();
    assert!(err.contains("Geen snapshot: x.zip"), "{err}");
    let err = (restore_file(
        &s,
        &found.name,
        &rel("opdrachten/o1/opdracht.typ"),
        None,
        SystemTime::now(),
    ))
    .unwrap_err()
    .to_string();
    assert!(err.contains("only data JSON files are restored"), "{err}");
    // A deleted message stays deleted (review 48 m5).
    let err = restore_file(
        &s,
        &found.name,
        &rel("berichten/toets_2025-2026_t1/20251205T102000000Z-00000000.json"),
        None,
        SystemTime::now(),
    )
    .unwrap_err()
    .to_string();
    assert!(err.contains("niet uit een snapshot teruggezet"), "{err}");
}

#[test]
fn a_restore_bumps_the_rev_names_the_admin_and_keeps_pin_fields() {
    let (_t, s) = setup();
    let g = rel("gebruikers/admin.json");
    s.write_json(
        &g,
        &json!({ "id": "admin", "voornaam": "Oud", "recoveryCodeHashes": ["a", "b"],
                 "_meta": { "rev": 3, "updatedBy": "admin" } }),
        Expect::Any,
    )
    .unwrap();
    run_if_due(&s, datetime!(2026-10-30 08:00 UTC), "PC-1").unwrap();
    // Codes used and a hand edit since.
    put(
        &s,
        "gebruikers/admin.json",
        br#"{"id":"admin","voornaam":"Hand","pinHash":"p","recoveryCodeHashes":["b"],"_meta":{"rev":5}}"#,
    );
    restore_file(
        &s,
        "2026-10-30 0800.zip",
        &g,
        Some("beheer"),
        SystemTime::now(),
    )
    .unwrap();
    let back = s.read_json(&g).unwrap().unwrap();
    assert_eq!(back["voornaam"], "Oud");
    assert_eq!(back["_meta"]["rev"], 6, "on-disk rev + 1");
    assert_eq!(back["_meta"]["updatedBy"], "beheer");
    assert_eq!(
        back["recoveryCodeHashes"],
        json!(["b"]),
        "used codes stay used"
    );
    assert_eq!(back["pinHash"], "p");
    assert_eq!(integrity::check(&back), StampState::Ok);
}

/// Review 1.0 m1: a file deleted since the check is not recreated (for a user file that would
/// be an account without a PIN, open to a claim at the login screen).
#[test]
fn a_file_deleted_since_the_check_is_not_restored() {
    let (_t, s) = setup();
    let g = rel("gebruikers/gebr-1.json");
    s.write_json(
        &g,
        &json!({ "id": "gebr-1", "voornaam": "Oud", "pinHash": "p",
                 "_meta": { "rev": 1 } }),
        Expect::Any,
    )
    .unwrap();
    run_if_due(&s, datetime!(2026-10-30 08:00 UTC), "PC-1").unwrap();
    s.delete(&g).unwrap();
    let err = restore_file(
        &s,
        "2026-10-30 0800.zip",
        &g,
        Some("admin"),
        SystemTime::now(),
    )
    .unwrap_err();
    assert_eq!(err.code(), "not_found");
    assert_eq!(s.read_json(&g).unwrap(), None);
}

#[test]
fn a_file_saved_through_maatwerk_since_the_check_is_not_restored() {
    let (_t, s) = setup();
    let g = rel("school.json");
    s.write_json(&g, &json!({ "naam": "Oud" }), Expect::Any)
        .unwrap();
    run_if_due(&s, datetime!(2026-10-30 08:00 UTC), "PC-1").unwrap();
    // A colleague saved it properly (good stamp): the restore must not throw that away.
    s.write_json(&g, &json!({ "naam": "Nieuw" }), Expect::Any)
        .unwrap();
    let err = restore_file(
        &s,
        "2026-10-30 0800.zip",
        &g,
        Some("admin"),
        SystemTime::now(),
    )
    .unwrap_err();
    assert_eq!(err.code(), "conflict");
    assert_eq!(s.read_json(&g).unwrap().unwrap()["naam"], "Nieuw");
}

/// M5 decision 114: an older `school.json` that comes back keeps the highest `minAppVersion`, so
/// no older app can write over what it does not know.
#[test]
fn restoring_an_older_school_keeps_the_highest_version() {
    use crate::eindtermen::testdata::{LIJST, lijst_json};
    let g = rel("school.json");
    let old = json!({ "naam": "Oud", "minAppVersion": "1.3.0" });
    let start = || {
        let (t, s) = setup();
        s.write_json(&g, &old, Expect::Any).unwrap();
        run_if_due(&s, datetime!(2026-10-30 08:00 UTC), "PC-1").unwrap();
        (t, s)
    };
    let restore = |s: &Storage| {
        let at = SystemTime::now();
        restore_file(s, "2026-10-30 0800.zip", &g, Some("admin"), at).unwrap();
        let back = s.read_json(&g).unwrap().unwrap();
        assert_eq!(back["naam"], "Oud");
        back["minAppVersion"].as_str().unwrap().to_owned()
    };
    let by_hand =
        |s: &Storage, v: serde_json::Value| put(s, "school.json", v.to_string().as_bytes());

    // Nothing of 1.5: as it was.
    let (_t, s) = start();
    by_hand(&s, json!({ "naam": "Hand" }));
    assert_eq!(restore(&s), "1.3.0");
    // The file on disk says 1.5.0.
    let (_t, s) = start();
    by_hand(&s, json!({ "naam": "Hand", "minAppVersion": "1.5.0" }));
    assert_eq!(restore(&s), "1.5.0");
    // It lost its version, but there is a list.
    let (_t, s) = start();
    s.write_json(&rel(LIJST), &lijst_json(), Expect::Any)
        .unwrap();
    by_hand(&s, json!({ "naam": "Hand" }));
    assert_eq!(restore(&s), "1.5.0");
    // It does not open at all, and a newer snapshot has the higher one.
    let (_t, s) = start();
    let newer = json!({ "naam": "Nieuw", "minAppVersion": "1.5.0" });
    s.write_json(&g, &newer, Expect::Any).unwrap();
    run_if_due(&s, datetime!(2026-10-31 09:00 UTC), "PC-1").unwrap();
    let path = s.physical_path(&g).unwrap();
    let mut bytes = fs::read(&path).unwrap();
    bytes[40] ^= 1;
    fs::write(&path, bytes).unwrap();
    assert_eq!(restore(&s), "1.5.0");
}

/// Review M5.4 m2: with `school.json` damaged as well, a file that does not open may hold what 1.3
/// does not know. While `school.json` can be read, its version is the answer.
#[test]
fn a_file_that_does_not_open_keeps_the_version_up() {
    use crate::eindtermen::testdata::opdracht;
    let g = rel("school.json");
    let path = rel("opdrachten/o1/opdracht.json");
    let damage = |s: &Storage, rel: &RelPath| {
        let physical = s.physical_path(rel).unwrap();
        let mut bytes = fs::read(&physical).unwrap();
        bytes[40] ^= 1;
        fs::write(&physical, bytes).unwrap();
    };
    for (school_damaged, expected) in [(true, "1.5.0"), (false, "1.3.0")] {
        let (_t, s) = setup();
        let old = json!({ "naam": "Oud", "minAppVersion": "1.3.0" });
        s.write_json(&g, &old, Expect::Any).unwrap();
        run_if_due(&s, datetime!(2026-10-30 08:00 UTC), "PC-1").unwrap();
        let links = if school_damaged {
            json!(["ow-1"])
        } else {
            json!([])
        };
        s.write_json(&path, &opdracht("o1", "1025", links), Expect::Any)
            .unwrap();
        damage(&s, &path);
        if school_damaged {
            damage(&s, &g);
        } else {
            put(&s, "school.json", old.to_string().as_bytes());
        }
        let at = SystemTime::now();
        restore_file(&s, "2026-10-30 0800.zip", &g, Some("admin"), at).unwrap();
        assert_eq!(s.read_json(&g).unwrap().unwrap()["minAppVersion"], expected);
    }
}

/// Review M5.4 m1: a damaged list comes back as it was, an old problem included.
#[test]
fn a_damaged_list_with_an_old_problem_can_be_restored() {
    use crate::eindtermen::testdata::{LIJST, lijst_json};
    let (_t, s) = setup();
    let mut l = lijst_json();
    l["onderwerpen"][0]["onder"] = "sub-weg".into();
    put(&s, LIJST, l.to_string().as_bytes());
    run_if_due(&s, datetime!(2026-10-30 08:00 UTC), "PC-1").unwrap();
    let physical = s.physical_path(&rel(LIJST)).unwrap();
    let mut bytes = fs::read(&physical).unwrap();
    bytes[40] ^= 1;
    fs::write(&physical, bytes).unwrap();
    let at = SystemTime::now();
    restore_file(&s, "2026-10-30 0800.zip", &rel(LIJST), Some("admin"), at).unwrap();
    let back = s.read_json(&rel(LIJST)).unwrap().unwrap();
    assert_eq!(back["onderwerpen"], l["onderwerpen"]);
}

#[test]
fn a_snapshot_dated_far_ahead_does_not_block_new_ones() {
    let (_t, s) = setup();
    put(&s, "snapshots/2027-06-01 0800.zip", b"wrong clock");
    assert!(matches!(
        run_if_due(&s, datetime!(2026-10-31 08:15 UTC), "PC-1").unwrap(),
        Outcome::Written { .. }
    ));
}

#[test]
fn a_onedrive_conflict_copy_of_a_snapshot_is_pruned() {
    let (_t, s) = setup();
    put(&s, "snapshots/2026-10-01 0800.zip", b"a");
    put(&s, "snapshots/2026-10-01 0800-PC2.zip", b"b");
    s.write_json(
        &rel(SETTINGS_FILE),
        &json!({ "snapshots": { "daily": 2, "weekly": 0, "monthly": 0 } }),
        Expect::Any,
    )
    .unwrap();
    run_if_due(&s, datetime!(2026-10-31 08:15 UTC), "PC-1").unwrap();
    assert_eq!(names(&s), ["2026-10-31 0815.zip", "2026-10-01 0800.zip"]);
}

/// Review 7b m1 (and m6): two PCs that start in the same minute both claim, each in its own
/// OneDrive replica. After the settle wait the claim that synced wins; the other PC gives up
/// and leaves that claim alone.
#[test]
fn m1_a_claim_overwritten_while_settling_means_busy() {
    let (_t, s) = setup();
    let now = datetime!(2026-10-31 08:15 UTC);
    let other = json!({ "claim": { "by": "PC-2", "atMs": ms(now) + 5_000 } });
    let out = run_if_due_with(&s, now, "PC-1", &|| {
        // OneDrive brings in PC-2's state.json.
        s.write_json(&rel(STATE_FILE), &other, Expect::Any).unwrap();
        true
    })
    .unwrap();
    assert_eq!(out, Outcome::Busy);
    assert!(names(&s).is_empty());
    let state = s.read_json(&rel(STATE_FILE)).unwrap().unwrap();
    assert_eq!(state["claim"]["by"], "PC-2", "{state}");
}

#[test]
fn m1_a_snapshot_written_elsewhere_while_settling_means_not_due() {
    let (_t, s) = setup();
    let now = datetime!(2026-10-31 08:15 UTC);
    let out = run_if_due_with(&s, now, "PC-1", &|| {
        let done = json!({ "last": "2026-10-31 0815.zip", "lastAtMs": ms(now), "lastBy": "PC-2" });
        s.write_json(&rel(STATE_FILE), &done, Expect::Any).unwrap();
        true
    })
    .unwrap();
    assert_eq!(out, Outcome::NotDue);
    assert!(names(&s).is_empty());
}

#[test]
fn m1_an_undisturbed_claim_is_kept_after_settling() {
    let (_t, s) = setup();
    let now = datetime!(2026-10-31 08:15 UTC);
    let seen = std::cell::Cell::new(false);
    let out = run_if_due_with(&s, now, "PC-1", &|| {
        let state = s.read_json(&rel(STATE_FILE)).unwrap().unwrap();
        assert_eq!(state["claim"]["by"], "PC-1");
        seen.set(true);
        true
    })
    .unwrap();
    assert!(seen.get());
    assert!(matches!(out, Outcome::Written { .. }), "{out:?}");
}

/// Review 10 m3: an app closed during the settle wait left its claim for 30 minutes, so that
/// day's snapshot could be skipped everywhere. Stopping now releases the claim; no zip.
#[test]
fn m3_stopping_while_settling_releases_the_claim() {
    let (_t, s) = setup();
    let now = datetime!(2026-10-31 08:15 UTC);
    let out = run_if_due_with(&s, now, "PC-1", &|| false).unwrap();
    assert_eq!(out, Outcome::Stopped);
    assert!(names(&s).is_empty());
    let state = s.read_json(&rel(STATE_FILE)).unwrap().unwrap();
    assert!(state.get("claim").is_none(), "{state}");
    // Another PC (or this one at its next start) can take it at once.
    assert!(matches!(
        run_if_due(&s, now + time::Duration::minutes(1), "PC-2").unwrap(),
        Outcome::Written { .. }
    ));
}

/// m3: a claim another PC wrote meanwhile stays when this app stops.
#[test]
fn m3_stopping_leaves_another_pcs_claim() {
    let (_t, s) = setup();
    let now = datetime!(2026-10-31 08:15 UTC);
    let other = json!({ "claim": { "by": "PC-2", "atMs": ms(now) + 5_000 } });
    let out = run_if_due_with(&s, now, "PC-1", &|| {
        s.write_json(&rel(STATE_FILE), &other, Expect::Any).unwrap();
        false
    })
    .unwrap();
    assert_eq!(out, Outcome::Stopped);
    let state = s.read_json(&rel(STATE_FILE)).unwrap().unwrap();
    assert_eq!(state["claim"]["by"], "PC-2", "{state}");
}

/// Step 41b: an encrypted folder's snapshot holds the physical files as they are on disk
/// (encrypted names and contents, the key file included, stored without deflate), and a file is
/// found and restored by its logical path.
#[test]
fn an_encrypted_folder_snapshots_its_physical_files() {
    let tmp = tempfile::tempdir().unwrap();
    let data = tmp.path().join("data");
    fs::create_dir_all(&data).unwrap();
    crate::storage::init_encrypted(&data).unwrap();
    let s = Storage::open_with_lock_dir(&data, &tmp.path().join("locks")).unwrap();
    let g = rel("gebruikers/gebr-1.json");
    s.write_json(
        &g,
        &json!({ "id": "gebr-1", "voornaam": "Eerste" }),
        Expect::Any,
    )
    .unwrap();
    s.write_bytes(&rel("opdrachten/o1/opdracht.typ"), b"= Hallo", Expect::Any)
        .unwrap();
    let out = run_if_due(&s, datetime!(2026-10-31 08:15 UTC), "PC-1").unwrap();
    let Outcome::Written { name, files, .. } = out else {
        panic!("{out:?}")
    };
    assert_eq!(files, 4, "config, key file, user, opdracht source");
    let mut zip =
        ZipArchive::new(File::open(s.data_dir().root().join(DIR).join(&name)).unwrap()).unwrap();
    let mut entries: Vec<String> = zip.file_names().map(|n| n.unwrap().into_owned()).collect();
    entries.sort();
    let physical_user = s.codec().physical(&g).unwrap();
    assert_eq!(
        entries,
        [
            "config.json",
            physical_user.as_str(),
            "opdrachten/o1/opdracht.typ",
            "sleutels.json"
        ]
    );
    for i in 0..zip.len() {
        let entry = zip.by_index(i).unwrap();
        assert_eq!(
            entry.compression(),
            CompressionMethod::Stored,
            "{:?}",
            entry.name()
        );
    }
    drop(zip);

    // Edited by hand since (no stamp): found in the snapshot by its logical path and restored.
    put(
        &s,
        "gebruikers/gebr-1.json",
        br#"{"id":"gebr-1","voornaam":"Hand"}"#,
    );
    let found = find_intact_copy(&s, &g).unwrap().unwrap();
    assert_eq!(found.name, name);
    restore_file(&s, &found.name, &g, Some("admin"), SystemTime::now()).unwrap();
    assert_eq!(s.read_json(&g).unwrap().unwrap()["voornaam"], "Eerste");
}

/// ADR-0012 item 7: an encrypted file that does not open is restored from the newest copy that
/// opens; a user file keeps the snapshot's PIN fields (review 41b m1), the rev follows it.
#[test]
fn an_encrypted_file_that_does_not_open_is_restored_from_a_snapshot() {
    let tmp = tempfile::tempdir().unwrap();
    let data = tmp.path().join("data");
    fs::create_dir_all(&data).unwrap();
    crate::storage::init_encrypted(&data).unwrap();
    let s = Storage::open_with_lock_dir(&data, &tmp.path().join("locks")).unwrap();
    let g = rel("gebruikers/gebr-1.json");
    s.write_json(
        &g,
        &json!({ "id": "gebr-1", "voornaam": "Eerste", "pinHash": "p",
                 "recoveryCodeHashes": ["a"], "_meta": { "rev": 3 } }),
        Expect::Any,
    )
    .unwrap();
    // Unstamped plain-format data (written before C19): the encryption authenticates it.
    let n = rel("2025-2026/scores/nat/900001.json");
    s.write_bytes(&n, br#"{"score":1}"#, Expect::Any).unwrap();
    // Review 1.0 M4: a rubric a PO uses (its guard reads the old version under the lock).
    let r = rel("rubrics/r1.json");
    let rubric = json!({
        "id": "r1", "naam": "Verslag", "subject": "nat", "schoolsoort": ["Havo"],
        "jaarlagen": ["4"], "obs_ids": [],
        "categories": [{"id": "a", "naam": "Theorie", "max": 4, "soort": "normaal",
            "obs_ids": [], "niveaus": [{"min": 0, "max": 2, "uitleg": "x"},
                                       {"min": 3, "max": 4, "uitleg": "y"}]}]
    });
    s.write_json(&r, &rubric, Expect::Any).unwrap();
    s.write_json(
        &rel("2025-2026/exams/po1.json"),
        &json!({ "id": "po1", "title": "PO", "subject": "nat", "kind": "po",
                 "rubric_id": "r1" }),
        Expect::Any,
    )
    .unwrap();
    let out = run_if_due(&s, datetime!(2026-10-31 08:15 UTC), "PC-1").unwrap();
    assert!(matches!(out, Outcome::Written { .. }), "{out:?}");
    for f in [&g, &n, &r] {
        let path = s.physical_path(f).unwrap();
        let mut bytes = fs::read(&path).unwrap();
        bytes[40] ^= 1;
        fs::write(&path, bytes).unwrap();
        assert!(matches!(s.read_json(f), Err(Error::Tampered { .. })));
        if f == &r {
            // Outside a restore the rubric that does not open is still refused.
            assert!(matches!(
                s.write_json(f, &rubric, Expect::Any),
                Err(Error::Tampered { .. })
            ));
        }
        let found = find_intact_copy(&s, f).unwrap().unwrap();
        restore_file(&s, &found.name, f, Some("admin"), SystemTime::now()).unwrap();
    }
    let back = s.read_json(&g).unwrap().unwrap();
    assert_eq!(back["voornaam"], "Eerste");
    assert_eq!(back["_meta"]["rev"], 4, "snapshot rev + 1");
    assert_eq!(back["_meta"]["updatedBy"], "admin");
    assert_eq!(back["pinHash"], "p", "never an account without a PIN");
    assert_eq!(back["recoveryCodeHashes"], json!(["a"]));
    assert_eq!(s.read_json(&n).unwrap().unwrap()["score"], 1);
    assert_eq!(s.read_json(&r).unwrap().unwrap()["naam"], "Verslag");
    assert!(s.tampered_files().is_empty());
    // Once it opens again, the ordinary rules hold (a good stamp is not overwritten).
    let found = find_intact_copy(&s, &g).unwrap().unwrap();
    assert!(matches!(
        restore_file(&s, &found.name, &g, Some("admin"), SystemTime::now()),
        Err(Error::Conflict { .. })
    ));
}

/// Review 54b m1: a snapshot from before the 0.47 normalise run (its `config.json` lacks the
/// marker) is never a source for a restore: it would bring back an older shape.
#[test]
fn a_snapshot_from_before_047_is_not_restored_from() {
    let (_t, s) = setup();
    let g = rel("gebruikers/gebr-1.json");
    s.write_json(
        &g,
        &json!({ "id": "gebr-1", "voornaam": "Oud" }),
        Expect::Any,
    )
    .unwrap();
    let config = s.data_dir().root().join("config.json");
    let marked = fs::read(&config).unwrap();
    let mut old: serde_json::Value = serde_json::from_slice(&marked).unwrap();
    old.as_object_mut()
        .unwrap()
        .remove(crate::storage::NORMALISED_MARKER);
    fs::write(&config, old.to_string()).unwrap();
    run_if_due(&s, datetime!(2026-10-30 08:00 UTC), "PC-1").unwrap();
    fs::write(&config, marked).unwrap();
    put(
        &s,
        "gebruikers/gebr-1.json",
        br#"{"id":"gebr-1","voornaam":"Hand","_meta":{"hash":"0"}}"#,
    );
    assert_eq!(find_intact_copy(&s, &g).unwrap(), None);
    let err = restore_file(&s, "2026-10-30 0800.zip", &g, None, SystemTime::now()).unwrap_err();
    assert!(matches!(err, Error::NotFound { .. }), "{err}");
}

/// What an app does that is older than `minAppVersion` with files of a newer one (M5.4): it reads a
/// field and a folder it does not know, changes nothing, makes no snapshot and restores none.
#[test]
fn a_too_old_app_leaves_what_a_newer_app_wrote() {
    let (_tmp, mut s) = setup();
    s.set_app_version("1.3.0");
    let file = rel("opdrachten/op-1/opdracht.json");
    let unknown = rel("later/x.json");
    let school = |min: &str| format!(r#"{{"naam":"Testschool","minAppVersion":"{min}"}}"#);
    put(&s, "school.json", school("1.3.0").as_bytes());
    put(
        &s,
        file.as_str(),
        br#"{"id":"op-1","naam":"Een","_meta":{"rev":1}}"#,
    );
    let Outcome::Written { name, .. } =
        run_if_due(&s, datetime!(2026-10-30 08:00 UTC), "PC-1").unwrap()
    else {
        panic!("a snapshot while the app may write");
    };

    // A newer app on another PC writes a new field and a new folder, and raises the minimum.
    let newer = br#"{"id":"op-1","naam":"Twee","later":["a"],"_meta":{"rev":2}}"#;
    put(&s, file.as_str(), newer);
    put(&s, unknown.as_str(), br#"{"id":"x"}"#);
    put(&s, "school.json", school("1.5.0").as_bytes());

    let raw = |p: &RelPath| fs::read(s.physical_path(p).unwrap()).unwrap();
    let before = (raw(&file), raw(&unknown), raw(&rel("school.json")));
    assert_eq!(
        s.read_json(&file).unwrap().unwrap()["later"],
        json!(["a"]),
        "reading goes on"
    );

    let code = |e: Error| e.code().to_owned();
    let without = json!({ "id": "op-1", "naam": "Drie" });
    let hash = s.read_json_versioned(&file).unwrap().unwrap().hash;
    for expect in [Expect::Any, Expect::Hash(&hash)] {
        let e = s.write_json(&file, &without, expect).unwrap_err();
        assert_eq!(code(e), "read_only");
    }
    assert_eq!(code(s.delete(&file).unwrap_err()), "read_only");
    assert_eq!(code(s.delete(&unknown).unwrap_err()), "read_only");
    let e = restore_file(&s, &name, &file, Some("admin"), SystemTime::now()).unwrap_err();
    assert_eq!(code(e), "read_only");
    // Else the old minimum, and with it writing, would come back.
    let e = restore_file(
        &s,
        &name,
        &rel("school.json"),
        Some("admin"),
        SystemTime::now(),
    )
    .unwrap_err();
    assert_eq!(code(e), "read_only");
    let e = run_if_due(&s, datetime!(2026-12-30 08:00 UTC), "PC-1").unwrap_err();
    assert_eq!(code(e), "read_only");
    assert_eq!(names(&s), [name]);

    assert_eq!(
        (raw(&file), raw(&unknown), raw(&rel("school.json"))),
        before,
        "every file as the newer app wrote it"
    );
}
