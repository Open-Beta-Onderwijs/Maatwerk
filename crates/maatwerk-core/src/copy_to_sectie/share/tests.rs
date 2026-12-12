// SPDX-License-Identifier: AGPL-3.0-or-later

//! Step 50c: a gast copies a rubric to another sectie, or shares an observatie with another vak.

use std::time::{Duration, Instant, SystemTime};

use serde_json::{Value, json};

use super::*;
use crate::error::Error;

fn put(s: &Storage, rel: &str, v: Value) {
    s.write_json(&RelPath::parse(rel).unwrap(), &v, Expect::Any)
        .unwrap();
}

fn read(s: &Storage, rel: &str) -> Value {
    s.read_json(&RelPath::parse(rel).unwrap()).unwrap().unwrap()
}

fn setup() -> (tempfile::TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let s =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    put(
        &s,
        "school.json",
        json!({ "naam": "S", "secties": { "nat": { "gast": true }, "bio": {}, "wi": {} } }),
    );
    put(
        &s,
        "gebruikers/gebr-bio.json",
        json!({ "id": "gebr-bio", "actief": true, "vakken": ["bio"] }),
    );
    put(
        &s,
        "gebruikers/gebr-wi.json",
        json!({ "id": "gebr-wi", "actief": true, "vakken": ["wi"] }),
    );
    for id in ["obs-1", "obs-2"] {
        put(
            &s,
            &format!("observaties/{id}.json"),
            json!({ "id": id, "naam": id, "subjects": ["nat"], "toetstypes": ["po"] }),
        );
    }
    put(
        &s,
        "rubrics/rub-1.json",
        json!({ "id": "rub-1", "naam": "Verslag", "subject": "nat", "schoolsoort": ["Havo"],
                "jaarlagen": ["3"], "obs_ids": ["obs-1"],
                "categories": [{ "id": "c1", "naam": "Inhoud", "max": 4, "soort": "normaal",
                                  "obs_ids": ["obs-2", "obs-1"],
                                  "niveaus": [{ "min": 0, "max": 2, "titel": "Matig", "uitleg": "a" },
                                              { "min": 3, "max": 4, "titel": "Goed", "uitleg": "b" }] }],
                "_meta": { "rev": 4, "createdBy": "gebr-nat" } }),
    );
    let auth = Auth::new();
    for t in ["gebr-bio", "gebr-wi"] {
        auth.set_first_pin(&s, t, "24680", SystemTime::now())
            .unwrap();
        auth.logout_from(Some(&s));
    }
    (tmp, s)
}

fn gast(s: &Storage) -> Auth {
    let auth = Auth::new();
    auth.login_gast(s, "nat").unwrap();
    auth
}

fn to<'a>(vak: &'a str, teacher: &'a str, pin: &'a str, variants: &'a [String]) -> Target<'a> {
    Target {
        vak,
        variants,
        teacher_id: teacher,
        pin,
    }
}

const AT: Duration = Duration::from_millis(1_764_000_000_000);

#[test]
fn a_rubric_copy_shares_its_observaties_as_the_target_teacher() {
    let (_t, s) = setup();
    let auth = gast(&s);
    let at = SystemTime::UNIX_EPOCH + AT;
    let done = copy_rubric_to_sectie(
        &s,
        &auth,
        "rub-1",
        &to("bio", "gebr-bio", "24680", &[]),
        true,
        Instant::now(),
        at,
    )
    .unwrap();
    assert_eq!(done.check, Check::Ok);
    assert_eq!((done.shared_observaties, done.dropped_observaties), (2, 0));
    let copy = done.rubric.unwrap();
    let id = copy["id"].as_str().unwrap();
    assert!(id.starts_with("rubric-") && id != "rub-1");
    let on_disk = read(&s, &format!("rubrics/{id}.json"));
    assert_eq!(on_disk["subject"], "bio");
    assert_eq!(on_disk["naam"], "Verslag");
    assert_eq!(on_disk["obs_ids"], json!(["obs-1"]));
    assert_eq!(on_disk["_meta"]["createdBy"], "gebr-bio");
    assert_eq!(on_disk["_meta"]["rev"], 1);
    for o in ["obs-1", "obs-2"] {
        let obs = read(&s, &format!("observaties/{o}.json"));
        assert_eq!(obs["subjects"], json!(["nat", "bio"]));
        assert_eq!(obs["_meta"]["updatedBy"], "gebr-bio");
    }
    // The original is untouched; the gast is still read-only.
    assert_eq!(read(&s, "rubrics/rub-1.json")["subject"], "nat");
    assert!(matches!(
        s.write_json(&RelPath::parse("x.json").unwrap(), &json!({}), Expect::Any),
        Err(Error::GuestReadOnly)
    ));
}

#[test]
fn a_rubric_copy_without_sharing_drops_the_links() {
    let (_t, s) = setup();
    let auth = gast(&s);
    let done = copy_rubric_to_sectie(
        &s,
        &auth,
        "rub-1",
        &to("bio", "gebr-bio", "24680", &[]),
        false,
        Instant::now(),
        SystemTime::now(),
    )
    .unwrap();
    assert_eq!((done.shared_observaties, done.dropped_observaties), (0, 2));
    let copy = done.rubric.unwrap();
    assert_eq!(copy["obs_ids"], json!([]));
    assert_eq!(copy["categories"][0]["obs_ids"], json!([]));
    assert_eq!(
        read(&s, "observaties/obs-1.json")["subjects"],
        json!(["nat"])
    );
}

#[test]
fn a_wrong_pin_or_no_gast_copies_and_shares_nothing() {
    let (_t, s) = setup();
    let now = Instant::now();
    let at = SystemTime::now();
    let teacher = Auth::new();
    assert!(
        copy_rubric_to_sectie(
            &s,
            &teacher,
            "rub-1",
            &to("bio", "gebr-bio", "24680", &[]),
            true,
            now,
            at
        )
        .is_err(),
        "not a gast"
    );
    assert!(
        share_observatie_with_sectie(
            &s,
            &teacher,
            "obs-1",
            &to("bio", "gebr-bio", "24680", &[]),
            now,
            at
        )
        .is_err(),
        "not a gast"
    );
    let auth = gast(&s);
    let done = copy_rubric_to_sectie(
        &s,
        &auth,
        "rub-1",
        &to("bio", "gebr-bio", "11111", &[]),
        true,
        now,
        at,
    )
    .unwrap();
    assert!(matches!(done.check, Check::Wrong { .. }));
    assert!(done.rubric.is_none());
    // The same throttle as "Kopieer naar…" and a login: wrong again, nothing written.
    let again = share_observatie_with_sectie(
        &s,
        &auth,
        "obs-1",
        &to("bio", "gebr-bio", "13579", &[]),
        now,
        at,
    )
    .unwrap();
    assert_ne!(again.check, Check::Ok);
    assert!(again.observatie.is_none());
    assert_eq!(
        read(&s, "observaties/obs-1.json")["subjects"],
        json!(["nat"])
    );
    let rubrics = s
        .list_dir(&RelPath::parse("rubrics").unwrap(), false)
        .unwrap();
    assert_eq!(rubrics, vec!["rub-1.json".to_owned()]);
    // The gast's own sectie, or a teacher of another vak: refused before the PIN.
    assert!(
        share_observatie_with_sectie(
            &s,
            &auth,
            "obs-1",
            &to("nat", "gebr-bio", "24680", &[]),
            now,
            at
        )
        .is_err()
    );
    assert!(
        share_observatie_with_sectie(
            &s,
            &auth,
            "obs-1",
            &to("bio", "gebr-wi", "24680", &[]),
            now,
            at
        )
        .is_err()
    );
}

#[test]
fn sharing_an_observatie_with_wiskunde_names_the_variants() {
    let (_t, s) = setup();
    let auth = gast(&s);
    let now = Instant::now();
    let at = SystemTime::now();
    assert!(
        share_observatie_with_sectie(
            &s,
            &auth,
            "obs-1",
            &to("wi", "gebr-wi", "24680", &[]),
            now,
            at
        )
        .is_err(),
        "wiskunde without a variant"
    );
    let variants = vec!["WisB".to_owned(), "wisob".to_owned()];
    let done = share_observatie_with_sectie(
        &s,
        &auth,
        "obs-1",
        &to("wi", "gebr-wi", "24680", &variants),
        now,
        at,
    )
    .unwrap();
    assert_eq!(done.check, Check::Ok);
    assert_eq!(
        read(&s, "observaties/obs-1.json")["subjects"],
        json!(["nat", "wisob", "wisb"])
    );
    assert!(
        share_observatie_with_sectie(
            &s,
            &auth,
            "nope",
            &to("bio", "gebr-bio", "24680", &[]),
            now,
            at
        )
        .is_err(),
        "a missing observatie"
    );
}

#[test]
fn an_older_single_subject_becomes_the_list() {
    let (_t, s) = setup();
    put(
        &s,
        "observaties/obs-3.json",
        json!({ "id": "obs-3", "naam": "Oud", "subject": "nat" }),
    );
    let auth = gast(&s);
    share_observatie_with_sectie(
        &s,
        &auth,
        "obs-3",
        &to("bio", "gebr-bio", "24680", &[]),
        Instant::now(),
        SystemTime::now(),
    )
    .unwrap();
    let obs = read(&s, "observaties/obs-3.json");
    assert_eq!(obs["subjects"], json!(["nat", "bio"]));
}

#[test]
fn a_shared_vak_in_use_cannot_be_removed_again() {
    let (_t, s) = setup();
    let auth = gast(&s);
    copy_rubric_to_sectie(
        &s,
        &auth,
        "rub-1",
        &to("bio", "gebr-bio", "24680", &[]),
        true,
        Instant::now(),
        SystemTime::now(),
    )
    .unwrap();
    auth.logout_from(Some(&s));
    // The bio rubric now uses obs-1: taking bio off again is refused by the lock rule.
    let rel = RelPath::parse("observaties/obs-1.json").unwrap();
    let mut obs = read(&s, "observaties/obs-1.json");
    obs["subjects"] = json!(["nat"]);
    let err = s.write_json(&rel, &obs, Expect::Any).unwrap_err();
    assert!(err.to_string().contains("gekoppeld"), "{err}");
}

#[test]
fn a_stale_hash_is_refused_and_a_share_reads_the_new_version() {
    let (_t, s) = setup();
    // The write checks the hash it read: a stale hash is a conflict, nothing changes.
    let rel = RelPath::parse("observaties/obs-1.json").unwrap();
    let stale = s.read_json_versioned(&rel).unwrap().unwrap();
    put(
        &s,
        "observaties/obs-1.json",
        json!({ "id": "obs-1", "naam": "nieuw", "subjects": ["nat"], "toetstypes": ["po"] }),
    );
    let mut next = stale.data.clone();
    next["subjects"] = json!(["nat", "bio"]);
    assert!(
        s.write_json(&rel, &next, Expect::Hash(&stale.hash))
            .is_err()
    );
    // And a share right after reads the new version, keeping the other writer's change.
    let auth = gast(&s);
    share_observatie_with_sectie(
        &s,
        &auth,
        "obs-1",
        &to("bio", "gebr-bio", "24680", &[]),
        Instant::now(),
        SystemTime::now(),
    )
    .unwrap();
    let obs = read(&s, "observaties/obs-1.json");
    assert_eq!(
        (obs["naam"].as_str(), obs["subjects"].clone()),
        (Some("nieuw"), json!(["nat", "bio"]))
    );
}

#[test]
fn rubric_ids_look_like_the_uis() {
    let id = new_rubric_id(SystemTime::UNIX_EPOCH + AT, 0);
    assert!(id.starts_with("rubric-"));
    assert_eq!(id, format!("rubric-{}00", "midc1z40"));
}

/// Review 50 m1: a gast copies or shares only what belongs to its own sectie, checked before the
/// PIN (a refusal costs no PIN attempt).
#[test]
fn a_gast_copies_and_shares_only_its_own_sectie() {
    let (_t, s) = setup();
    let mut bio = read(&s, "rubrics/rub-1.json");
    bio["id"] = json!("rub-bio");
    bio["subject"] = json!("bio");
    bio["obs_ids"] = json!([]);
    bio["categories"][0]["obs_ids"] = json!([]);
    put(&s, "rubrics/rub-bio.json", bio);
    put(
        &s,
        "observaties/obs-bio.json",
        json!({ "id": "obs-bio", "naam": "b", "subjects": ["bio"] }),
    );
    let auth = gast(&s);
    let target = to("wi", "gebr-wi", "fout", &[]);
    let refused = |r: Result<()>| matches!(r, Err(Error::InvalidArgument { .. }));
    assert!(refused(
        copy_rubric_to_sectie(
            &s,
            &auth,
            "rub-bio",
            &target,
            false,
            Instant::now(),
            SystemTime::now()
        )
        .map(|_| ())
    ));
    assert!(refused(
        share_observatie_with_sectie(
            &s,
            &auth,
            "obs-bio",
            &target,
            Instant::now(),
            SystemTime::now()
        )
        .map(|_| ())
    ));
    // No PIN attempt was counted: the right PIN still works at once.
    let ok = copy_rubric_to_sectie(
        &s,
        &auth,
        "rub-1",
        &to("wi", "gebr-wi", "24680", &["wisa".to_owned()]),
        false,
        Instant::now(),
        SystemTime::now(),
    )
    .unwrap();
    assert_eq!(ok.check, Check::Ok);
}

/// Review 50 m2: a link to a missing observatie is dropped and counted; two copies in one
/// millisecond get different ids.
#[test]
fn a_rubric_copy_drops_missing_links_and_ids_stay_unique() {
    let (_t, s) = setup();
    let mut rubric = read(&s, "rubrics/rub-1.json");
    rubric["categories"][0]["obs_ids"] = json!(["obs-9", "obs-1"]);
    put(&s, "rubrics/rub-1.json", rubric);
    let auth = gast(&s);
    let at = SystemTime::UNIX_EPOCH + AT;
    let copy = |share| {
        copy_rubric_to_sectie(
            &s,
            &auth,
            "rub-1",
            &to("bio", "gebr-bio", "24680", &[]),
            share,
            Instant::now(),
            at,
        )
        .unwrap()
    };
    let first = copy(true);
    assert_eq!(
        (first.shared_observaties, first.dropped_observaties),
        (1, 1)
    );
    let rubric = first.rubric.unwrap();
    assert_eq!(rubric["categories"][0]["obs_ids"], json!(["obs-1"]));
    let second = copy(false).rubric.unwrap();
    assert_ne!(rubric["id"], second["id"]);
    assert!(second["id"].as_str().unwrap().ends_with("01"));
}

#[test]
fn ids_with_a_path_or_a_missing_observatie_are_refused() {
    // Review 50 m7: an id is one segment; a missing source is an error, nothing is written.
    let (_t, s) = setup();
    let auth = gast(&s);
    for bad in ["../gebruikers/admin", "a/b", "a\\b", "..", ""] {
        let r = share_observatie_with_sectie(
            &s,
            &auth,
            bad,
            &to("bio", "gebr-bio", "24680", &[]),
            Instant::now(),
            SystemTime::now(),
        );
        assert!(matches!(r, Err(Error::InvalidPath { .. })), "{bad}: {r:?}");
        let r = copy_rubric_to_sectie(
            &s,
            &auth,
            bad,
            &to("bio", "gebr-bio", "24680", &[]),
            true,
            Instant::now(),
            SystemTime::now(),
        );
        assert!(matches!(r, Err(Error::InvalidPath { .. })), "{bad}: {r:?}");
    }
    let r = share_observatie_with_sectie(
        &s,
        &auth,
        "obs-bestaat-niet",
        &to("bio", "gebr-bio", "24680", &[]),
        Instant::now(),
        SystemTime::now(),
    );
    assert!(r.is_err());
    assert!(
        s.read_json(&RelPath::parse("observaties/obs-bestaat-niet.json").unwrap())
            .unwrap()
            .is_none()
    );
}
