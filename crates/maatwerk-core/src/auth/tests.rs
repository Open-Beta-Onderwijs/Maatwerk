// SPDX-License-Identifier: AGPL-3.0-or-later

use std::time::{Duration, Instant, SystemTime};

use serde_json::{Value, json};

use super::*;
use crate::storage::Expect;

fn setup() -> (tempfile::TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let storage =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    for (id, admin) in [("admin", true), ("gebr-1", false), ("gebr-2", false)] {
        let user = json!({ "id": id, "voornaam": id, "isAdmin": admin, "actief": true,
                           "_meta": { "rev": 1 } });
        storage
            .write_json(&user_path(id).unwrap(), &user, Expect::Any)
            .unwrap();
    }
    (tmp, storage)
}

fn user(s: &Storage, id: &str) -> Value {
    s.read_json(&user_path(id).unwrap()).unwrap().unwrap()
}

#[test]
fn a_new_pin_is_five_to_eight_digits() {
    for ok in ["12345", "12345678", "00000"] {
        assert!(check_pin_format(ok).is_ok(), "{ok}");
    }
    // Decision 220: 4 digits no longer for a new PIN.
    for bad in [
        "1234",
        "0000",
        "123",
        "123456789",
        "12a45",
        " 12345",
        "１２３４５",
        "",
    ] {
        assert!(check_pin_format(bad).is_err(), "{bad}");
    }
}

#[test]
fn decision_220_a_stored_four_digit_pin_still_logs_in() {
    let (_t, s) = setup();
    let rel = user_path("gebr-1").unwrap();
    let mut u = user(&s, "gebr-1");
    u[PIN_FIELD] = json!(hash_secret("1234").unwrap());
    s.write_json(&rel, &u, Expect::Any).unwrap();
    let auth = Auth::new();
    assert_eq!(
        auth.verify_pin(&s, "gebr-1", "1234", Instant::now())
            .unwrap(),
        Check::Ok
    );
    // A change to another 4-digit PIN is refused.
    let err = auth
        .change_pin(&s, "1234", "4321", Instant::now(), SystemTime::now())
        .unwrap_err();
    assert!(err.to_string().contains("5 tot 8"), "{err}");
}

#[test]
fn hashes_are_salted_argon2id_and_verify() {
    let a = hash_secret("12345").unwrap();
    let b = hash_secret("12345").unwrap();
    assert!(a.starts_with("$argon2id$"), "{a}");
    assert_ne!(a, b, "a fresh salt each time");
    assert!(verify_secret("12345", &a));
    assert!(!verify_secret("12346", &a));
    assert!(!verify_secret("12345", "not a hash"));
}

#[test]
fn recovery_codes_are_ten_distinct_readable_codes() {
    let codes = new_recovery_codes();
    assert_eq!(codes.len(), RECOVERY_CODES);
    let unique: std::collections::BTreeSet<_> = codes.iter().collect();
    assert_eq!(unique.len(), RECOVERY_CODES);
    for c in &codes {
        assert_eq!(c.len(), 9, "{c}");
        assert_eq!(&c[4..5], "-");
        assert!(
            c.chars()
                .all(|ch| ch == '-' || CODE_ALPHABET.contains(&(ch as u8)))
        );
    }
    assert_eq!(canonical_code(" abcd efgh "), "ABCD-EFGH");
}

#[test]
fn the_delay_grows_per_wrong_attempt_up_to_a_minute() {
    let secs: Vec<u64> = (1..=9).map(|n| delay_after(n).as_secs()).collect();
    assert_eq!(secs, [0, 2, 4, 8, 16, 32, 60, 60, 60]);
}

#[test]
fn first_pin_then_login_and_no_second_first_pin() {
    let (_t, s) = setup();
    let auth = Auth::new();
    let now = Instant::now();
    assert_eq!(
        auth.verify_pin(&s, "gebr-1", "12345", now).unwrap(),
        Check::NoPin
    );
    assert_eq!(auth.session(), None);

    let set = auth
        .set_first_pin(&s, "gebr-1", "12345", SystemTime::now())
        .unwrap();
    assert!(set.recovery_codes.is_none(), "teachers get no codes");
    assert_eq!(auth.session().as_deref(), Some("gebr-1"));
    let mut u = user(&s, "gebr-1");
    u["_meta"].as_object_mut().unwrap().remove("hash"); // stamped on write
    assert_eq!(u, set.user);
    assert_eq!(u["_meta"]["rev"], 2);
    assert_eq!(u["_meta"]["updatedBy"], "gebr-1");
    assert!(u[PIN_FIELD].as_str().unwrap().starts_with("$argon2id$"));
    assert!(!u.to_string().contains("12345"));

    auth.logout();
    let err = auth
        .set_first_pin(&s, "gebr-1", "99999", SystemTime::now())
        .unwrap_err();
    // Set on another PC meanwhile: the UI recognises the code, not the text (review 1.0 m52).
    assert!(
        matches!(&err, Error::Conflict { path, .. } if path == "gebruikers/gebr-1.json"),
        "{err:?}"
    );
    assert_eq!(err.code(), "conflict");
    assert_eq!(
        auth.verify_pin(&s, "gebr-1", "12345", now).unwrap(),
        Check::Ok
    );
    assert_eq!(auth.session().as_deref(), Some("gebr-1"));
}

#[test]
fn wrong_pins_are_throttled_per_user() {
    let (_t, s) = setup();
    let auth = Auth::new();
    auth.set_first_pin(&s, "gebr-1", "12345", SystemTime::now())
        .unwrap();
    auth.set_first_pin(&s, "gebr-2", "54321", SystemTime::now())
        .unwrap();
    auth.logout();
    let t0 = Instant::now();
    assert_eq!(
        auth.verify_pin(&s, "gebr-1", "00000", t0).unwrap(),
        Check::Wrong {
            retry_after: Duration::ZERO
        }
    );
    assert_eq!(
        auth.verify_pin(&s, "gebr-1", "00000", t0).unwrap(),
        Check::Wrong {
            retry_after: Duration::from_secs(2)
        }
    );
    // Too soon: not even checked, also with the right PIN.
    assert_eq!(
        auth.verify_pin(&s, "gebr-1", "12345", t0 + Duration::from_secs(1))
            .unwrap(),
        Check::Wait {
            retry_after: Duration::from_secs(1)
        }
    );
    assert_eq!(auth.session(), None);
    // Another user is not delayed.
    assert_eq!(
        auth.verify_pin(&s, "gebr-2", "54321", t0).unwrap(),
        Check::Ok
    );
    // After the wait the right PIN works and clears the count.
    let t1 = t0 + Duration::from_secs(2);
    assert_eq!(
        auth.verify_pin(&s, "gebr-1", "12345", t1).unwrap(),
        Check::Ok
    );
    assert_eq!(
        auth.verify_pin(&s, "gebr-1", "00000", t1).unwrap(),
        Check::Wrong {
            retry_after: Duration::ZERO
        }
    );
}

#[test]
fn deactivated_users_cannot_log_in() {
    let (_t, s) = setup();
    let mut u = user(&s, "gebr-1");
    u["actief"] = json!(false);
    s.write_json(&user_path("gebr-1").unwrap(), &u, Expect::Any)
        .unwrap();
    let auth = Auth::new();
    assert!(
        auth.verify_pin(&s, "gebr-1", "12345", Instant::now())
            .is_err()
    );
    assert!(
        auth.set_first_pin(&s, "gebr-1", "12345", SystemTime::now())
            .is_err()
    );
}

#[test]
fn change_pin_needs_the_current_pin() {
    let (_t, s) = setup();
    let auth = Auth::new();
    let now = Instant::now();
    assert!(
        auth.change_pin(&s, "12345", "54321", now, SystemTime::now())
            .is_err()
    );
    auth.set_first_pin(&s, "gebr-1", "12345", SystemTime::now())
        .unwrap();
    let (check, written) = auth
        .change_pin(&s, "11111", "54321", now, SystemTime::now())
        .unwrap();
    assert!(matches!(check, Check::Wrong { .. }));
    assert!(written.is_none());
    let later = now + Duration::from_secs(5);
    let (check, written) = auth
        .change_pin(&s, "12345", "54321", later, SystemTime::now())
        .unwrap();
    assert_eq!(check, Check::Ok);
    assert_eq!(written.unwrap()["_meta"]["rev"], 3);
    assert_eq!(
        auth.verify_pin(&s, "gebr-1", "54321", later).unwrap(),
        Check::Ok
    );
}

#[test]
fn only_the_logged_in_admin_resets_a_teachers_pin() {
    let (_t, s) = setup();
    let auth = Auth::new();
    auth.set_first_pin(&s, "gebr-1", "12345", SystemTime::now())
        .unwrap();
    // A teacher cannot reset.
    let err = auth
        .reset_pin(&s, "gebr-2", None, SystemTime::now())
        .unwrap_err();
    assert!(err.to_string().contains("beheerder"), "{err}");
    auth.logout();
    let err = auth
        .reset_pin(&s, "gebr-1", None, SystemTime::now())
        .unwrap_err()
        .to_string();
    assert!(err.contains("Niet ingelogd"), "{err}");

    let admin = auth
        .set_first_pin(&s, "admin", "99999", SystemTime::now())
        .unwrap();
    assert_eq!(admin.recovery_codes.as_ref().unwrap().len(), RECOVERY_CODES);
    assert!(
        auth.reset_pin(&s, "admin", None, SystemTime::now())
            .is_err(),
        "not self"
    );
    let u = auth
        .reset_pin(&s, "gebr-1", None, SystemTime::now())
        .unwrap();
    assert!(u.get(PIN_FIELD).is_none());
    assert_eq!(u["_meta"]["updatedBy"], "admin");
    assert_eq!(
        auth.verify_pin(&s, "gebr-1", "12345", Instant::now())
            .unwrap(),
        Check::NoPin
    );
}

#[test]
fn a_recovery_code_works_once_and_sets_a_new_pin() {
    let (_t, s) = setup();
    let auth = Auth::new();
    let set = auth
        .set_first_pin(&s, "admin", "99999", SystemTime::now())
        .unwrap();
    let codes = set.recovery_codes.unwrap();
    let stored = user(&s, "admin")[RECOVERY_FIELD]
        .as_array()
        .unwrap()
        .clone();
    assert_eq!(stored.len(), RECOVERY_CODES);
    assert!(
        !stored
            .iter()
            .any(|h| codes.contains(&h.as_str().unwrap().to_owned()))
    );
    auth.logout();

    let now = Instant::now();
    let (check, _) = auth
        .recover(&s, "admin", "AAAA-AAAA", "11111", now, SystemTime::now())
        .unwrap();
    assert!(matches!(check, Check::Wrong { .. }));
    // Typed in lower case without the dash.
    let typed = codes[3].replace('-', "").to_lowercase();
    let (check, written) = auth
        .recover(&s, "admin", &typed, "11111", now, SystemTime::now())
        .unwrap();
    assert_eq!(check, Check::Ok);
    assert_eq!(
        written.unwrap()[RECOVERY_FIELD].as_array().unwrap().len(),
        9
    );
    assert_eq!(auth.session().as_deref(), Some("admin"));
    assert_eq!(
        auth.verify_pin(&s, "admin", "11111", now + Duration::from_secs(9))
            .unwrap(),
        Check::Ok
    );
    let (check, _) = auth
        .recover(
            &s,
            "admin",
            &codes[3],
            "22222",
            now + Duration::from_secs(9),
            SystemTime::now(),
        )
        .unwrap();
    assert!(matches!(check, Check::Wrong { .. }), "used up");
    // Teachers have no codes.
    assert!(
        auth.recover(&s, "gebr-1", &codes[4], "22222", now, SystemTime::now())
            .is_err()
    );
}

#[test]
fn renewing_codes_replaces_them_all() {
    let (_t, s) = setup();
    let auth = Auth::new();
    let old = auth
        .set_first_pin(&s, "admin", "99999", SystemTime::now())
        .unwrap()
        .recovery_codes
        .unwrap();
    let now = Instant::now();
    let (check, set) = auth
        .renew_recovery_codes(&s, "99999", now, SystemTime::now())
        .unwrap();
    assert_eq!(check, Check::Ok);
    let new = set.unwrap().recovery_codes.unwrap();
    assert_eq!(new.len(), RECOVERY_CODES);
    auth.logout();
    let (check, _) = auth
        .recover(&s, "admin", &old[0], "11111", now, SystemTime::now())
        .unwrap();
    assert!(matches!(check, Check::Wrong { .. }));
    let (check, _) = auth
        .recover(&s, "admin", &new[0], "11111", now, SystemTime::now())
        .unwrap();
    assert_eq!(check, Check::Ok);
}

#[test]
fn the_cli_reset_clears_admin_pins_and_codes_only() {
    let (_t, s) = setup();
    let auth = Auth::new();
    auth.set_first_pin(&s, "admin", "99999", SystemTime::now())
        .unwrap();
    auth.set_first_pin(&s, "gebr-1", "12345", SystemTime::now())
        .unwrap();
    assert_eq!(
        reset_admin_pins(&s, None, SystemTime::now()).unwrap(),
        ["admin"]
    );
    let a = user(&s, "admin");
    assert!(a.get(PIN_FIELD).is_none() && a.get(RECOVERY_FIELD).is_none());
    assert_eq!(a["_meta"]["updatedBy"], Value::Null);
    assert!(user(&s, "gebr-1").get(PIN_FIELD).is_some());
}

#[test]
fn user_ids_must_be_plain_file_ids() {
    for bad in ["", "../x", "a/b", "a.b", "a b"] {
        assert!(user_path(bad).is_err(), "{bad}");
    }
}

#[test]
fn a_deactivated_admin_cannot_use_a_recovery_code() {
    let (_t, s) = setup();
    let auth = Auth::new();
    let codes = auth
        .set_first_pin(&s, "admin", "99999", SystemTime::now())
        .unwrap()
        .recovery_codes
        .unwrap();
    auth.logout();
    let mut u = user(&s, "admin");
    u["actief"] = json!(false);
    // The only admin: the guard refuses this (M2.1); two PCs can still leave it so.
    crate::locks::unlocked(|| s.write_json(&user_path("admin").unwrap(), &u, Expect::Any)).unwrap();
    let err = (auth.recover(
        &s,
        "admin",
        &codes[0],
        "11111",
        Instant::now(),
        SystemTime::now(),
    ))
    .unwrap_err()
    .to_string();
    assert!(err.contains("gedeactiveerd"), "{err}");
    let err = auth.require_admin(&s).unwrap_err().to_string();
    assert!(err.contains("Niet ingelogd"), "{err}");
}

/// Step 15: the teacher's `preferences` (theme, accent, active year; PLAN-2 decisions 3 and 15)
/// and any other field a newer app adds survive every PIN write, which edits the JSON object.
#[test]
fn pin_writes_keep_preferences_and_unknown_fields() {
    let (_t, s) = setup();
    let prefs = json!({ "theme": "dark", "accent": "groen", "activeYear": "2025-2026" });
    let mut u = user(&s, "gebr-1");
    u["preferences"] = prefs.clone();
    u["futureField"] = json!({ "x": 1 });
    s.write_json(&user_path("gebr-1").unwrap(), &u, Expect::Any)
        .unwrap();
    let auth = Auth::new();
    auth.set_first_pin(&s, "gebr-1", "12345", SystemTime::now())
        .unwrap();
    let later = Instant::now() + Duration::from_secs(5);
    auth.change_pin(&s, "12345", "54321", later, SystemTime::now())
        .unwrap();
    let after = user(&s, "gebr-1");
    assert_eq!(after["preferences"], prefs);
    assert_eq!(after["futureField"], json!({ "x": 1 }));
}

#[test]
fn a_login_carries_the_role_chosen_and_checks_it() {
    let (_t, s) = setup();
    s.write_json(
        &RelPath::parse("school.json").unwrap(),
        &json!({ "naam": "S", "secties": { "nat": { "secretaris": "gebr-2" } } }),
        Expect::Any,
    )
    .unwrap();
    let auth = Auth::new();
    auth.set_first_pin(&s, "gebr-1", "12345", SystemTime::now())
        .unwrap();
    auth.set_first_pin(&s, "gebr-2", "54321", SystemTime::now())
        .unwrap();
    let now = Instant::now();
    // gebr-1 is no bestuur of nat: refused after the right PIN, nobody logged in.
    auth.logout();
    let err = auth
        .verify_pin_as(&s, "gebr-1", Role::Bestuur("nat".into()), "12345", now)
        .unwrap_err();
    assert_eq!(err.code(), "invalid_argument");
    assert_eq!(auth.current(), None);
    assert_eq!(
        auth.verify_pin_as(&s, "gebr-2", Role::Bestuur("nat".into()), "54321", now)
            .unwrap(),
        Check::Ok
    );
    assert_eq!(
        auth.current(),
        Some(Session {
            user_id: "gebr-2".into(),
            role: Role::Bestuur("nat".into())
        })
    );
    // A teacher cannot log in as the admin.
    assert!(
        auth.verify_pin_as(&s, "gebr-1", Role::Beheer, "12345", now)
            .is_err()
    );
    // A PIN change keeps the role.
    auth.verify_pin_as(&s, "gebr-2", Role::Bestuur("nat".into()), "54321", now)
        .unwrap();
    auth.change_pin(&s, "54321", "65432", now, SystemTime::now())
        .unwrap();
    assert_eq!(auth.current().unwrap().role, Role::Bestuur("nat".into()));
}

#[test]
fn a_login_leaves_min_app_version_at_the_folder_floor() {
    // The score lock's raise to 0.26 is below the folder floor (decision 228, review 1.0 m31):
    // a login no longer writes school.json.
    let (_t, s) = setup();
    let school = RelPath::parse("school.json").unwrap();
    s.write_json(
        &school,
        &json!({ "naam": "S", "minAppVersion": "0.47.0" }),
        Expect::Any,
    )
    .unwrap();
    let before = s.read_json(&school).unwrap().unwrap();
    let auth = Auth::new();
    auth.set_first_pin(&s, "gebr-1", "12345", SystemTime::now())
        .unwrap();
    assert_eq!(s.read_json(&school).unwrap().unwrap(), before);
}

#[test]
fn the_default_login_role_is_beheer_for_the_admin() {
    let (_t, s) = setup();
    let auth = Auth::new();
    auth.set_first_pin(&s, "admin", "99999", SystemTime::now())
        .unwrap();
    assert_eq!(auth.current().unwrap().role, Role::Beheer);
    auth.set_first_pin(&s, "gebr-1", "12345", SystemTime::now())
        .unwrap();
    assert_eq!(auth.current().unwrap().role, Role::Docent(None));
}

#[test]
fn review_1_0_m4_the_attempt_counter_survives_a_restart() {
    let (t, s) = setup();
    let file = t.path().join("app").join("pin-pogingen.json");
    let mut u = user(&s, "gebr-1");
    u[PIN_FIELD] = json!(hash_secret("12345").unwrap());
    s.write_json(&user_path("gebr-1").unwrap(), &u, Expect::Any)
        .unwrap();

    let auth = Auth::persistent(file.clone());
    let start = Instant::now();
    for i in 0..3 {
        // Ten seconds apart, past each delay: every attempt counts.
        let at = start + Duration::from_secs(10 * i);
        let wrong = auth.verify_pin(&s, "gebr-1", "00000", at).unwrap();
        assert!(matches!(wrong, Check::Wrong { .. }), "{wrong:?}");
    }
    drop(auth);

    // A restart: the third wrong attempt still makes the next one wait (4 s).
    let restarted = Auth::persistent(file.clone());
    let wait = restarted
        .verify_pin(&s, "gebr-1", "12345", Instant::now())
        .unwrap();
    assert!(matches!(wait, Check::Wait { .. }), "{wait:?}");
    let later = Instant::now() + Duration::from_secs(5);
    assert_eq!(
        restarted.verify_pin(&s, "gebr-1", "00000", later).unwrap(),
        Check::Wrong {
            retry_after: delay_after(4)
        },
        "the count went on from 3"
    );

    // A right PIN clears it, also for the next start.
    let later = later + Duration::from_secs(10);
    assert_eq!(
        restarted.verify_pin(&s, "gebr-1", "12345", later).unwrap(),
        Check::Ok
    );
    let again = Auth::persistent(file.clone());
    assert_eq!(
        again
            .verify_pin(&s, "gebr-1", "00000", Instant::now())
            .unwrap(),
        Check::Wrong {
            retry_after: delay_after(1)
        }
    );

    // A damaged file starts empty instead of failing the login.
    std::fs::write(&file, b"{ not json").unwrap();
    let damaged = Auth::persistent(file);
    assert_eq!(
        damaged
            .verify_pin(&s, "gebr-1", "12345", Instant::now())
            .unwrap(),
        Check::Ok
    );
}

/// Ultrareview 1.0 (2): an attempt from before this PC started (`Instant` cannot go back that
/// far on Windows and macOS) is long past its delay; only the count goes on.
#[test]
fn an_attempt_older_than_the_uptime_is_expired() {
    let (t, s) = setup();
    let file = t.path().join("pin-pogingen.json");
    let mut u = user(&s, "gebr-1");
    u[PIN_FIELD] = json!(hash_secret("12345").unwrap());
    s.write_json(&user_path("gebr-1").unwrap(), &u, Expect::Any)
        .unwrap();
    // 1970: before any PC's start.
    std::fs::write(&file, r#"{ "pin:gebr-1": { "count": 9, "lastMs": 1 } }"#).unwrap();
    let verify = |pin: &str| {
        Auth::persistent(file.clone())
            .verify_pin(&s, "gebr-1", pin, Instant::now())
            .unwrap()
    };
    assert_eq!(
        verify("00000"),
        Check::Wrong {
            retry_after: delay_after(10)
        }
    );
    std::fs::write(&file, r#"{ "pin:gebr-1": { "count": 9, "lastMs": 1 } }"#).unwrap();
    assert_eq!(verify("12345"), Check::Ok);
}

/// Review 1.0 m12: one admin rule, the login's role (`beheer`, still holding), and one code,
/// `forbidden`. An admin who logged in as a docent of a vak is not the admin for that login.
#[test]
fn require_admin_checks_the_login_role_and_refuses_with_forbidden() {
    let (_t, s) = setup();
    let mut admin = user(&s, "admin");
    admin["vakken"] = json!(["nat"]);
    s.write_json(&user_path("admin").unwrap(), &admin, Expect::Any)
        .unwrap();
    let auth = Auth::new();
    assert_eq!(auth.require_admin(&s).unwrap_err().code(), "forbidden");
    auth.set_first_pin(&s, "admin", "12345", SystemTime::now())
        .unwrap();
    assert_eq!(auth.require_admin(&s).unwrap(), "admin");
    auth.logout();
    let now = Instant::now();
    auth.verify_pin_as(&s, "admin", Role::Docent(Some("nat".into())), "12345", now)
        .unwrap();
    let err = auth.require_admin(&s).unwrap_err();
    assert_eq!(err.code(), "forbidden", "{err}");
    let err = auth
        .reset_pin(&s, "gebr-1", None, SystemTime::now())
        .unwrap_err();
    assert_eq!(err.code(), "forbidden", "{err}");
    // A docent is refused with the same code.
    auth.logout();
    auth.set_first_pin(&s, "gebr-1", "12345", SystemTime::now())
        .unwrap();
    assert_eq!(auth.require_admin(&s).unwrap_err().code(), "forbidden");
}

/// An app older than `minAppVersion` is read-only, but a teacher still logs in; a PIN is not changed.
#[test]
fn a_too_old_app_still_logs_in() {
    let (_t, mut s) = setup();
    let mut u = user(&s, "gebr-1");
    u[PIN_FIELD] = json!(hash_secret("12345").unwrap());
    s.write_json(&user_path("gebr-1").unwrap(), &u, Expect::Any)
        .unwrap();
    let school = crate::paths::RelPath::parse("school.json").unwrap();
    s.write_json(&school, &json!({ "minAppVersion": "1.5.0" }), Expect::Any)
        .unwrap();
    s.set_app_version("1.3.0");

    let auth = Auth::new();
    let now = Instant::now();
    assert_eq!(
        auth.verify_pin(&s, "gebr-1", "12345", now).unwrap(),
        Check::Ok
    );
    let err = auth
        .change_pin(&s, "12345", "54321", now, SystemTime::now())
        .unwrap_err();
    assert_eq!(err.code(), "read_only");
}
