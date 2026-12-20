// SPDX-License-Identifier: AGPL-3.0-or-later

//! Several admins (M2.1): a new admin with a temporary PIN, the forced change, the reset of an
//! admin's PIN, the guard that keeps one admin who can log in, and the CLI's way back in.

use std::sync::{Arc, Barrier};
use std::time::{Instant, SystemTime};

use serde_json::{Value, json};

use super::*;
use crate::auth::admins::{AdminEntry, PinState, list_admins};
use crate::auth::{
    Auth, Check, NewAdmin, RECOVERY_CODES, RECOVERY_FIELD, reset_admin_pins, user_path,
};
use crate::rights::{Role, Session, check_json_write, public_user, with_stored_pin_fields};
use crate::storage::Expect;

const ADMIN_PIN: &str = "11111";
const TEMP: &str = "24680";

/// The seeded `admin` with a PIN of its own (logged in on the returned `Auth`), and a teacher.
fn setup() -> (tempfile::TempDir, Storage, Auth) {
    let tmp = tempfile::tempdir().unwrap();
    let storage =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    for (id, admin) in [("admin", true), ("gebr-1", false)] {
        let user = json!({ "id": id, "voornaam": id, "afkorting": "X", "isAdmin": admin,
                           "actief": true, "vakken": ["nat"], "_meta": { "rev": 1 } });
        storage
            .write_json(&user_path(id).unwrap(), &user, Expect::Any)
            .unwrap();
    }
    let auth = Auth::new();
    auth.set_first_pin(&storage, "admin", ADMIN_PIN, SystemTime::now())
        .unwrap();
    (tmp, storage, auth)
}

fn user(s: &Storage, id: &str) -> Value {
    s.read_json(&user_path(id).unwrap()).unwrap().unwrap()
}

fn obj(v: &Value) -> &Map<String, Value> {
    v.as_object().unwrap()
}

fn new_admin(voornaam: &str) -> NewAdmin {
    NewAdmin {
        voornaam: voornaam.into(),
        tussenvoegsel: "van".into(),
        achternaam: "Dam".into(),
        afkorting: "DAM".into(),
        kleur: "#336699".into(),
    }
}

/// A second admin made by `auth` (logged in as an admin), with the temporary PIN [`TEMP`].
fn add_admin(s: &Storage, auth: &Auth, voornaam: &str) -> String {
    let written = auth
        .create_admin(s, &new_admin(voornaam), TEMP, SystemTime::now())
        .unwrap();
    written["id"].as_str().unwrap().to_owned()
}

/// `id` changes the temporary PIN to `pin` (logs in on a fresh `Auth`, with the default role).
fn change_temp(s: &Storage, id: &str, pin: &str) {
    let (check, set) = Auth::new()
        .change_temporary_pin(s, id, None, TEMP, pin, Instant::now(), SystemTime::now())
        .unwrap();
    assert_eq!(check, Check::Ok);
    assert!(set.is_some());
}

/// Writes `id` with `actief` as the UI's generic write does (the guard runs in `write_json`).
fn set_active(s: &Storage, id: &str, active: bool) -> crate::Result<String> {
    let mut u = user(s, id);
    u["actief"] = json!(active);
    s.write_json(&user_path(id).unwrap(), &u, Expect::Any)
}

fn is_admin_guard(r: crate::Result<String>) -> bool {
    matches!(&r, Err(Error::EditLocked { message, .. }) if message.contains("andere actieve beheerder"))
}

#[test]
fn an_admin_makes_an_admin_with_every_vak_and_a_temporary_pin() {
    let (_t, s, auth) = setup();
    let id = add_admin(&s, &auth, " Anna ");
    assert!(id.starts_with("gebr-"), "{id}");
    let u = user(&s, &id);
    assert_eq!(u["voornaam"], "Anna");
    assert_eq!(u["isAdmin"], true);
    assert_eq!(u["actief"], true);
    assert_eq!(u["vakken"], json!(["nat", "bio", "schk", "wi"]));
    assert_eq!(u["_meta"]["updatedBy"], "admin");
    assert!(has_temporary_pin(obj(&u)));
    assert!(!counts(obj(&u)), "a temporary PIN does not count");
    // The UI sees flags, never the hashes.
    let public = public_user(u);
    assert_eq!(public["hasPin"], true);
    assert_eq!(public["hasTemporaryPin"], true);
    assert!(public.get(TEMP_PIN_FIELD).is_none());
    assert!(public.get(PIN_FIELD).is_none());
    // Two in the same ms get different ids.
    let at = SystemTime::now();
    let a = auth.create_admin(&s, &new_admin("B"), TEMP, at).unwrap();
    let b = auth.create_admin(&s, &new_admin("C"), TEMP, at).unwrap();
    assert_ne!(a["id"], b["id"]);
}

#[test]
fn only_an_admin_makes_an_admin_and_the_input_is_checked() {
    let (_t, s, auth) = setup();
    let at = SystemTime::now();
    for (bad, pin, msg) in [
        (
            NewAdmin {
                voornaam: " ".into(),
                ..new_admin("x")
            },
            TEMP,
            "voornaam",
        ),
        (
            NewAdmin {
                afkorting: "".into(),
                ..new_admin("x")
            },
            TEMP,
            "afkorting",
        ),
        (
            NewAdmin {
                kleur: "rood".into(),
                ..new_admin("x")
            },
            TEMP,
            "kleur",
        ),
        (new_admin("x"), "1234", "5 tot 8"),
    ] {
        let err = auth
            .create_admin(&s, &bad, pin, at)
            .unwrap_err()
            .to_string();
        assert!(err.contains(msg), "{err}");
    }
    let teacher = Auth::new();
    teacher.set_first_pin(&s, "gebr-1", "12345", at).unwrap();
    let err = teacher
        .create_admin(&s, &new_admin("x"), TEMP, at)
        .unwrap_err();
    assert_eq!(err.code(), "forbidden", "{err}");
}

#[test]
fn a_temporary_pin_only_allows_the_forced_change_then_gives_codes() {
    let (_t, s, auth) = setup();
    let id = add_admin(&s, &auth, "Anna");
    let anna = Auth::new();
    let now = Instant::now();
    assert_eq!(
        anna.verify_pin(&s, &id, TEMP, now).unwrap(),
        Check::MustChange
    );
    assert_eq!(anna.session(), None, "not logged in with a temporary PIN");
    assert!(matches!(
        anna.verify_pin(&s, &id, "99999", now).unwrap(),
        Check::Wrong { .. }
    ));
    // Not the temporary PIN again; a wrong temporary PIN changes nothing.
    let err = anna
        .change_temporary_pin(
            &s,
            &id,
            Some(Role::Beheer),
            TEMP,
            TEMP,
            now,
            SystemTime::now(),
        )
        .unwrap_err();
    assert!(err.to_string().contains("niet de tijdelijke"), "{err}");
    let later = now + std::time::Duration::from_secs(120);
    let (check, set) = anna
        .change_temporary_pin(
            &s,
            &id,
            Some(Role::Beheer),
            "13579",
            "22222",
            later,
            SystemTime::now(),
        )
        .unwrap();
    assert!(matches!(check, Check::Wrong { .. }));
    assert!(set.is_none());

    let later = later + std::time::Duration::from_secs(120);
    let (check, set) = anna
        .change_temporary_pin(
            &s,
            &id,
            Some(Role::Beheer),
            TEMP,
            "22222",
            later,
            SystemTime::now(),
        )
        .unwrap();
    assert_eq!(check, Check::Ok);
    let set = set.unwrap();
    assert_eq!(set.recovery_codes.as_ref().unwrap().len(), RECOVERY_CODES);
    assert_eq!(anna.session().as_deref(), Some(id.as_str()));
    let u = user(&s, &id);
    assert!(u.get(TEMP_PIN_FIELD).is_none());
    assert_eq!(u[RECOVERY_FIELD].as_array().unwrap().len(), RECOVERY_CODES);
    assert!(counts(obj(&u)));
    anna.logout();
    assert_eq!(anna.verify_pin(&s, &id, "22222", later).unwrap(), Check::Ok);
    // Done once: the change is refused now.
    let err = anna
        .change_temporary_pin(
            &s,
            &id,
            Some(Role::Beheer),
            "22222",
            "33333",
            later,
            SystemTime::now(),
        )
        .unwrap_err();
    assert!(err.to_string().contains("niet tijdelijk"), "{err}");
}

#[test]
fn review_m2_1_m1_a_reset_after_the_check_refuses_the_change() {
    // The old temporary PIN was checked; another admin resets it before the write. The newer
    // temporary PIN must stay, and no codes are made for the holder of the old one.
    let (_t, s, auth) = setup();
    let id = add_admin(&s, &auth, "Anna");
    let newer = "97531";
    let target = id.clone();
    crate::auth::AFTER_TEMP_CHECK.with(|hook| {
        *hook.borrow_mut() = Some(Box::new(move |s: &Storage| {
            let admin = Auth::new();
            assert_eq!(
                admin
                    .verify_pin(s, "admin", ADMIN_PIN, Instant::now())
                    .unwrap(),
                Check::Ok
            );
            admin
                .reset_pin(s, &target, Some(newer), SystemTime::now())
                .unwrap();
        }));
    });
    let err = Auth::new()
        .change_temporary_pin(
            &s,
            &id,
            Some(Role::Beheer),
            TEMP,
            "22222",
            Instant::now(),
            SystemTime::now(),
        )
        .unwrap_err();
    assert!(err.to_string().contains("intussen gewijzigd"), "{err}");
    let u = user(&s, &id);
    assert!(has_temporary_pin(obj(&u)));
    assert!(
        u.get(RECOVERY_FIELD)
            .is_none_or(|c| c.as_array().is_some_and(Vec::is_empty))
    );
    assert_eq!(
        Auth::new()
            .verify_pin(&s, &id, newer, Instant::now())
            .unwrap(),
        Check::MustChange
    );
}

#[test]
fn a_mark_left_by_an_older_app_does_not_count() {
    // An app without the field (1.1) changes `pinHash` and leaves `pinTemporary`.
    let (_t, s, auth) = setup();
    let id = add_admin(&s, &auth, "Anna");
    let mut u = user(&s, &id);
    u[PIN_FIELD] = json!(crate::auth::hash_secret("22222").unwrap());
    s.write_json(&user_path(&id).unwrap(), &u, Expect::Any)
        .unwrap();
    let u = user(&s, &id);
    assert!(u.get(TEMP_PIN_FIELD).is_some());
    assert!(!has_temporary_pin(obj(&u)));
    assert!(counts(obj(&u)));
    assert_eq!(
        Auth::new()
            .verify_pin(&s, &id, "22222", Instant::now())
            .unwrap(),
        Check::Ok
    );
}

#[test]
fn an_admins_pin_reset_sets_a_temporary_pin_a_teachers_removes_it() {
    let (_t, s, auth) = setup();
    let id = add_admin(&s, &auth, "Anna");
    change_temp(&s, &id, "22222");
    let codes_before = user(&s, &id)[RECOVERY_FIELD].clone();
    let at = SystemTime::now();
    let err = auth.reset_pin(&s, &id, None, at).unwrap_err().to_string();
    assert!(err.contains("tijdelijke pincode"), "{err}");
    let err = auth
        .reset_pin(&s, &id, Some("123"), at)
        .unwrap_err()
        .to_string();
    assert!(err.contains("5 tot 8"), "{err}");
    auth.reset_pin(&s, &id, Some(TEMP), at).unwrap();
    let u = user(&s, &id);
    assert!(has_temporary_pin(obj(&u)));
    assert_eq!(
        u[RECOVERY_FIELD], codes_before,
        "the codes stay until the change"
    );
    assert_eq!(
        Auth::new()
            .verify_pin(&s, &id, TEMP, Instant::now())
            .unwrap(),
        Check::MustChange
    );
    // A teacher: no temporary PIN, the PIN is removed as before.
    let err = auth
        .reset_pin(&s, "gebr-1", Some(TEMP), at)
        .unwrap_err()
        .to_string();
    assert!(err.contains("Alleen een beheerder"), "{err}");
}

#[test]
fn the_last_admin_with_an_own_pin_is_not_deactivated() {
    let (_t, s, auth) = setup();
    assert!(
        is_admin_guard(set_active(&s, "admin", false)),
        "the only admin"
    );
    // Another admin with only a temporary PIN does not count yet.
    let id = add_admin(&s, &auth, "Anna");
    assert!(is_admin_guard(set_active(&s, "admin", false)));
    // Nor may the own PIN be reset to a temporary one by anyone else then.
    change_temp(&s, &id, "22222");
    assert_eq!(counted_admins(&s).unwrap().len(), 2);
    set_active(&s, "admin", false).unwrap();
    assert!(
        is_admin_guard(set_active(&s, &id, false)),
        "now Anna is the last"
    );
    // Activating again, and other changes to the last admin, pass.
    let mut u = user(&s, &id);
    u["kleur"] = json!("#112233");
    s.write_json(&user_path(&id).unwrap(), &u, Expect::Any)
        .unwrap();
    set_active(&s, "admin", true).unwrap();
    set_active(&s, &id, false).unwrap();
}

#[test]
fn an_admins_temporary_reset_keeps_another_admin_who_counts() {
    let (_t, s, auth) = setup();
    let id = add_admin(&s, &auth, "Anna");
    change_temp(&s, &id, "22222");
    // Anna, logged in, resets the seeded admin: Anna still counts, so it passes.
    let anna = Auth::new();
    anna.verify_pin(&s, &id, "22222", Instant::now()).unwrap();
    anna.reset_pin(&s, "admin", Some(TEMP), SystemTime::now())
        .unwrap();
    assert_eq!(counted_admins(&s).unwrap(), std::slice::from_ref(&id));
    assert!(is_admin_guard(set_active(&s, &id, false)));
}

#[test]
fn two_writes_on_one_pc_cannot_deactivate_each_other() {
    let (tmp, s, auth) = setup();
    let id = add_admin(&s, &auth, "Anna");
    change_temp(&s, &id, "22222");
    drop(s);
    // Two handles on the folder (two windows, or the app and the CLI) share the commit lock.
    let open = || {
        Arc::new(
            Storage::open_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks"))
                .unwrap(),
        )
    };
    for _ in 0..5 {
        let (a, b) = (open(), open());
        let barrier = Arc::new(Barrier::new(2));
        let run = |s: Arc<Storage>, target: String, barrier: Arc<Barrier>| {
            std::thread::spawn(move || {
                let mut u = user(&s, &target);
                u["actief"] = json!(false);
                barrier.wait();
                s.write_json(&user_path(&target).unwrap(), &u, Expect::Any)
            })
        };
        let one = run(a, "admin".into(), barrier.clone());
        let two = run(b, id.clone(), barrier);
        let results = [one.join().unwrap(), two.join().unwrap()];
        assert_eq!(
            results.iter().filter(|r| r.is_ok()).count(),
            1,
            "{results:?}"
        );
        let s = open();
        assert_eq!(counted_admins(&s).unwrap().len(), 1);
        for who in ["admin", id.as_str()] {
            set_active(&s, who, true).unwrap();
        }
    }
}

#[test]
fn an_admin_file_is_not_deleted() {
    let (_t, s, auth) = setup();
    let id = add_admin(&s, &auth, "Anna");
    let err = s.delete(&user_path(&id).unwrap()).unwrap_err();
    assert!(err.to_string().contains("niet verwijderd"), "{err}");
    s.delete(&user_path("gebr-1").unwrap()).unwrap();
}

#[test]
fn ui_writes_never_make_change_or_remove_an_admin() {
    let (_t, s, auth) = setup();
    let id = add_admin(&s, &auth, "Anna");
    let session = Session {
        user_id: "admin".into(),
        role: Role::Beheer,
    };
    let rel = |id: &str| user_path(id).unwrap();
    // As the write command: the stored PIN fields go back in first, then the check.
    let check = |id: &str, new: Option<Value>| {
        let new = new.map(|v| with_stored_pin_fields(&s, &rel(id), v).unwrap());
        check_json_write(&s, Some(&session), &rel(id), new.as_ref())
    };
    let refused = |r: crate::Result<()>, what: &str| matches!(&r, Err(Error::Forbidden { message }) if message.contains(what));
    // Promote a teacher, demote an admin, a new admin file, delete an admin.
    let mut teacher = public_user(user(&s, "gebr-1"));
    teacher["isAdmin"] = json!(true);
    assert!(refused(check("gebr-1", Some(teacher)), "geen beheerder"));
    let mut anna = public_user(user(&s, &id));
    anna["isAdmin"] = json!(false);
    assert!(refused(check(&id, Some(anna)), "geen docent"));
    let fresh = json!({ "id": "gebr-9", "voornaam": "N", "isAdmin": true, "actief": true });
    assert!(refused(check("gebr-9", Some(fresh)), "Beheerder toevoegen"));
    assert!(refused(check(&id, None), "niet verwijderd"));
    // Names, kleur and actief of an admin: allowed (the guard decides on actief).
    let mut anna = public_user(user(&s, &id));
    anna["kleur"] = json!("#000000");
    anna["actief"] = json!(false);
    check(&id, Some(anna.clone())).unwrap();
    // The mark cannot be set through a UI write, and a UI write keeps it.
    let mut marked = public_user(user(&s, "gebr-1"));
    marked[TEMP_PIN_FIELD] = json!("x");
    let r = check_json_write(&s, Some(&session), &rel("gebr-1"), Some(&marked));
    assert!(refused(r, "pincode"));
    let kept = with_stored_pin_fields(&s, &rel(&id), anna).unwrap();
    assert!(has_temporary_pin(obj(&kept)));
    assert!(kept.get("hasTemporaryPin").is_none());
}

#[test]
fn the_cli_reset_of_one_admin_activates_it_and_ignores_the_guard() {
    let (_t, s, auth) = setup();
    let id = add_admin(&s, &auth, "Anna");
    change_temp(&s, &id, "22222");
    set_active(&s, &id, false).unwrap();
    // The case of two PCs: the seeded admin also inactive (the guard sat on another PC).
    crate::locks::unlocked(|| set_active(&s, "admin", false)).unwrap();
    assert!(counted_admins(&s).unwrap().is_empty());

    let err = reset_admin_pins(&s, Some("gebr-1"), SystemTime::now()).unwrap_err();
    assert!(err.to_string().contains("geen beheerder"), "{err}");
    assert_eq!(
        reset_admin_pins(&s, Some(&id), SystemTime::now()).unwrap(),
        std::slice::from_ref(&id)
    );
    let u = user(&s, &id);
    assert_eq!(u["actief"], true);
    assert!(u.get(PIN_FIELD).is_none());
    assert!(u.get(RECOVERY_FIELD).is_none());
    assert!(u.get(TEMP_PIN_FIELD).is_none());
    assert_eq!(user(&s, "admin")["actief"], false, "only that admin");
    // Anna sets a PIN at the next login and gets codes.
    let set = Auth::new()
        .set_first_pin(&s, &id, "33333", SystemTime::now())
        .unwrap();
    assert_eq!(set.recovery_codes.unwrap().len(), RECOVERY_CODES);
    // Without --user every admin's PIN goes, also of the last one that counts.
    let mut ids = reset_admin_pins(&s, None, SystemTime::now()).unwrap();
    ids.sort();
    let mut want = vec!["admin".to_owned(), id];
    want.sort();
    assert_eq!(ids, want);
    assert!(counted_admins(&s).unwrap().is_empty());
}

#[test]
fn an_unreadable_user_file_fails_the_guard_closed() {
    let (_t, s, _auth) = setup();
    // A user file that does not open (here the teacher's) could be the other admin.
    let path = s.physical_path(&user_path("gebr-1").unwrap()).unwrap();
    let mut bytes = std::fs::read(&path).unwrap();
    bytes.truncate(bytes.len() / 2);
    std::fs::write(&path, bytes).unwrap();
    // The refusal names the unreadable file, not only "no other admin".
    let r = set_active(&s, "admin", false);
    assert!(
        matches!(&r, Err(Error::EditLocked { message, .. }) if message.contains("onleesbaar")),
        "{r:?}"
    );
}

#[test]
fn the_cli_lists_every_admin_with_id_name_state_and_pin() {
    let (_t, s, auth) = setup();
    let anna = add_admin(&s, &auth, "Anna");
    let bert = add_admin(&s, &auth, "Bert");
    change_temp(&s, &bert, "22222");
    set_active(&s, &bert, false).unwrap();
    let carla = add_admin(&s, &auth, "Carla");
    crate::locks::unlocked(|| reset_admin_pins(&s, Some(&carla), SystemTime::now())).unwrap();

    let (admins, skipped) = list_admins(&s).unwrap();
    assert_eq!(skipped, 0);
    let entry = |id: &str, name: &str, active, pin| AdminEntry {
        id: id.to_owned(),
        name: name.to_owned(),
        active,
        pin,
    };
    // Sorted by id; the teacher gebr-1 is not an admin. The ids of created admins sort by time.
    let mut want = vec![
        entry("admin", "admin", true, PinState::Own),
        entry(&anna, "Anna van Dam", true, PinState::Temporary),
        entry(&bert, "Bert van Dam", false, PinState::Own),
        entry(&carla, "Carla van Dam", true, PinState::None),
    ];
    want.sort_by(|a, b| a.id.cmp(&b.id));
    assert_eq!(admins, want);
}

#[test]
fn the_admin_list_counts_user_files_it_cannot_read() {
    let (_t, s, _auth) = setup();
    let path = s.physical_path(&user_path("gebr-1").unwrap()).unwrap();
    let mut bytes = std::fs::read(&path).unwrap();
    bytes.truncate(bytes.len() / 2);
    std::fs::write(&path, bytes).unwrap();
    let (admins, skipped) = list_admins(&s).unwrap();
    assert_eq!(skipped, 1);
    assert_eq!(admins.len(), 1);
    assert_eq!(admins[0].id, "admin");
}
