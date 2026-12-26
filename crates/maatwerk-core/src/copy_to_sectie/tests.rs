// SPDX-License-Identifier: AGPL-3.0-or-later

//! Step 36: the gast session (read-only storage, presence excepted) and "Kopieer naar…".

use std::time::{Duration, Instant, SystemTime};

use serde_json::{Value, json};

use super::*;
use crate::rights::{Session, gast_id};

fn setup() -> (tempfile::TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let s =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    let put = |rel: &str, v: Value| {
        s.write_json(&RelPath::parse(rel).unwrap(), &v, Expect::Any)
            .unwrap();
    };
    put_school(&s);
    put(
        "gebruikers/gebr-bio.json",
        json!({ "id": "gebr-bio", "actief": true, "vakken": ["bio"] }),
    );
    put(
        "gebruikers/gebr-nat.json",
        json!({ "id": "gebr-nat", "actief": true, "vakken": ["nat"] }),
    );
    crate::typst_svc::create_opdracht_folder(&s, "opd-1").unwrap();
    s.write_text(
        &RelPath::parse("opdrachten/opd-1/opdracht.typ").unwrap(),
        "= Vallen\n",
        Expect::Any,
    )
    .unwrap();
    put(
        "opdrachten/opd-1/opdracht.json",
        json!({ "id": "opd-1", "naam": "Vallen", "vakken": ["nat"], "jaarlagen": ["3"],
                "observaties": ["obs-1", "obs-2"], "_meta": { "rev": 3, "createdBy": "gebr-nat" } }),
    );
    let auth = Auth::new();
    auth.set_first_pin(&s, "gebr-bio", "24680", SystemTime::now())
        .unwrap();
    auth.logout_from(Some(&s));
    (tmp, s)
}

/// The golden's vakken, with `nat` open for a gast and `bio` with one vak.
pub(super) fn put_school(s: &Storage) {
    let mut school = crate::vakken::items::tests::school_json();
    school["secties"]["nat"]["gast"] = json!(true);
    school["vakken"]["1022"] = json!({ "naam": "Biologie", "jaarlagen": ["3", "4"],
                                       "schoolsoorten": ["Havo", "Vwo"] });
    school["secties"]["bio"] = json!({ "naam": "Biologie", "vakken": ["1022"] });
    s.write_json(
        &RelPath::parse("school.json").unwrap(),
        &school,
        Expect::Any,
    )
    .unwrap();
}

fn ids(id: &str) -> Vec<String> {
    vec![id.to_owned()]
}

/// The one copy a call made.
fn one(done: Copied) -> Value {
    assert_eq!(done.opdrachten.len(), 1);
    done.opdrachten.into_iter().next().unwrap()
}

fn gast(s: &Storage) -> Auth {
    let auth = Auth::new();
    auth.login_gast(s, "nat").unwrap();
    auth
}

#[test]
fn a_gast_logs_in_only_where_the_admin_switched_it_on() {
    let (_t, s) = setup();
    let auth = Auth::new();
    let session = auth.login_gast(&s, "nat").unwrap();
    assert_eq!(
        session,
        Session {
            user_id: gast_id("nat"),
            role: Role::Gast("nat".into())
        }
    );
    assert!(s.is_guest());
    assert!(auth.login_gast(&s, "bio").is_err());
    auth.logout_from(Some(&s));
    assert!(!s.is_guest());
    assert_eq!(Role::parse("gast:nat").unwrap(), Role::Gast("nat".into()));
}

#[test]
fn a_gast_writes_nothing_but_presence() {
    let (_t, s) = setup();
    let _auth = gast(&s);
    let rel = |p: &str| RelPath::parse(p).unwrap();
    let refused = |r: Result<()>| matches!(r, Err(Error::GuestReadOnly));
    assert!(refused(
        s.write_json(&rel("2025-2026/exams/t.json"), &json!({}), Expect::Any)
            .map(|_| ())
    ));
    assert!(refused(
        s.write_text(&rel("opdrachten/opd-1/opdracht.typ"), "x", Expect::Any)
            .map(|_| ())
    ));
    assert!(refused(s.write_bytes(
        &rel("opdrachten/opd-1/images/a.png"),
        b"x",
        Expect::Any
    )));
    assert!(refused(s.save_photo(&rel("afbeeldingen/a.jpg"), "eA==")));
    assert!(refused(s.delete(&rel("opdrachten/opd-1/opdracht.json"))));
    assert!(refused(
        s.remove_empty_dir(&rel("opdrachten/opd-1/images"))
            .map(|_| ())
    ));
    assert!(refused(opdracht_images::copy(&s, "opd-1", "opd-2")));
    assert!(refused(crate::rubrics::ensure_min_app_version(&s, "9.0.0")));
    assert_eq!(Error::GuestReadOnly.code(), "read_only");
    // No folders either (review m1): the path comes back, nothing is made.
    let year = s.ensure_year("2030-2031").unwrap();
    assert!(!year.exists());
    // Presence is not data: colleagues see "Gast (nat)".
    s.write_json(
        &rel("aanwezigheid/gast-nat.json"),
        &json!({ "online": true }),
        Expect::Any,
    )
    .unwrap();
    // A score write is refused by the rights check too.
    let session = Session {
        user_id: gast_id("nat"),
        role: Role::Gast("nat".into()),
    };
    assert!(refused(crate::rights::check_json_write(
        &s,
        Some(&session),
        &rel("2025-2026/scores/nat/1.json"),
        Some(&json!({ "scores": {} }))
    )));
}

#[test]
fn kopieer_naar_writes_the_copy_as_the_teacher_after_the_pin() {
    let (_t, s) = setup();
    let auth = gast(&s);
    let at = SystemTime::UNIX_EPOCH + Duration::from_millis(1_764_000_000_000);
    let now = Instant::now();
    let wrong = copy_opdracht_to_sectie(
        &s,
        &auth,
        &ids("opd-1"),
        "bio",
        &[],
        "gebr-bio",
        "11111",
        now,
        at,
    )
    .unwrap();
    assert!(matches!(wrong.check, Check::Wrong { .. }));
    assert!(wrong.opdrachten.is_empty());
    let later = now + Duration::from_secs(5);
    let done = copy_opdracht_to_sectie(
        &s,
        &auth,
        &ids("opd-1"),
        "bio",
        &[],
        "gebr-bio",
        "24680",
        later,
        at,
    )
    .unwrap();
    assert_eq!(done.check, Check::Ok);
    assert_eq!(done.dropped_observaties, 2);
    let copy = one(done);
    let id = copy["id"].as_str().unwrap().to_owned();
    assert_eq!(id, "opdracht_1764000000000");
    let on_disk = s
        .read_json(&RelPath::parse(&format!("opdrachten/{id}/opdracht.json")).unwrap())
        .unwrap()
        .unwrap();
    assert_eq!(on_disk["vakken"], json!(["1022"]));
    assert_eq!(on_disk["observaties"], json!([]));
    assert_eq!(on_disk["naam"], "Vallen");
    assert_eq!(on_disk["_meta"]["createdBy"], "gebr-bio");
    assert_eq!(on_disk["_meta"]["rev"], 1);
    let typ = s
        .read_text(&RelPath::parse(&format!("opdrachten/{id}/opdracht.typ")).unwrap())
        .unwrap();
    assert_eq!(typ.as_deref(), Some("= Vallen\n"));
    // The guard is back on afterwards, and the gast is still a gast.
    assert!(s.is_guest());
    assert!(matches!(
        s.write_json(&RelPath::parse("x.json").unwrap(), &json!({}), Expect::Any),
        Err(Error::GuestReadOnly)
    ));
    assert_eq!(auth.current().unwrap().role, Role::Gast("nat".into()));
}

#[test]
fn kopieer_naar_needs_a_gast_and_a_teacher_of_the_target_vak() {
    let (_t, s) = setup();
    let at = SystemTime::now();
    let now = Instant::now();
    let teacher = Auth::new();
    assert!(
        copy_opdracht_to_sectie(
            &s,
            &teacher,
            &ids("opd-1"),
            "bio",
            &[],
            "gebr-bio",
            "24680",
            now,
            at
        )
        .is_err(),
        "not logged in as gast"
    );
    let auth = gast(&s);
    assert!(
        copy_opdracht_to_sectie(
            &s,
            &auth,
            &ids("opd-1"),
            "bio",
            &[],
            "gebr-nat",
            "24680",
            now,
            at
        )
        .is_err(),
        "gebr-nat does not teach bio"
    );
    assert!(
        copy_opdracht_to_sectie(
            &s,
            &auth,
            &ids("opd-1"),
            "../x",
            &[],
            "gebr-bio",
            "24680",
            now,
            at
        )
        .is_err()
    );
    assert!(
        copy_opdracht_to_sectie(
            &s,
            &auth,
            &ids("nope"),
            "bio",
            &[],
            "gebr-bio",
            "24680",
            now,
            at
        )
        .is_err()
    );
    assert!(
        copy_opdracht_to_sectie(
            &s,
            &auth,
            &ids("opd-1"),
            "nat",
            &[],
            "gebr-nat",
            "24680",
            now,
            at
        )
        .is_err(),
        "not into the gast's own vak (review n5)"
    );
}

/// Step 48b: the opdracht's messages stay with the original; the copy starts without a thread.
#[test]
fn kopieer_naar_does_not_copy_the_thread() {
    let (_t, s) = setup();
    let thread = "berichten/opdracht_opd-1";
    s.write_json(
        &RelPath::parse(&format!("{thread}/20251205T100000000Z-0a0b0c0d.json")).unwrap(),
        &json!({ "id": "20251205T100000000Z-0a0b0c0d", "author": "gebr-nat",
                 "createdAt": "2025-12-05T10:00:00.000Z", "text": "Over Vallen", "tags": [] }),
        Expect::Missing,
    )
    .unwrap();
    let auth = gast(&s);
    let at = SystemTime::UNIX_EPOCH + Duration::from_millis(1_764_000_000_000);
    let done = copy_opdracht_to_sectie(
        &s,
        &auth,
        &ids("opd-1"),
        "bio",
        &[],
        "gebr-bio",
        "24680",
        Instant::now(),
        at,
    )
    .unwrap();
    let id = one(done)["id"].as_str().unwrap().to_owned();
    let threads = s
        .list_dir(&RelPath::parse("berichten").unwrap(), true)
        .unwrap();
    assert_eq!(threads, ["opdracht_opd-1"], "no thread for {id}");
    assert_eq!(
        s.read_all_json(&RelPath::parse(thread).unwrap())
            .unwrap()
            .len(),
        1
    );
}

/// Step 50.0b (user), M3 decision 59: a copy names vakken of the target sectie (at least one when it
/// has several), never the sectie itself. Bad ones are refused before the PIN is checked.
#[test]
fn kopieer_naar_a_sectie_with_several_vakken_names_them() {
    let (_t, s) = setup();
    s.write_json(
        &RelPath::parse("gebruikers/gebr-wi.json").unwrap(),
        &json!({ "id": "gebr-wi", "actief": true, "vakken": ["wi"] }),
        Expect::Any,
    )
    .unwrap();
    let setter = Auth::new();
    setter
        .set_first_pin(&s, "gebr-wi", "13579", SystemTime::now())
        .unwrap();
    setter.logout_from(Some(&s));
    let auth = gast(&s);
    let at = SystemTime::UNIX_EPOCH + Duration::from_millis(1_764_000_000_000);
    let now = Instant::now();
    let v = |list: &[&str]| list.iter().map(|x| (*x).to_owned()).collect::<Vec<_>>();
    for bad in [v(&[]), v(&["wi"]), v(&["nat"]), v(&["1025", "1023"])] {
        assert!(
            copy_opdracht_to_sectie(
                &s,
                &auth,
                &ids("opd-1"),
                "wi",
                &bad,
                "gebr-wi",
                "00000",
                now,
                at
            )
            .is_err(),
            "{bad:?}"
        );
    }
    assert!(
        copy_opdracht_to_sectie(
            &s,
            &auth,
            &ids("opd-1"),
            "bio",
            &v(&["1025"]),
            "gebr-bio",
            "24680",
            now,
            at
        )
        .is_err(),
        "a vak of another sectie"
    );
    let done = copy_opdracht_to_sectie(
        &s,
        &auth,
        &ids("opd-1"),
        "wi",
        &v(&["1026", "x-wisob", "1026"]),
        "gebr-wi",
        "13579",
        now,
        at,
    )
    .unwrap();
    assert_eq!(
        done.check,
        Check::Ok,
        "the bad calls did not count as PIN attempts"
    );
    assert_eq!(one(done)["vakken"], json!(["x-wisob", "1026"]));
}

#[test]
fn kopieer_naar_one_version_makes_a_lone_opdracht_that_keeps_its_letter() {
    // Decision 150 (step 52): the copy leaves the group; 52b copies a whole group.
    let (_t, s) = setup();
    let rel = RelPath::parse("opdrachten/opd-1/opdracht.json").unwrap();
    let mut o = s.read_json(&rel).unwrap().unwrap();
    o["versie"] = json!("B");
    o["versieGroep"] = json!("opd-0");
    s.write_json(&rel, &o, Expect::Any).unwrap();
    let auth = gast(&s);
    let at = SystemTime::UNIX_EPOCH + Duration::from_millis(1_764_000_000_000);
    let done = copy_opdracht_to_sectie(
        &s,
        &auth,
        &ids("opd-1"),
        "bio",
        &[],
        "gebr-bio",
        "24680",
        Instant::now(),
        at,
    )
    .unwrap();
    let copy = one(done);
    assert_eq!(copy["versie"], "B");
    assert!(copy.get("versieGroep").is_none());
}

/// Puts versions `letters` of group `opd-1` on disk: `opd-1` is A, the others are copies of it.
fn make_group(s: &Storage, letters: &[(&str, &str)]) {
    for (id, letter) in letters {
        if *id != "opd-1" {
            crate::typst_svc::create_opdracht_folder(s, id).unwrap();
        }
        let o = json!({ "id": id, "naam": "Vallen", "vakken": ["nat"], "observaties": ["obs-1"],
                        "versie": letter, "versieGroep": "opd-1" });
        s.write_json(
            &RelPath::parse(&format!("opdrachten/{id}/opdracht.json")).unwrap(),
            &o,
            Expect::Any,
        )
        .unwrap();
    }
}

/// Step 52b (decision 156): several versions become one new group with the same letters, the
/// group named after the first copy; one PIN check; fresh ids, unique within the call.
#[test]
fn kopieer_naar_copies_versions_as_a_new_group() {
    let (_t, s) = setup();
    make_group(&s, &[("opd-1", "A"), ("opd-2", "B"), ("opd-3", "C")]);
    let auth = gast(&s);
    let at = SystemTime::UNIX_EPOCH + Duration::from_millis(1_764_000_000_000);
    let from = vec!["opd-3".to_owned(), "opd-1".to_owned()];
    let done = copy_opdracht_to_sectie(
        &s,
        &auth,
        &from,
        "bio",
        &[],
        "gebr-bio",
        "24680",
        Instant::now(),
        at,
    )
    .unwrap();
    assert_eq!(done.check, Check::Ok);
    assert_eq!(done.dropped_observaties, 2);
    let copies = done.opdrachten;
    assert_eq!(copies.len(), 2);
    let id0 = copies[0]["id"].as_str().unwrap();
    let id1 = copies[1]["id"].as_str().unwrap();
    assert_eq!(id0, "opdracht_1764000000000");
    assert_eq!(id1, "opdracht_1764000000001");
    assert_eq!(copies[0]["versie"], "A", "lowest letter first");
    assert_eq!(copies[1]["versie"], "C");
    for c in &copies {
        assert_eq!(c["versieGroep"], id0);
        assert_eq!(c["vakken"], json!(["1022"]));
        let on_disk = s
            .read_json(
                &RelPath::parse(&format!(
                    "opdrachten/{}/opdracht.json",
                    c["id"].as_str().unwrap()
                ))
                .unwrap(),
            )
            .unwrap()
            .unwrap();
        assert_eq!(on_disk["versieGroep"], c["versieGroep"]);
        assert_eq!(on_disk["versie"], c["versie"]);
    }
    // The source group is untouched.
    let src = s
        .read_json(&RelPath::parse("opdrachten/opd-3/opdracht.json").unwrap())
        .unwrap()
        .unwrap();
    assert_eq!(src["versieGroep"], "opd-1");
}

#[test]
fn kopieer_naar_refuses_a_bad_list_before_the_pin() {
    let (_t, s) = setup();
    make_group(&s, &[("opd-1", "A"), ("opd-2", "B")]);
    crate::typst_svc::create_opdracht_folder(&s, "opd-9").unwrap();
    s.write_json(
        &RelPath::parse("opdrachten/opd-9/opdracht.json").unwrap(),
        &json!({ "id": "opd-9", "naam": "Los", "vakken": ["nat"] }),
        Expect::Any,
    )
    .unwrap();
    let auth = gast(&s);
    let at = SystemTime::UNIX_EPOCH + Duration::from_millis(1_764_000_000_000);
    let now = Instant::now();
    let v = |list: &[&str]| list.iter().map(|x| (*x).to_owned()).collect::<Vec<_>>();
    for bad in [
        v(&[]),
        v(&["opd-1", "opd-1"]),
        v(&["opd-1", "opd-9"]),
        v(&["opd-1", "nope"]),
    ] {
        assert!(
            copy_opdracht_to_sectie(&s, &auth, &bad, "bio", &[], "gebr-bio", "00000", now, at)
                .is_err(),
            "{bad:?}"
        );
    }
    // A wrong PIN writes nothing.
    let wrong = copy_opdracht_to_sectie(
        &s,
        &auth,
        &v(&["opd-1", "opd-2"]),
        "bio",
        &[],
        "gebr-bio",
        "11111",
        now,
        at,
    )
    .unwrap();
    assert_ne!(wrong.check, Check::Ok);
    assert!(wrong.opdrachten.is_empty());
    let folders = s
        .list_dir(&RelPath::parse("opdrachten").unwrap(), true)
        .unwrap();
    assert_eq!(folders, ["opd-1", "opd-2", "opd-9"]);
    // The bad lists did not count as PIN attempts: the right PIN still works.
    let done = copy_opdracht_to_sectie(
        &s,
        &auth,
        &v(&["opd-2", "opd-1"]),
        "bio",
        &[],
        "gebr-bio",
        "24680",
        now,
        at,
    )
    .unwrap();
    assert_eq!(done.check, Check::Ok);
    assert_eq!(done.opdrachten.len(), 2);
}

/// Review 52 n4: a gast copies only opdrachten of its own sectie, checked before the PIN.
#[test]
fn kopieer_naar_refuses_another_sectie_s_opdracht() {
    let (_t, s) = setup();
    s.write_json(
        &RelPath::parse("opdrachten/opd-bio/opdracht.json").unwrap(),
        &json!({ "id": "opd-bio", "naam": "Cel", "vakken": ["bio"] }),
        Expect::Any,
    )
    .unwrap();
    let auth = gast(&s);
    let r = copy_opdracht_to_sectie(
        &s,
        &auth,
        &ids("opd-bio"),
        "bio",
        &[],
        "gebr-bio",
        "24680",
        Instant::now(),
        SystemTime::now(),
    );
    assert!(matches!(r, Err(Error::InvalidArgument { .. })));
}

/// M5.8: the onderwerpen of the source's lists stay behind and are named; what the catalogue has
/// for a vak of the target goes along.
#[test]
fn kopieer_naar_leaves_the_onderwerpen_of_the_source_behind() {
    use crate::eindtermen::testdata::{C2, get, lijst_json, put};
    let (_t, s) = setup();
    put(
        &s,
        "gebruikers/gebr-wi.json",
        json!({ "id": "gebr-wi", "actief": true, "vakken": ["wi"] }),
    );
    // The teacher sets a PIN before the gast logs in.
    let auth = Auth::new();
    auth.set_first_pin(&s, "gebr-wi", "24680", SystemTime::now())
        .unwrap();
    auth.logout_from(Some(&s));
    let mut lijst = lijst_json();
    lijst["id"] = "1023_vwo".into();
    lijst["vak"] = "1023".into();
    lijst["onderwerpen"] = json!([
        { "id": "ow-val", "onder": "sub-1", "naam": "Vrije val" },
        { "id": "ow-oud", "onder": "sub-1", "naam": "Luchtwrijving", "archief": true }]);
    put(&s, "eindtermen/1023_vwo.json", lijst);
    let mut source = get(&s, "opdrachten/opd-1/opdracht.json");
    source["onderwerpen"] = json!(["ow-val", C2, "ow-oud", "ow-weg", "sub-2"]);
    put(&s, "opdrachten/opd-1/opdracht.json", source);
    auth.login_gast(&s, "nat").unwrap();

    let copy_to = |vak: &str, picked: &[String], teacher: &str| {
        let done = copy_opdracht_to_sectie(
            &s,
            &auth,
            &ids("opd-1"),
            vak,
            picked,
            teacher,
            "24680",
            Instant::now(),
            SystemTime::now(),
        )
        .unwrap();
        assert_eq!(done.check, Check::Ok);
        let namen = done.dropped_onderwerpen.clone();
        (one(done), namen)
    };
    // Wiskunde B has the subdomein of the catalogue.
    let (copy, namen) = copy_to("wi", &["1025".to_owned()], "gebr-wi");
    assert_eq!(copy["onderwerpen"], json!([C2]));
    let own = [
        "Vrije val",
        "Luchtwrijving",
        "Onbekend onderwerp",
        "Studievaardigheden",
    ];
    assert_eq!(namen, own);
    // Biologie has none of it: no empty field stays.
    let (copy, namen) = copy_to("bio", &[], "gebr-bio");
    assert!(copy.get("onderwerpen").is_none());
    assert_eq!(namen.len(), 5);
}
