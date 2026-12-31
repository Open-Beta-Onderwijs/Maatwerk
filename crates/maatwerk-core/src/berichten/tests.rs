// SPDX-License-Identifier: AGPL-3.0-or-later

use std::time::{Duration, SystemTime, UNIX_EPOCH};

use serde_json::{Value, json};

use super::*;
use crate::paths::RelPath;
use crate::rights::{Role, Session};
use crate::storage::{Expect, Storage};

const Y: &str = "2025-2026";

// The operations with one per-test "seen on this PC" set (a test runs on its own thread).
thread_local! {
    static SEEN: std::sync::Mutex<Seen> = std::sync::Mutex::new(Seen::in_memory());
}

fn read_thread(
    s: &Storage,
    who: Option<&Session>,
    t: &ThreadId,
) -> crate::error::Result<ThreadView> {
    SEEN.with(|seen| super::ops::read_thread(s, who, t, &seen.lock().unwrap()))
}

fn list_threads(s: &Storage, who: Option<&Session>) -> crate::error::Result<Vec<ThreadSummary>> {
    SEEN.with(|seen| super::ops::list_threads(s, who, &seen.lock().unwrap()))
}

fn mark_read(
    s: &Storage,
    who: Option<&Session>,
    t: &ThreadId,
    now: SystemTime,
) -> crate::error::Result<Option<String>> {
    SEEN.with(|seen| super::ops::mark_read(s, who, t, now, seen))
}

/// Teachers A (`gebr-a`, group 3a: jaarlaag 3 Havo) and B (`gebr-b`, group 4a: jaarlaag 4) of nat,
/// voorzitter V (`gebr-v`, no group), C (`gebr-c`, bio), the admin. Exam `t1` (jaarlaag 3, Havo)
/// with resit `t1h`, PO `p1` (jaarlaag 3), opdracht `opdracht_1` (nat).
fn setup() -> (tempfile::TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let s =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    let put = |rel: &str, v: Value| {
        s.write_json(&RelPath::parse(rel).unwrap(), &v, Expect::Any)
            .unwrap();
    };
    for (id, admin, vak) in [
        ("admin", true, "nat"),
        ("gebr-a", false, "nat"),
        ("gebr-b", false, "nat"),
        ("gebr-v", false, "nat"),
        ("gebr-c", false, "bio"),
    ] {
        put(
            &format!("gebruikers/{id}.json"),
            json!({ "id": id, "isAdmin": admin, "actief": true, "vakken": [vak] }),
        );
    }
    put(
        "school.json",
        json!({ "naam": "S", "minAppVersion": "0.40.0",
                "secties": { "nat": { "voorzitter": "gebr-v" } } }),
    );
    put(
        &format!("{Y}/groups/3a.json"),
        json!({ "id": "3a", "subject": "nat", "jaarlaag": "3", "schoolsoort": ["Havo"],
                "docenten": ["gebr-a"], "student_ids": ["1"] }),
    );
    put(
        &format!("{Y}/groups/4a.json"),
        json!({ "id": "4a", "subject": "nat", "jaarlaag": "4", "schoolsoort": ["Havo"],
                "docenten": ["gebr-b"], "student_ids": ["2"] }),
    );
    put(
        &format!("{Y}/exams/t1.json"),
        json!({ "id": "t1", "title": "H1", "kind": "toets", "subject": "nat", "jaarlaag": "3",
                "schoolsoort": ["Havo"], "volgnummer": 302 }),
    );
    put(
        &format!("{Y}/exams/t1h.json"),
        json!({ "id": "t1h", "title": "H1 herkansing", "kind": "toets", "subject": "nat",
                "jaarlaag": "3", "schoolsoort": ["Havo"], "parent_id": "t1",
                "volgnummer": 302, "description": "HERKANSING" }),
    );
    put(
        &format!("{Y}/exams/p1.json"),
        json!({ "id": "p1", "title": "PO", "kind": "po", "subject": "nat", "jaarlaag": "3" }),
    );
    put(
        "opdrachten/opdracht_1/opdracht.json",
        json!({ "id": "opdracht_1", "naam": "Eenheden", "vakken": ["nat"] }),
    );
    put(
        "rubrics/rubric_1.json",
        json!({ "id": "rubric_1", "naam": "Verslag", "subject": "nat",
                "schoolsoort": ["Havo"], "jaarlagen": ["4"], "obs_ids": [],
                "categories": [{ "id": "a", "naam": "Theorie", "max": 4, "soort": "normaal",
                    "obs_ids": [], "niveaus": [{ "min": 0, "max": 2, "uitleg": "x" },
                                               { "min": 3, "max": 4, "uitleg": "y" }] }] }),
    );
    (tmp, s)
}

fn docent(id: &str) -> Session {
    Session {
        user_id: id.to_owned(),
        role: Role::Docent(None),
    }
}

fn t1() -> ThreadId {
    ThreadId::parse("toets_2025-2026_t1").unwrap()
}

fn op1() -> ThreadId {
    ThreadId::parse("opdracht_opdracht_1").unwrap()
}

fn rb1() -> ThreadId {
    ThreadId::parse("rubric_rubric_1").unwrap()
}

fn at(secs: u64) -> SystemTime {
    UNIX_EPOCH + Duration::from_secs(1_764_930_000 + secs)
}

fn text(t: &str) -> MessageInput {
    MessageInput {
        text: t.to_owned(),
        tags: vec![],
        quote_of: None,
    }
}

fn tag(kind: TagKind, id: &str, label: &str) -> Tag {
    Tag {
        kind,
        id: id.to_owned(),
        label: label.to_owned(),
        max_points: None,
        rtti: None,
        niveau: None,
    }
}

fn with_tags(t: &str, tags: Vec<Tag>) -> MessageInput {
    MessageInput {
        text: t.to_owned(),
        tags,
        quote_of: None,
    }
}

fn post(s: &Storage, who: &str, thread: &ThreadId, input: &MessageInput, secs: u64) -> Message {
    post_message(s, Some(&docent(who)), thread, input, at(secs)).unwrap()
}

fn code(r: Result<impl std::fmt::Debug, crate::Error>) -> &'static str {
    r.unwrap_err().code()
}

#[test]
fn thread_ids_round_trip_and_reject_unsafe_names() {
    assert_eq!(t1().to_string(), "toets_2025-2026_t1");
    assert_eq!(
        t1(),
        ThreadId::Toets {
            year: Y.into(),
            exam: "t1".into()
        }
    );
    assert_eq!(op1().to_string(), "opdracht_opdracht_1");
    for bad in [
        "toets_2025_t1",
        "toets_2025-2026_",
        "toets_2025-2026_../x",
        "opdracht_",
        "opdracht_a/b",
        "leerling_x",
        "",
    ] {
        assert!(ThreadId::parse(bad).is_err(), "{bad}");
    }
    assert!(t1().message_path("../x").is_err());
    assert_eq!(
        t1().message_path("m1").unwrap().as_str(),
        "berichten/toets_2025-2026_t1/m1.json"
    );
}

#[test]
fn message_ids_sort_by_time() {
    let a = new_message_id(at(1)).unwrap();
    let b = new_message_id(at(2)).unwrap();
    assert!(a < b, "{a} {b}");
    assert_eq!(a.len(), "20251205T102001000Z-".len() + 8, "{a}");
}

#[test]
fn a_resit_has_its_own_thread() {
    // Review 48 M1 (user, 2026-12-05): a `#vraag` tag means a question of its own attempt.
    let (_t, s) = setup();
    let resit = ThreadId::parse("toets_2025-2026_t1h").unwrap();
    assert_eq!(exam_thread_id(&s, Y, "t1h").unwrap(), resit);
    assert_eq!(exam_thread_id(&s, Y, "t1").unwrap(), t1());
    assert!(exam_thread_id(&s, Y, "gone").is_err());
    // The resit's audience is the family's; its badge is the attempt's code.
    let target = target_of(&s, &resit).unwrap().unwrap();
    let original = target_of(&s, &t1()).unwrap().unwrap();
    assert_eq!(target.linked, original.linked);
    assert_eq!(target.badge.unwrap().code, "H302-H");
    assert_eq!(original.badge.unwrap().code, "H302");
}

/// Review M3.4 M1: the audience is the teachers of the exam's groups (M3 decision 47).
#[test]
fn the_groups_of_the_exam_decide_who_reads_its_thread() {
    let (_t, s) = setup();
    let put = |rel: &str, v: Value| {
        s.write_json(&RelPath::parse(rel).unwrap(), &v, Expect::Any)
            .unwrap();
    };
    let group = |id: &str, soort: &str, docent: &str| {
        put(
            &format!("{Y}/groups/{id}.json"),
            json!({ "id": id, "subject": "nat", "jaarlaag": "3", "schoolsoort": [soort],
                    "docenten": [docent], "student_ids": [] }),
        );
    };
    let linked = |id: &str| -> Vec<String> {
        let thread = ThreadId::parse(&format!("toets_{Y}_{id}")).unwrap();
        let target = target_of(&s, &thread).unwrap().unwrap();
        target.linked.into_iter().collect()
    };
    group("3b", "Havo", "gebr-b");
    group("3g", "Gymnasium", "gebr-v");
    assert_eq!(linked("t1"), ["gebr-a", "gebr-b"], "no groepen: every one");
    let read = |id: &str| {
        s.read_json(&RelPath::parse(&format!("{Y}/exams/{id}.json")).unwrap())
            .unwrap()
            .unwrap()
    };
    // Without the locks: only the reading is tested here.
    crate::locks::unlocked(|| {
        for id in ["t1", "t1h"] {
            let mut e = read(id);
            e["groepen"] = json!(["3a", "3g"]);
            put(&format!("{Y}/exams/{id}.json"), e);
        }
        Ok(())
    })
    .unwrap();
    for id in ["t1", "t1h"] {
        // 3b is unticked; 3g takes the exam though the exam's own schoolsoort is Havo.
        assert_eq!(linked(id), ["gebr-a", "gebr-v"], "{id}");
    }
}

#[test]
fn decision_100_who_reads_an_exam_thread() {
    let (_t, s) = setup();
    let target = target_of(&s, &t1()).unwrap().unwrap();
    assert_eq!(target.linked.iter().collect::<Vec<_>>(), ["gebr-a"]);
    let reads = |who: &str, role: Role| {
        let sess = Session {
            user_id: who.into(),
            role,
        };
        may_read(&s, Some(&sess), &t1(), &target, &[]).unwrap()
    };
    assert!(reads("gebr-a", Role::Docent(None)), "linked teacher");
    assert!(
        !reads("gebr-b", Role::Docent(None)),
        "teacher of another jaarlaag"
    );
    assert!(
        reads("gebr-v", Role::Docent(None)),
        "voorzitter, also logged in as docent"
    );
    assert!(reads("admin", Role::Docent(None)), "the admin");
    assert!(
        !reads("gebr-c", Role::Docent(None)),
        "teacher of another vak"
    );
    s.write_json(
        &RelPath::parse("school.json").unwrap(),
        &json!({ "naam": "S", "secties": { "nat": { "voorzitter": "gebr-v", "gast": true } } }),
        Expect::Any,
    )
    .unwrap();
    assert!(!reads("gast-nat", Role::Gast("nat".into())), "a Gast never");
    assert!(
        !may_read(&s, None, &t1(), &target, &[]).unwrap(),
        "no session"
    );
}

#[test]
fn a_tagged_colleague_reads_and_replies_until_the_tag_is_deleted() {
    let (_t, s) = setup();
    let b = docent("gebr-b");
    assert_eq!(code(read_thread(&s, Some(&b), &t1())), "forbidden");
    let m = post(
        &s,
        "gebr-a",
        &t1(),
        &with_tags(
            "Kijk even \u{FFFC}",
            vec![tag(TagKind::Collega, "gebr-b", "B")],
        ),
        1,
    );
    assert_eq!(read_thread(&s, Some(&b), &t1()).unwrap().messages.len(), 1);
    post(&s, "gebr-b", &t1(), &text("Doe ik"), 2);
    delete_message(&s, Some(&docent("gebr-a")), &t1(), &m.id).unwrap();
    assert_eq!(code(read_thread(&s, Some(&b), &t1())), "forbidden");
}

#[test]
fn opdracht_threads_are_for_the_teachers_of_the_vak() {
    let (_t, s) = setup();
    let target = target_of(&s, &op1()).unwrap().unwrap();
    assert_eq!(
        target.linked.iter().collect::<Vec<_>>(),
        ["admin", "gebr-a", "gebr-b", "gebr-v"]
    );
    assert_eq!(target.title, "Eenheden");
    post(&s, "gebr-b", &op1(), &text("Opgave 2 klopt niet"), 1);
    assert_eq!(
        code(read_thread(&s, Some(&docent("gebr-c")), &op1())),
        "forbidden"
    );
    assert!(
        read_thread(&s, Some(&docent("gebr-v")), &op1()).is_ok(),
        "the voorzitter teaches nat"
    );
}

/// Step 52 (decision 151): a version's thread is named "<naam> · Versie B".
#[test]
fn a_version_thread_names_its_letter() {
    let (_t, s) = setup();
    s.write_json(
        &RelPath::parse("opdrachten/opdracht_1/opdracht.json").unwrap(),
        &json!({ "id": "opdracht_1", "naam": "Eenheden", "vakken": ["nat"], "versie": "B",
                 "versieGroep": "opdracht_0" }),
        Expect::Any,
    )
    .unwrap();
    let target = target_of(&s, &op1()).unwrap().unwrap();
    assert_eq!(target.title, "Eenheden · Versie B");
}

#[test]
fn the_admin_reads_every_opdracht_thread() {
    let (_t, s) = setup();
    s.write_json(
        &RelPath::parse("gebruikers/admin.json").unwrap(),
        &json!({ "id": "admin", "isAdmin": true, "actief": true, "vakken": ["bio"] }),
        Expect::Any,
    )
    .unwrap();
    let target = target_of(&s, &op1()).unwrap().unwrap();
    assert!(!target.linked.contains("admin"), "not a nat teacher");
    post(&s, "gebr-b", &op1(), &text("Opgave 2 klopt niet"), 1);
    let admin = docent("admin");
    assert_eq!(
        read_thread(&s, Some(&admin), &op1())
            .unwrap()
            .messages
            .len(),
        1
    );
    post(&s, "admin", &op1(), &text("Pas ik aan"), 2);
    assert!(
        list_threads(&s, Some(&admin))
            .unwrap()
            .iter()
            .any(|t| t.thread == op1().to_string()),
        "in the admin's list"
    );
}

#[test]
fn decision_121_tags_per_thread_kind() {
    let (_t, s) = setup();
    let a = Some(docent("gebr-a"));
    let p1 = ThreadId::parse("toets_2025-2026_p1").unwrap();
    let one = |thread: &ThreadId, kind| {
        post_message(
            &s,
            a.as_ref(),
            thread,
            &with_tags("x \u{FFFC}", vec![tag(kind, "1", "L")]),
            at(1),
        )
        .map(|_| ())
    };
    assert!(one(&op1(), TagKind::Collega).is_ok());
    assert!(one(&op1(), TagKind::Observatie).is_ok());
    assert_eq!(code(one(&op1(), TagKind::Leerling)), "invalid_argument");
    assert_eq!(code(one(&op1(), TagKind::Vraag)), "invalid_argument");
    assert!(one(&t1(), TagKind::Vraag).is_ok());
    assert!(one(&t1(), TagKind::Leerling).is_ok());
    assert_eq!(code(one(&t1(), TagKind::Categorie)), "invalid_argument");
    assert!(one(&p1, TagKind::Categorie).is_ok());
    assert_eq!(code(one(&p1, TagKind::Vraag)), "invalid_argument");
}

#[test]
fn the_text_must_match_its_tags_and_not_be_empty() {
    let (_t, s) = setup();
    let a = Some(docent("gebr-a"));
    let send = |input: MessageInput| post_message(&s, a.as_ref(), &t1(), &input, at(1));
    assert_eq!(code(send(text("  \n "))), "invalid_argument");
    assert_eq!(
        code(send(with_tags(
            "geen markering",
            vec![tag(TagKind::Vraag, "3", "3")]
        ))),
        "invalid_argument"
    );
    assert_eq!(code(send(text("\u{FFFC}"))), "invalid_argument");
    assert_eq!(
        code(send(text(&"x".repeat(MAX_TEXT_CHARS + 1)))),
        "invalid_argument"
    );
    assert_eq!(
        code(send(with_tags(
            "\u{FFFC}",
            vec![tag(TagKind::Vraag, "3", " ")]
        ))),
        "invalid_argument"
    );
    // A tag alone is a message; Shift+Enter lines are kept, trailing space goes.
    let mut vraag = tag(TagKind::Vraag, "3", "3");
    vraag.max_points = Some(4.0);
    vraag.rtti = Some("T1".into());
    let m = send(with_tags("\u{FFFC}\nregel 2  ", vec![vraag.clone()])).unwrap();
    assert_eq!(m.text, "\u{FFFC}\nregel 2");
    assert_eq!(m.tags, [vraag]);
    // Points and the level are kept only on a vraag tag.
    let mut obs = tag(TagKind::Observatie, "o1", "Eenheden");
    obs.max_points = Some(1.0);
    obs.niveau = Some("O".into());
    let m = send(with_tags("\u{FFFC}", vec![obs])).unwrap();
    assert_eq!((m.tags[0].max_points, &m.tags[0].niveau), (None, &None));
    // M6 decision 88: the level of a question in OBIT or Bloom.
    let mut obit = tag(TagKind::Vraag, "4", "4");
    obit.niveau = Some("I".into());
    let m = send(with_tags("\u{FFFC}", vec![obit.clone()])).unwrap();
    assert_eq!(m.tags, [obit]);
}

#[test]
fn the_message_file_shape_of_decision_125() {
    let (_t, s) = setup();
    let first = post(&s, "gebr-a", &t1(), &text("Hallo"), 1);
    let mut reply = text("Reactie");
    reply.quote_of = Some(first.id.clone());
    let m = post(&s, "gebr-v", &t1(), &reply, 2);
    let rel = t1().message_path(&m.id).unwrap();
    let mut on_disk = s.read_json(&rel).unwrap().unwrap();
    on_disk.as_object_mut().unwrap().remove("_meta");
    assert_eq!(
        on_disk,
        json!({ "id": m.id, "author": "gebr-v", "createdAt": "2025-12-05T10:20:02.000Z",
                "text": "Reactie", "tags": [], "quoteOf": first.id })
    );
    let mut gone = text("x");
    gone.quote_of = Some("nope".into());
    assert_eq!(
        code(post_message(
            &s,
            Some(&docent("gebr-a")),
            &t1(),
            &gone,
            at(3)
        )),
        "invalid_argument"
    );
}

#[test]
fn messages_raise_nothing_below_the_folder_floor() {
    // 0.41 and 0.44 are below the folder floor (decision 228, review 1.0 m31): no raise, also
    // not on a school.json with a lower value.
    let (_t, s) = setup();
    let school = || {
        s.read_json(&RelPath::parse("school.json").unwrap())
            .unwrap()
            .unwrap()
    };
    let before = school();
    post(&s, "gebr-a", &t1(), &text("Hallo"), 1);
    post(&s, "gebr-a", &rb1(), &text("Hallo"), 2);
    assert_eq!(school(), before);
    assert!(!crate::app_version::above_floor(BERICHTEN_MIN_APP_VERSION));
    assert!(!crate::app_version::above_floor(
        RUBRIC_BERICHTEN_MIN_APP_VERSION
    ));
}

#[test]
fn only_the_author_edits_or_deletes() {
    let (_t, s) = setup();
    let m = post(&s, "gebr-a", &t1(), &text("Eerst"), 1);
    let v = Some(docent("gebr-v"));
    assert_eq!(
        code(edit_message(
            &s,
            v.as_ref(),
            &t1(),
            &m.id,
            &text("Nee"),
            at(2)
        )),
        "forbidden"
    );
    assert_eq!(
        code(delete_message(&s, v.as_ref(), &t1(), &m.id)),
        "forbidden"
    );
    let a = Some(docent("gebr-a"));
    let edited = edit_message(&s, a.as_ref(), &t1(), &m.id, &text("Daarna"), at(5)).unwrap();
    assert_eq!(edited.text, "Daarna");
    assert_eq!(edited.created_at, m.created_at);
    assert_eq!(
        edited.edited_at.as_deref(),
        Some("2025-12-05T10:20:05.000Z")
    );
    let deleted = delete_message(&s, a.as_ref(), &t1(), &m.id).unwrap();
    assert!(deleted.deleted && deleted.text.is_empty() && deleted.tags.is_empty());
    assert_eq!(
        code(edit_message(
            &s,
            a.as_ref(),
            &t1(),
            &m.id,
            &text("Terug"),
            at(6)
        )),
        "invalid_argument"
    );
    let view = read_thread(&s, a.as_ref(), &t1()).unwrap();
    assert_eq!(view.messages, [deleted]);
}

#[test]
fn a_gast_never_writes_or_lists() {
    let (_t, s) = setup();
    post(&s, "gebr-a", &t1(), &text("Hallo"), 1);
    s.set_guest(true);
    let gast = Session {
        user_id: "gast-nat".into(),
        role: Role::Gast("nat".into()),
    };
    assert_eq!(
        code(post_message(&s, Some(&gast), &t1(), &text("x"), at(2))),
        "read_only"
    );
    assert!(list_threads(&s, Some(&gast)).unwrap().is_empty());
    assert_eq!(mark_read(&s, Some(&gast), &t1(), at(3)).unwrap(), None);
}

#[test]
fn unread_counts_messages_by_others_since_the_last_read() {
    let (_t, s) = setup();
    let a = Some(docent("gebr-a"));
    post(&s, "gebr-a", &t1(), &text("Eigen"), 1);
    post(&s, "gebr-v", &t1(), &text("Een"), 2);
    let gone = post(&s, "gebr-v", &t1(), &text("Weg"), 3);
    delete_message(&s, Some(&docent("gebr-v")), &t1(), &gone.id).unwrap();
    assert_eq!(read_thread(&s, a.as_ref(), &t1()).unwrap().unread, 1);
    // The writer's clock was ahead: the read time is the newest message, not our now.
    let stored = mark_read(&s, a.as_ref(), &t1(), at(0)).unwrap().unwrap();
    assert_eq!(stored, "2025-12-05T10:20:03.000Z");
    let view = read_thread(&s, a.as_ref(), &t1()).unwrap();
    assert_eq!(
        (view.unread, view.last_read.as_deref()),
        (0, Some(stored.as_str()))
    );
    post(&s, "gebr-v", &t1(), &text("Nieuw"), 10);
    assert_eq!(read_thread(&s, a.as_ref(), &t1()).unwrap().unread, 1);
    // An older read time never replaces a newer one. Since 0.47 (decision 199) the read state
    // is its own file; the user file is not touched.
    let user_before = s
        .read_json(&RelPath::parse("gebruikers/gebr-a.json").unwrap())
        .unwrap();
    mark_read(&s, a.as_ref(), &t1(), at(20)).unwrap();
    mark_read(&s, a.as_ref(), &t1(), at(15)).unwrap();
    let state = s
        .read_json(&RelPath::parse("berichten-gelezen/gebr-a.json").unwrap())
        .unwrap()
        .unwrap();
    assert_eq!(
        state[READ_FIELD]["toets_2025-2026_t1"],
        "2025-12-05T10:20:20.000Z"
    );
    let user_after = s
        .read_json(&RelPath::parse("gebruikers/gebr-a.json").unwrap())
        .unwrap();
    assert_eq!(user_after, user_before);
}

#[test]
fn the_menu_preview_names_a_tagged_colleague_by_full_name() {
    // Decision 165: "Jan de Vries", not the saved "J. de Vries (VRI)"; a colleague without a
    // readable name keeps the saved label.
    let (_t, s) = setup();
    s.write_json(
        &RelPath::parse("gebruikers/gebr-b.json").unwrap(),
        &json!({ "id": "gebr-b", "voornaam": "Jan", "tussenvoegsel": "de", "achternaam": "Vries",
                 "isAdmin": false, "actief": true, "vakken": ["nat"] }),
        Expect::Any,
    )
    .unwrap();
    post(
        &s,
        "gebr-v",
        &t1(),
        &with_tags(
            "\u{FFFC} en \u{FFFC}",
            vec![
                tag(TagKind::Collega, "gebr-b", "J. de Vries (VRI)"),
                tag(TagKind::Collega, "gebr-weg", "O. Oud (OUD)"),
            ],
        ),
        1,
    );
    let list = list_threads(&s, Some(docent("gebr-a")).as_ref()).unwrap();
    assert_eq!(
        list[0].preview.as_deref(),
        Some("@Jan de Vries en @O. Oud (OUD)")
    );
}

#[test]
fn the_menu_lists_readable_threads_newest_first_without_student_names() {
    let (_t, s) = setup();
    let a = Some(docent("gebr-a"));
    post(
        &s,
        "gebr-v",
        &t1(),
        &with_tags(
            "\u{FFFC} en \u{FFFC}: zie \u{FFFC}",
            vec![
                tag(TagKind::Leerling, "1", "Sem de Vries"),
                tag(TagKind::Collega, "gebr-a", "A. Jansen"),
                tag(TagKind::Vraag, "3", "3"),
            ],
        ),
        1,
    );
    post(&s, "gebr-b", &op1(), &text("Opdracht"), 2);
    // A thread whose opdracht is gone is left out; one of another vak too.
    s.write_json(
        &RelPath::parse("berichten/opdracht_weg/20251205T102000000Z-00000000.json").unwrap(),
        &json!({ "id": "20251205T102000000Z-00000000", "author": "gebr-b",
                 "createdAt": "2025-12-05T10:20:09.000Z", "text": "x", "tags": [] }),
        Expect::Missing,
    )
    .unwrap();
    let list = list_threads(&s, a.as_ref()).unwrap();
    let ids: Vec<&str> = list.iter().map(|t| t.thread.as_str()).collect();
    assert_eq!(ids, ["opdracht_opdracht_1", "toets_2025-2026_t1"]);
    let exam = &list[1];
    assert_eq!(
        exam.preview.as_deref(),
        Some("&leerling en @A. Jansen: zie #3")
    );
    assert_eq!((exam.unread, exam.tagged), (1, 1));
    assert_eq!(exam.title, "H1");
    // The badge of the menu row (design 4): the original's code and test type.
    assert_eq!(exam.code.as_deref(), Some("H302"));
    assert_eq!(
        exam.exam_type.as_deref(),
        Some(""),
        "no type: a plain toets"
    );
    assert!(!exam.diagnostic);
    let opd = &list[0];
    assert_eq!(
        (opd.code.as_deref(), opd.exam_type.as_deref()),
        (None, None)
    );
    assert!(
        list_threads(&s, Some(&docent("gebr-c")))
            .unwrap()
            .is_empty()
    );
}

#[test]
fn the_generic_file_commands_refuse_berichten() {
    let (_t, s) = setup();
    let a = docent("gebr-a");
    // The read state too (0.47, decision 199): only `berichten_mark_read` writes it.
    for rel in [
        "berichten/toets_2025-2026_t1/x.json",
        "Berichten/x.json",
        "berichten-gelezen/gebr-a.json",
    ] {
        let rel = RelPath::parse(rel).unwrap();
        assert!(is_berichten_path(&rel));
        let r = crate::rights::check_json_write(&s, Some(&a), &rel, Some(&json!({})));
        assert_eq!(code(r), "forbidden");
    }
    assert!(!is_berichten_path(
        &RelPath::parse("berichtenx/a.json").unwrap()
    ));
}

#[test]
fn two_machines_writing_at_once_keep_both_messages() {
    // One file per message (decision 125): two posts in the same millisecond from two PCs are
    // two files with their own random suffix; nothing is overwritten.
    let (_t, s) = setup();
    let a = post(&s, "gebr-a", &t1(), &text("Van PC 1"), 7);
    let v = post(&s, "gebr-v", &t1(), &text("Van PC 2"), 7);
    assert_ne!(a.id, v.id);
    assert_eq!(a.id[..19], v.id[..19], "same time stamp");
    let view = read_thread(&s, Some(&docent("gebr-a")), &t1()).unwrap();
    assert_eq!(view.messages.len(), 2);
    assert_eq!(view.unread, 1, "the other PC's message");
}

#[test]
fn a_conflict_copy_of_a_message_is_not_shown_or_counted() {
    // A sync client's conflict copy (plain data: another file name, the same id inside) is
    // skipped, so the message shows once and counts once.
    let (_t, s) = setup();
    let m = post(&s, "gebr-v", &t1(), &text("Origineel"), 3);
    let copy = json!({ "id": m.id, "author": "gebr-v", "createdAt": m.created_at,
                       "text": "Kopie", "tags": [] });
    s.write_json(
        &RelPath::parse(&format!("berichten/{}/{}-DESKTOP-PC2.json", t1(), m.id)).unwrap(),
        &copy,
        Expect::Missing,
    )
    .unwrap();
    let view = read_thread(&s, Some(&docent("gebr-a")), &t1()).unwrap();
    assert_eq!(view.messages.len(), 1);
    assert_eq!(view.messages[0].text, "Origineel");
    assert_eq!(view.unread, 1);
    let list = list_threads(&s, Some(&docent("gebr-a"))).unwrap();
    assert_eq!(list[0].unread, 1);
}

#[test]
fn a_colleague_who_leaves_the_sectie_stops_reading_unless_tagged() {
    let (_t, s) = setup();
    post(&s, "gebr-v", &t1(), &text("Voor de docent van 3a"), 1);
    let a = docent("gebr-a");
    assert!(read_thread(&s, Some(&a), &t1()).is_ok());
    // Taken off the group (left the sectie or the class): no longer linked.
    s.write_json(
        &RelPath::parse(&format!("{Y}/groups/3a.json")).unwrap(),
        &json!({ "id": "3a", "subject": "nat", "jaarlaag": "3", "schoolsoort": ["Havo"],
                 "docenten": [], "student_ids": ["1"] }),
        Expect::Any,
    )
    .unwrap();
    assert_eq!(code(read_thread(&s, Some(&a), &t1())), "forbidden");
    assert!(list_threads(&s, Some(&a)).unwrap().is_empty());
    // Tagged, they read and reply again; a colleague of another vak too.
    post(
        &s,
        "gebr-v",
        &t1(),
        &with_tags(
            "\u{FFFC} en \u{FFFC}, kijken jullie mee?",
            vec![
                tag(TagKind::Collega, "gebr-a", "A"),
                tag(TagKind::Collega, "gebr-c", "C"),
            ],
        ),
        2,
    );
    assert!(read_thread(&s, Some(&a), &t1()).is_ok());
    let c = docent("gebr-c");
    let list = list_threads(&s, Some(&c)).unwrap();
    assert_eq!((list.len(), list[0].tagged), (1, 1));
    post(&s, "gebr-c", &t1(), &text("Ja"), 3);
    // An opdracht thread: a deactivated teacher of the vak is no longer linked.
    s.write_json(
        &RelPath::parse("gebruikers/gebr-b.json").unwrap(),
        &json!({ "id": "gebr-b", "isAdmin": false, "actief": false, "vakken": ["nat"] }),
        Expect::Any,
    )
    .unwrap();
    assert!(
        !target_of(&s, &op1())
            .unwrap()
            .unwrap()
            .linked
            .contains("gebr-b")
    );
}

/// Review 48 M2: one unreadable target (a corrupt opdracht.json) hides only its own thread.
#[test]
fn a_corrupt_target_hides_only_its_thread() {
    let (_tmp, s) = setup();
    post(&s, "gebr-a", &t1(), &text("Toets"), 1);
    post(&s, "gebr-b", &op1(), &text("Opdracht"), 2);
    let rel = RelPath::parse("opdrachten/opdracht_1/opdracht.json").unwrap();
    let path = s.physical_path(&rel).unwrap();
    std::fs::write(&path, s.codec().seal(&rel, b"{ kapot").unwrap()).unwrap();
    let list = list_threads(&s, Some(&docent("gebr-a"))).unwrap();
    let ids: Vec<&str> = list.iter().map(|t| t.thread.as_str()).collect();
    assert_eq!(ids, [t1().to_string()]);
}

/// Review 48 m1: tagging yourself does not keep you in a thread after the tag that let you in is
/// deleted.
#[test]
fn a_self_tag_does_not_keep_access() {
    let (_t, s) = setup();
    let b = docent("gebr-b");
    let m = post(
        &s,
        "gebr-a",
        &t1(),
        &with_tags("\u{FFFC}?", vec![tag(TagKind::Collega, "gebr-b", "B")]),
        1,
    );
    post(
        &s,
        "gebr-b",
        &t1(),
        &with_tags(
            "\u{FFFC} blijft",
            vec![tag(TagKind::Collega, "gebr-b", "B")],
        ),
        2,
    );
    delete_message(&s, Some(&docent("gebr-a")), &t1(), &m.id).unwrap();
    assert_eq!(code(read_thread(&s, Some(&b), &t1())), "forbidden");
}

// ── Rubric threads (step 51) ─────────────────────────────────────────────────

#[test]
fn rubric_thread_ids_round_trip() {
    assert_eq!(
        rb1(),
        ThreadId::Rubric {
            id: "rubric_1".into()
        }
    );
    assert_eq!(rb1().to_string(), "rubric_rubric_1");
    for bad in ["rubric_", "rubric_a/b", "rubric_.."] {
        assert_eq!(code(ThreadId::parse(bad)), "invalid_argument", "{bad}");
    }
}

#[test]
fn rubric_threads_are_for_the_teachers_of_the_vak_and_the_admin() {
    let (_t, s) = setup();
    let target = target_of(&s, &rb1()).unwrap().unwrap();
    assert_eq!(target.title, "Verslag");
    assert_eq!(target.vak, "nat");
    assert_eq!(
        target.linked.iter().collect::<Vec<_>>(),
        ["admin", "gebr-a", "gebr-b", "gebr-v"]
    );
    post(&s, "gebr-b", &rb1(), &text("Niveau 2 is vaag"), 1);
    assert_eq!(
        code(read_thread(&s, Some(&docent("gebr-c")), &rb1())),
        "forbidden",
        "a bio teacher"
    );
    let rows = list_threads(&s, Some(&docent("gebr-a"))).unwrap();
    assert!(rows.iter().any(|r| r.thread == "rubric_rubric_1"));
}

#[test]
fn a_rubric_thread_has_no_sectiebestuur_rule_and_no_gast() {
    let (_t, s) = setup();
    // The voorzitter of nat, teaching bio only, does not read it: as an opdracht thread.
    s.write_json(
        &RelPath::parse("gebruikers/gebr-v.json").unwrap(),
        &json!({ "id": "gebr-v", "isAdmin": false, "actief": true, "vakken": ["bio"] }),
        Expect::Any,
    )
    .unwrap();
    post(&s, "gebr-a", &rb1(), &text("Hallo"), 1);
    assert_eq!(
        code(read_thread(&s, Some(&docent("gebr-v")), &rb1())),
        "forbidden"
    );
    s.set_guest(true);
    let gast = Session {
        user_id: "gast-nat".into(),
        role: Role::Gast("nat".into()),
    };
    assert_eq!(
        code(post_message(&s, Some(&gast), &rb1(), &text("x"), at(2))),
        "read_only"
    );
    assert!(list_threads(&s, Some(&gast)).unwrap().is_empty());
}

#[test]
fn a_rubric_thread_takes_colleagues_and_categorieen_only() {
    let (_t, s) = setup();
    let one = |kind| {
        post_message(
            &s,
            Some(&docent("gebr-a")),
            &rb1(),
            &with_tags("x \u{FFFC}", vec![tag(kind, "1", "L")]),
            at(1),
        )
        .map(|_| ())
    };
    assert!(one(TagKind::Collega).is_ok());
    assert!(one(TagKind::Categorie).is_ok());
    for kind in [TagKind::Observatie, TagKind::Leerling, TagKind::Vraag] {
        assert_eq!(code(one(kind)), "invalid_argument", "{kind:?}");
    }
}

#[test]
fn a_deleted_rubric_hides_its_thread() {
    let (_t, s) = setup();
    post(&s, "gebr-a", &rb1(), &text("Hallo"), 1);
    s.delete(&RelPath::parse("rubrics/rubric_1.json").unwrap())
        .unwrap();
    assert!(target_of(&s, &rb1()).unwrap().is_none());
    assert!(
        list_threads(&s, Some(&docent("gebr-a")))
            .unwrap()
            .is_empty()
    );
}

/// Review 48 m3 (user 2026-12-08: grace window): a message by a writer whose clock runs slow is
/// stamped before the reader's last read; it is unread until this PC has shown it, if it is at
/// most ten minutes older than the read time.
#[test]
fn a_slow_clock_message_shortly_before_the_last_read_is_unread_until_shown() {
    let (_t, s) = setup();
    let a = Some(docent("gebr-a"));
    post(&s, "gebr-v", &t1(), &text("Een"), 600);
    mark_read(&s, a.as_ref(), &t1(), at(700)).unwrap();
    // Written later, but stamped 5 and 11 minutes before the read time (11 is outside).
    let slow = post(&s, "gebr-v", &t1(), &text("Traag"), 400);
    post(&s, "gebr-v", &t1(), &text("Te traag"), 50);
    let view = read_thread(&s, a.as_ref(), &t1()).unwrap();
    assert_eq!(view.unread_ids, std::slice::from_ref(&slow.id));
    assert_eq!(list_threads(&s, a.as_ref()).unwrap()[0].unread, 1);
    // Shown (the panel marks it read): no longer unread.
    mark_read(&s, a.as_ref(), &t1(), at(710)).unwrap();
    assert_eq!(read_thread(&s, a.as_ref(), &t1()).unwrap().unread, 0);
}

/// Review 48 m6 (user 2026-12-08): being tagged is a property of the thread for "Getagd"; the
/// count of unread tags is the card's "@" only. A self-tag does not count.
#[test]
fn tagged_ever_stays_after_reading_and_ignores_self_tags() {
    let (_t, s) = setup();
    let a = Some(docent("gebr-a"));
    let tags = |id: &str| with_tags("\u{FFFC} kijk", vec![tag(TagKind::Collega, id, "A")]);
    post(&s, "gebr-a", &t1(), &tags("gebr-a"), 1);
    let row = || list_threads(&s, a.as_ref()).unwrap().remove(0);
    assert!(!row().tagged_ever);
    post(&s, "gebr-v", &t1(), &tags("gebr-a"), 2);
    assert_eq!((row().tagged, row().tagged_ever), (1, true));
    mark_read(&s, a.as_ref(), &t1(), at(3)).unwrap();
    assert_eq!((row().tagged, row().tagged_ever), (0, true));
}

/// Review 48 m2, since 0.47 (decision 199): a read mark writes the read-state file (new rev)
/// and never the user file, so a cached user file cannot write an old read state back.
#[test]
fn mark_read_writes_its_own_file() {
    let (_t, s) = setup();
    let a = Some(docent("gebr-a"));
    let rev = |rel: &str| {
        s.read_json(&RelPath::parse(rel).unwrap())
            .unwrap()
            .map_or(0, |v| v["_meta"]["rev"].as_u64().unwrap_or(0))
    };
    let (user, state) = ("gebruikers/gebr-a.json", "berichten-gelezen/gebr-a.json");
    post(&s, "gebr-v", &t1(), &text("Een"), 1);
    let user_rev = rev(user);
    mark_read(&s, a.as_ref(), &t1(), at(2)).unwrap();
    assert_eq!(rev(state), 1);
    assert_eq!(rev(user), user_rev);
    // Nothing newer: the file is left as it is.
    mark_read(&s, a.as_ref(), &t1(), at(1)).unwrap();
    assert_eq!(rev(state), 1);
}

#[test]
fn a_listing_reads_the_role_and_school_json_once() {
    // Review 1.0 m30: one listing checks every thread against the role, the admin flag and
    // `school.json` it read for the first thread; the next listing reads them again.
    let (_t, s) = setup();
    let p1 = ThreadId::parse("toets_2025-2026_p1").unwrap();
    let t1_target = target_of(&s, &t1()).unwrap().unwrap();
    let p1_target = target_of(&s, &p1).unwrap().unwrap();
    let v = docent("gebr-v");
    let mut viewer = super::access::Viewer::new(&s, Some(&v));
    assert!(
        viewer.may_read(&t1(), &t1_target, &[]).unwrap(),
        "voorzitter"
    );
    // The voorzitter loses the sectie and is deactivated during the listing.
    s.write_json(
        &RelPath::parse("school.json").unwrap(),
        &json!({ "naam": "S", "secties": {} }),
        Expect::Any,
    )
    .unwrap();
    s.write_json(
        &RelPath::parse("gebruikers/gebr-v.json").unwrap(),
        &json!({ "id": "gebr-v", "isAdmin": false, "actief": false, "vakken": ["nat"] }),
        Expect::Any,
    )
    .unwrap();
    assert!(
        viewer.may_read(&p1, &p1_target, &[]).unwrap(),
        "the listing keeps what it read"
    );
    assert!(
        !may_read(&s, Some(&v), &p1, &p1_target, &[]).unwrap(),
        "the next listing sees the change"
    );
    // A teacher of another vak reads neither, whichever thread came first.
    let c = docent("gebr-c");
    let mut viewer = super::access::Viewer::new(&s, Some(&c));
    assert!(!viewer.may_read(&t1(), &t1_target, &[]).unwrap());
    assert!(!viewer.may_read(&p1, &p1_target, &[]).unwrap());
}
