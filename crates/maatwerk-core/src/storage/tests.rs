// SPDX-License-Identifier: AGPL-3.0-or-later

//! Storage spec rows (`docs/specs/storage-spec.md`). Test names start with the row id.

use std::sync::Mutex;
use std::time::{Duration, UNIX_EPOCH};

use serde_json::json;

use super::*;
use crate::integrity::StampState;

fn rel(s: &str) -> RelPath {
    RelPath::parse(s).unwrap()
}

fn setup() -> (tempfile::TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let storage =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    (tmp, storage)
}

/// The plain content of the logical file `p` as it is on disk (opened by the folder's codec).
fn disk(s: &Storage, p: &str) -> Vec<u8> {
    let physical = s.codec().physical(&rel(p)).unwrap();
    let stored = fs::read(s.data_dir().resolve(&physical).unwrap()).unwrap();
    s.codec().open(&rel(p), stored).unwrap()
}

/// Writes `bytes` as the logical file `p` behind Storage's back (sealed as Maatwerk would).
fn put(s: &Storage, p: &str, bytes: &[u8]) {
    let physical = s.codec().physical(&rel(p)).unwrap();
    let path = s.data_dir().resolve(&physical).unwrap();
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    fs::write(path, s.codec().seal(&rel(p), bytes).unwrap()).unwrap();
}

#[derive(Default)]
struct Notes(Mutex<Vec<String>>);

impl WriteObserver for Notes {
    fn will_change(&self, rel: &RelPath) {
        self.0.lock().unwrap().push(format!("will {rel}"));
    }
    fn change_failed(&self, rel: &RelPath) {
        self.0.lock().unwrap().push(format!("failed {rel}"));
    }
    fn note_write(&self, rel: &RelPath, content: &[u8]) {
        self.0
            .lock()
            .unwrap()
            .push(format!("write {rel} {}", String::from_utf8_lossy(content)));
    }
    fn note_delete(&self, rel: &RelPath) {
        self.0.lock().unwrap().push(format!("delete {rel}"));
    }
}

#[test]
fn s07_hash_is_sha1_hex_of_the_bytes() {
    assert_eq!(hash_hex(b"abc"), "a9993e364706816aba3e25717850c26c9cd0d89d");
    let (_t, s) = setup();
    assert_eq!(s.read_json_versioned(&rel("missing.json")).unwrap(), None);
    put(&s, "x.json", b"{\"a\": 1}");
    let v = s.read_json_versioned(&rel("x.json")).unwrap().unwrap();
    assert_eq!(v.hash, hash_hex(b"{\"a\": 1}"));
    assert_eq!(v.data, json!({"a": 1}));
}

#[test]
fn s08_read_json_distinguishes_missing_from_corrupt() {
    let (_t, s) = setup();
    assert_eq!(s.read_json(&rel("nope.json")).unwrap(), None);
    put(&s, "bad.json", b"{\"a\":");
    assert_eq!(
        s.read_json(&rel("bad.json")).unwrap_err().code(),
        "corrupt_json"
    );
    put(&s, "bom.json", b"\xEF\xBB\xBF{}");
    assert_eq!(
        s.read_json(&rel("bom.json")).unwrap_err().code(),
        "corrupt_json"
    );
    put(&s, "null.json", b"null");
    assert_eq!(s.read_json(&rel("null.json")).unwrap(), Some(Value::Null));
}

#[test]
fn s09_versioned_read_corrupt_is_an_error() {
    let (_t, s) = setup();
    put(&s, "bad.json", b"nope");
    assert_eq!(
        s.read_json_versioned(&rel("bad.json")).unwrap_err().code(),
        "corrupt_json"
    );
}

#[test]
fn s10_write_json_is_js_stringify_with_stamp_and_newline_and_returns_its_hash() {
    let (_t, s) = setup();
    let value = json!({"b": [1, 2.5], "a": {"x": null}});
    let hash = s.write_json(&rel("a/b.json"), &value, Expect::Any).unwrap();
    // C19 stamp as the last key, C13 trailing newline.
    let mut stamped = value.clone();
    crate::integrity::stamp(&mut stamped);
    let stamp = stamped["_meta"]["hash"].as_str().unwrap();
    let text = format!(
        "{{\n  \"b\": [\n    1,\n    2.5\n  ],\n  \"a\": {{\n    \"x\": null\n  }},\n  \"_meta\": {{\n    \"hash\": \"{stamp}\"\n  }}\n}}\n"
    );
    assert_eq!(disk(&s, "a/b.json"), text.as_bytes());
    assert_eq!(hash, hash_hex(text.as_bytes()));
    s.write_json(&rel("n.json"), &Value::Null, Expect::Any)
        .unwrap();
    assert_eq!(disk(&s, "n.json"), b"null\n");
}

#[test]
fn s11_cas_writes_on_matching_hash_and_conflicts_otherwise() {
    let (_t, s) = setup();
    let h1 = s
        .write_json(&rel("c.json"), &json!(1), Expect::Missing)
        .unwrap();
    let h2 = s
        .write_json(&rel("c.json"), &json!(2), Expect::Hash(&h1))
        .unwrap();
    let err = s
        .write_json(&rel("c.json"), &json!(3), Expect::Hash(&h1))
        .unwrap_err();
    assert_eq!(err.code(), "conflict");
    assert_eq!(disk(&s, "c.json"), b"2\n");
    // The temp file written before the check is removed on a conflict.
    assert_eq!(data_files(&s), vec!["c.json"]);
    assert_eq!(h2, hash_hex(b"2\n"));
}

#[test]
fn s12_expect_missing_requires_absence() {
    let (_t, s) = setup();
    s.write_json(&rel("m.json"), &json!(1), Expect::Missing)
        .unwrap();
    let err = s
        .write_json(&rel("m.json"), &json!(2), Expect::Missing)
        .unwrap_err();
    assert_eq!(err.code(), "conflict");
    assert_eq!(disk(&s, "m.json"), b"1\n");
}

#[test]
fn s13_s16_no_lock_files_in_the_data_folder() {
    // C3: no `.lock` next to any file, score or not; a leftover `.lock` from the old app does
    // not block anything.
    let (_t, s) = setup();
    put(&s, "school.json.lock", b"");
    s.write_json(&rel("school.json"), &json!({}), Expect::Any)
        .unwrap();
    s.write_json(&rel("2025-2026/scores/nat/1.json"), &json!({}), Expect::Any)
        .unwrap();
    s.delete(&rel("school.json")).unwrap();
    assert_eq!(
        data_files(&s),
        vec!["2025-2026/scores/nat/1.json", "school.json.lock"]
    );
}

/// Every file of the folder by its logical name, sorted, without what a new folder starts
/// with (`config.json`, the key file and its copy); a foreign file by its physical name.
fn data_files(s: &Storage) -> Vec<String> {
    let mut names: Vec<String> = walk(s.data_dir().root())
        .iter()
        .map(|p| {
            let physical = s.data_dir().rel_of(p).unwrap();
            s.codec().logical_of(&physical).unwrap_or(physical)
        })
        .filter(|n| {
            n != "config.json" && n != crate::vault::KEY_FILE && !n.starts_with("snapshots/")
        })
        .collect();
    names.sort();
    names
}

fn walk(dir: &Path) -> Vec<PathBuf> {
    let mut out = vec![];
    for e in fs::read_dir(dir).unwrap() {
        let p = e.unwrap().path();
        if p.is_dir() {
            out.extend(walk(&p))
        } else {
            out.push(p)
        }
    }
    out
}

#[test]
fn s18_own_writes_and_deletes_are_noted() {
    let (_t, mut s) = setup();
    let notes = Arc::new(Notes::default());
    s.set_observer(notes.clone());
    s.write_json(&rel("a.json"), &json!([1]), Expect::Any)
        .unwrap();
    s.write_text(&rel("opdrachten/x.typ"), "= Hi", Expect::Any)
        .unwrap();
    s.delete(&rel("gone.json")).unwrap();
    s.save_photo(&rel("afbeeldingen/p.png"), "AAEC").unwrap();
    let _ = s.write_json(&rel("a.json"), &json!(2), Expect::Missing); // conflict: not noted
    assert_eq!(
        *notes.0.lock().unwrap(),
        vec![
            "will a.json",
            "write a.json [\n  1\n]\n",
            "will opdrachten/x.typ",
            "write opdrachten/x.typ = Hi",
            "will gone.json",
            "delete gone.json"
        ]
    );
}

#[test]
fn s19_delete_missing_is_ok() {
    let (_t, s) = setup();
    s.delete(&rel("never/was.json")).unwrap();
    put(&s, "x.json", b"1");
    s.delete(&rel("x.json")).unwrap();
    assert_eq!(s.read_json(&rel("x.json")).unwrap(), None);
}

#[test]
fn s20_update_gets_current_or_fallback_and_writes_with_cas() {
    let (_t, s) = setup();
    let seen = Mutex::new(vec![]);
    let out = s
        .update(
            &rel("u.json"),
            || json!([]),
            |mut cur, on_disk| {
                seen.lock().unwrap().push((cur.clone(), on_disk.cloned()));
                cur.as_array_mut().unwrap().push(json!(1));
                Ok(cur)
            },
        )
        .unwrap();
    assert_eq!(out, json!([1]));
    s.update(
        &rel("u.json"),
        || json!([]),
        |mut cur, on_disk| {
            seen.lock().unwrap().push((cur.clone(), on_disk.cloned()));
            cur.as_array_mut().unwrap().push(json!(2));
            Ok(cur)
        },
    )
    .unwrap();
    assert_eq!(
        *seen.lock().unwrap(),
        vec![(json!([]), None), (json!([1]), Some(json!([1])))]
    );
    assert_eq!(s.read_json(&rel("u.json")).unwrap(), Some(json!([1, 2])));
}

#[test]
fn s21_update_reapplies_after_a_concurrent_write() {
    let (_t, s) = setup();
    s.write_json(&rel("l.json"), &json!(["a"]), Expect::Any)
        .unwrap();
    let mut first = true;
    s.update(
        &rel("l.json"),
        || json!([]),
        |mut cur, _| {
            if first {
                first = false;
                // Another writer lands between our read and our write.
                s.write_json(&rel("l.json"), &json!(["a", "other"]), Expect::Any)
                    .unwrap();
            }
            cur.as_array_mut().unwrap().push(json!("mine"));
            Ok(cur)
        },
    )
    .unwrap();
    assert_eq!(
        s.read_json(&rel("l.json")).unwrap(),
        Some(json!(["a", "other", "mine"]))
    );
}

#[test]
fn s22_update_gives_up_after_five_conflicts() {
    let (_t, s) = setup();
    s.write_json(&rel("k.json"), &json!(0), Expect::Any)
        .unwrap();
    let mut calls = 0;
    let err = s
        .update(
            &rel("k.json"),
            || json!(0),
            |cur, _| {
                calls += 1;
                s.write_json(&rel("k.json"), &json!(100 + calls), Expect::Any)
                    .unwrap();
                Ok(cur)
            },
        )
        .unwrap_err();
    assert_eq!(err.code(), "conflict");
    assert_eq!(calls, 5);
}

#[test]
fn s23_update_does_not_retry_other_errors() {
    let (_t, s) = setup();
    let mut calls = 0;
    let err = s
        .update(
            &rel("e.json"),
            || json!(0),
            |_, _| {
                calls += 1;
                Err(Error::InvalidArgument {
                    message: "nope".into(),
                })
            },
        )
        .unwrap_err();
    assert_eq!(err.code(), "invalid_argument");
    assert_eq!(calls, 1);
    assert_eq!(s.read_json(&rel("e.json")).unwrap(), None);
}

#[test]
fn s24_update_never_overwrites_an_unreadable_file() {
    let (_t, s) = setup();
    put(&s, "p.json", b"{\"half");
    let err = s
        .update(&rel("p.json"), || json!({}), |c, _| Ok(c))
        .unwrap_err();
    assert_eq!(err.code(), "corrupt_json");
    assert_eq!(disk(&s, "p.json"), b"{\"half");
}

#[test]
fn s25_updates_of_one_file_are_serialised_and_a_failing_mutator_only_aborts_itself() {
    let (_t, s) = setup();
    std::thread::scope(|scope| {
        for i in 0..8 {
            let s = &s;
            scope.spawn(move || {
                let r = s.update(
                    &rel("q.json"),
                    || json!([]),
                    |mut cur, _| {
                        if i == 3 {
                            return Err(Error::InvalidArgument {
                                message: "boom".into(),
                            });
                        }
                        cur.as_array_mut().unwrap().push(json!(i));
                        Ok(cur)
                    },
                );
                assert_eq!(r.is_err(), i == 3);
            });
        }
    });
    let mut got: Vec<i64> = s
        .read_json(&rel("q.json"))
        .unwrap()
        .unwrap()
        .as_array()
        .unwrap()
        .iter()
        .map(|v| v.as_i64().unwrap())
        .collect();
    got.sort();
    assert_eq!(got, vec![0, 1, 2, 4, 5, 6, 7]);
}

#[test]
fn update_queues_are_dropped_when_idle() {
    // Review 4a n6: one entry per file ever updated made the map grow all session.
    let (_t, s) = setup();
    for i in 0..5 {
        let file = rel(&format!("q/{i}.json"));
        s.update(
            &file,
            || json!(0),
            |v, _| Ok(json!(v.as_i64().unwrap() + 1)),
        )
        .unwrap();
    }
    // A failing mutator also leaves nothing behind.
    let _ = s.update(
        &rel("q/x.json"),
        || json!(0),
        |_, _| {
            Err(Error::InvalidArgument {
                message: "no".into(),
            })
        },
    );
    assert_eq!(s.update_queues(), 0);
}

fn at(ms: u64) -> std::time::SystemTime {
    UNIX_EPOCH + Duration::from_millis(ms)
}

#[test]
fn s26_save_entity_stamps_meta() {
    let (_t, s) = setup();
    let e = rel("exams/x.json");
    // New file: rev 1, created = updated = now/user.
    let v1 = s
        .save_entity(
            &e,
            &json!({"title": "T"}),
            None,
            false,
            Some("jan"),
            at(1_700_000_000_000),
        )
        .unwrap();
    assert_eq!(
        v1,
        json!({"title": "T", "_meta": {"rev": 1, "createdBy": "jan", "createdAt": "2023-11-14T22:13:20.000Z", "updatedBy": "jan", "updatedAt": "2023-11-14T22:13:20.000Z"}})
    );
    // Update: rev 2, created* kept, an incoming _meta keeps its key position.
    let v2 = s
        .save_entity(
            &e,
            &json!({"_meta": {"rev": 1}, "title": "U"}),
            Some(1),
            false,
            Some("piet"),
            at(1_700_000_000_123),
        )
        .unwrap();
    assert_eq!(
        to_js_json(&v2),
        to_js_json(
            &json!({"_meta": {"rev": 2, "createdBy": "jan", "createdAt": "2023-11-14T22:13:20.000Z", "updatedBy": "piet", "updatedAt": "2023-11-14T22:13:20.123Z"}, "title": "U"})
        )
    );
    // Legacy file without _meta counts as rev 0; created* become null.
    put(&s, "groups/g.json", b"{\"name\": \"G\"}");
    let v3 = s
        .save_entity(
            &rel("groups/g.json"),
            &json!({"name": "H"}),
            None,
            false,
            None,
            at(0),
        )
        .unwrap();
    assert_eq!(
        v3["_meta"],
        json!({"rev": 1, "createdBy": null, "createdAt": null, "updatedBy": null, "updatedAt": "1970-01-01T00:00:00.000Z"})
    );
}

#[test]
fn s27_save_entity_stale_base_rev_conflicts_with_updated_by_and_force_overwrites() {
    let (_t, s) = setup();
    let e = rel("observaties/o.json");
    s.save_entity(&e, &json!({"t": 1}), None, false, Some("jan"), at(0))
        .unwrap();
    s.save_entity(&e, &json!({"t": 2}), Some(1), false, Some("jan"), at(1))
        .unwrap();
    let err = s
        .save_entity(&e, &json!({"t": 3}), Some(1), false, Some("piet"), at(2))
        .unwrap_err();
    match err {
        Error::Conflict { updated_by, .. } => assert_eq!(updated_by.as_deref(), Some("jan")),
        other => panic!("{other:?}"),
    }
    assert_eq!(s.read_json(&e).unwrap().unwrap()["t"], json!(2));
    let forced = s
        .save_entity(&e, &json!({"t": 3}), Some(1), true, Some("piet"), at(3))
        .unwrap();
    assert_eq!(forced["_meta"]["rev"], json!(3));
    // A new file accepts any base rev.
    s.save_entity(
        &rel("observaties/new.json"),
        &json!({}),
        Some(7),
        false,
        None,
        at(0),
    )
    .unwrap();
}

#[test]
fn s37_cas_is_atomic_across_handles() {
    // Two handles on one folder (as two windows or instances would have), many threads doing
    // read-increment-CAS. Every successful CAS must be counted: no update is lost.
    let tmp = tempfile::tempdir().unwrap();
    let locks = tmp.path().join("locks");
    let a = Storage::create_with_lock_dir(tmp.path().join("d"), &locks).unwrap();
    let b = Storage::open_with_lock_dir(tmp.path().join("d"), &locks).unwrap();
    let counter = rel("2025-2026/scores/nat/1.json");
    a.write_json(&counter, &json!({"n": 0}), Expect::Any)
        .unwrap();
    let successes = std::sync::atomic::AtomicUsize::new(0);
    std::thread::scope(|scope| {
        for t in 0..8 {
            let s = if t % 2 == 0 { &a } else { &b };
            let (successes, counter) = (&successes, &counter);
            scope.spawn(move || {
                for _ in 0..40 {
                    let v = s.read_json_versioned(counter).unwrap().unwrap();
                    let n = v.data["n"].as_i64().unwrap();
                    match s.write_json(counter, &json!({"n": n + 1}), Expect::Hash(&v.hash)) {
                        Ok(_) => {
                            successes.fetch_add(1, std::sync::atomic::Ordering::SeqCst);
                        }
                        Err(e) => assert_eq!(e.code(), "conflict"),
                    }
                }
            });
        }
    });
    let n = a.read_json(&counter).unwrap().unwrap()["n"]
        .as_i64()
        .unwrap();
    assert_eq!(n as usize, successes.into_inner());
}

#[test]
fn s38_updates_from_two_handles_lose_nothing() {
    let tmp = tempfile::tempdir().unwrap();
    let locks = tmp.path().join("locks");
    let a = Storage::create_with_lock_dir(tmp.path().join("d"), &locks).unwrap();
    let b = Storage::open_with_lock_dir(tmp.path().join("d"), &locks).unwrap();
    let file = rel("school.json");
    std::thread::scope(|scope| {
        for t in 0..6 {
            let s = if t % 2 == 0 { &a } else { &b };
            let file = &file;
            scope.spawn(move || {
                for _ in 0..20 {
                    // update() retries 5 times; under this much contention that can run out,
                    // which is a clean error, never a lost update.
                    loop {
                        let r = s.update(
                            file,
                            || json!({"n": 0}),
                            |mut cur, _| {
                                cur["n"] = json!(cur["n"].as_i64().unwrap() + 1);
                                Ok(cur)
                            },
                        );
                        match r {
                            Ok(_) => break,
                            Err(e) => assert_eq!(e.code(), "conflict"),
                        }
                    }
                }
            });
        }
    });
    assert_eq!(a.read_json(&file).unwrap().unwrap()["n"], 120);
}

#[test]
fn reads_during_concurrent_replaces_never_look_like_an_escape() {
    // Regression: `resolve` canonicalised the file itself; a file being replaced resolves to
    // `\$Extend\$Deleted\...` on NTFS, which looked like a path outside the data folder.
    let (_t, s) = setup();
    let file = rel("2025-2026/scores/nat/1.json");
    s.write_json(&file, &json!(0), Expect::Any).unwrap();
    let done = std::sync::atomic::AtomicBool::new(false);
    std::thread::scope(|scope| {
        for _ in 0..4 {
            scope.spawn(|| {
                while !done.load(std::sync::atomic::Ordering::Relaxed) {
                    match s.read_json(&file) {
                        Ok(_) => {}
                        // Windows may refuse a read for a moment while the file is replaced.
                        Err(e) => assert_eq!(e.code(), "io", "{e}"),
                    }
                }
            });
        }
        for i in 0..400 {
            s.write_json(&file, &json!(i), Expect::Any).unwrap();
        }
        done.store(true, std::sync::atomic::Ordering::Relaxed);
    });
}

#[test]
fn commit_lock_held_by_another_process_gives_locked() {
    let tmp = tempfile::tempdir().unwrap();
    let locks = tmp.path().join("locks");
    let mut s = Storage::create_with_lock_dir(tmp.path().join("d"), &locks).unwrap();
    s.set_lock_timeout(Duration::from_millis(50));
    // Simulate another process: hold the OS lock on the lock file from a separate handle.
    let lock_file = fs::read_dir(&locks)
        .unwrap()
        .next()
        .map(|e| e.unwrap().path());
    let lock_file = match lock_file {
        Some(p) => p,
        None => {
            s.write_json(&rel("x.json"), &json!(1), Expect::Any)
                .unwrap();
            fs::read_dir(&locks)
                .unwrap()
                .next()
                .unwrap()
                .unwrap()
                .path()
        }
    };
    let other = fs::OpenOptions::new().write(true).open(&lock_file).unwrap();
    other.lock().unwrap();
    let err = s
        .write_json(&rel("x.json"), &json!(2), Expect::Any)
        .unwrap_err();
    assert_eq!(err.code(), "locked");
    // Review 4a n4: the error names the data file, not the local lock file.
    assert!(
        matches!(&err, Error::Locked { path } if path == "x.json"),
        "{err:?}"
    );
    drop(other);
    s.write_json(&rel("x.json"), &json!(3), Expect::Any)
        .unwrap();
    // The lock lives in the local lock folder, never in the data folder.
    assert!(
        walk(s.data_dir().root())
            .iter()
            .all(|p| p.extension().is_none_or(|e| e != "lock"))
    );
}

#[test]
fn paths_from_the_ui_are_checked_by_every_method() {
    let (_t, s) = setup();
    for bad in ["../x.json", "C:/x.json", "/x.json", "a/../../x"] {
        assert!(RelPath::parse(bad).is_err());
    }
    assert_eq!(
        s.ensure_year("../../evil").unwrap_err().code(),
        "invalid_argument"
    );
}

#[test]
fn list_years_newest_first_dirs_only() {
    let (_t, s) = setup();
    for y in ["2023-2024", "2025-2026", "2024-2025"] {
        s.ensure_year(y).unwrap();
    }
    put(&s, "2026-2027", b"not a dir");
    fs::create_dir_all(s.data_dir().root().join("afbeeldingen")).unwrap();
    fs::create_dir_all(s.data_dir().root().join("2025-26")).unwrap();
    assert_eq!(s.list_years(), vec!["2025-2026", "2024-2025", "2023-2024"]);
}

#[test]
fn ensure_year_creates_the_subfolders() {
    let (_t, s) = setup();
    let dir = s.ensure_year("2025-2026").unwrap();
    for sub in [
        "exams",
        "groups",
        "scores/nat",
        "scores/bio",
        "scores/schk",
        "scores/wi",
    ] {
        assert!(dir.join(sub).is_dir(), "{sub}");
    }
}

/// M3.1: the score folders follow the secties of a 1.3 `school.json`.
#[test]
fn ensure_year_makes_a_score_folder_per_sectie() {
    let (_t, s) = setup();
    put(
        &s,
        "school.json",
        br#"{"vakken": {}, "secties": {"wi": {}, "kt": {}}}"#,
    );
    let dir = s.ensure_year("2025-2026").unwrap();
    assert!(dir.join("scores/kt").is_dir() && dir.join("scores/wi").is_dir());
    assert!(!dir.join("scores/nat").exists());
}

#[test]
fn read_all_json_skips_folders_nulls_and_garbage() {
    let (_t, s) = setup();
    assert_eq!(s.read_all_json(&rel("exams")).unwrap(), Vec::<Value>::new());
    put(&s, "exams/a.json", b"{\"id\": \"a\"}");
    put(&s, "exams/b.json", b"null");
    put(&s, "exams/c.json", b"{oops");
    put(&s, "exams/d.txt", b"{}");
    put(&s, "exams/e.json/inner.json", b"{}");
    put(&s, "exams/f.json", b"[1]");
    let mut got: Vec<String> = s
        .read_all_json(&rel("exams"))
        .unwrap()
        .iter()
        .map(|v| v.to_string())
        .collect();
    got.sort();
    assert_eq!(got, vec!["[1]", "{\"id\":\"a\"}"]);
}

#[test]
fn read_all_json_named_gives_the_same_files_with_their_names() {
    let (_t, s) = setup();
    put(&s, "scores/nat/1.json", b"{\"student_id\": \"1\"}");
    put(&s, "scores/nat/2.json", b"{oops");
    put(&s, "scores/nat/3.json", b"null");
    let got = s.read_all_json_named(&rel("scores/nat")).unwrap();
    assert_eq!(got, vec![("1.json".to_owned(), json!({"student_id": "1"}))]);
    assert!(
        s.read_all_json_named(&rel("scores/bio"))
            .unwrap()
            .is_empty()
    );
}

#[test]
fn folder_reads_decode_invalid_utf8_like_read_json() {
    let (_t, s) = setup();
    put(&s, "scores/nat/7.json", b"{\"naam\": \"Jos\xE9\"}");
    let single = s.read_json(&rel("scores/nat/7.json")).unwrap().unwrap();
    let named = s.read_all_json_named(&rel("scores/nat")).unwrap();
    assert_eq!(named, vec![("7.json".to_owned(), single.clone())]);
    // Review 4a n7: readAllJson no longer skips it (the reference did; quirks.md).
    assert_eq!(s.read_all_json(&rel("scores/nat")).unwrap(), vec![single]);
}

#[test]
fn text_files_round_trip_with_cas() {
    let (_t, s) = setup();
    let typ = rel("opdrachten/a/opdracht.typ");
    assert_eq!(s.read_text(&typ).unwrap(), None);
    let h1 = s
        .write_text(
            &typ,
            "= Opgave 1
",
            Expect::Missing,
        )
        .unwrap();
    assert_eq!(
        s.read_text(&typ).unwrap().as_deref(),
        Some(
            "= Opgave 1
"
        )
    );
    assert_eq!(
        h1,
        hash_hex(
            b"= Opgave 1
"
        )
    );
    // C17: a colleague's write in between makes the editor's next write a conflict.
    s.write_text(
        &typ,
        "= Collega
",
        Expect::Hash(&h1),
    )
    .unwrap();
    let err = s
        .write_text(
            &typ,
            "= Mijn
",
            Expect::Hash(&h1),
        )
        .unwrap_err();
    assert_eq!(err.code(), "conflict");
    assert_eq!(
        s.read_text(&typ).unwrap().as_deref(),
        Some(
            "= Collega
"
        )
    );
}

/// Review 18 m4: the watermark (and any photo) is read whole at every start; one over
/// `MAX_PHOTO_BYTES` is not read at all.
#[test]
fn photos_over_the_cap_are_not_read() {
    let (_t, s) = setup();
    let path = s
        .data_dir()
        .resolve(&rel("afbeeldingen/groot.svg"))
        .unwrap();
    fs::create_dir_all(path.parent().unwrap()).unwrap();
    let f = fs::File::create(&path).unwrap();
    f.set_len(MAX_PHOTO_BYTES + 1).unwrap();
    drop(f);
    assert_eq!(
        s.read_photo_data_url(&rel("afbeeldingen/groot.svg"))
            .unwrap(),
        None
    );
}

#[test]
fn photos_as_data_urls() {
    let (_t, s) = setup();
    assert_eq!(
        s.read_photo_data_url(&rel("afbeeldingen/none.png"))
            .unwrap(),
        None
    );
    s.save_photo(&rel("afbeeldingen/a.png"), "iVBO\nRw0K")
        .unwrap();
    assert_eq!(
        disk(&s, "afbeeldingen/a.png"),
        [0x89, b'P', b'N', b'G', 0x0d, 0x0a]
    );
    assert_eq!(
        s.read_photo_data_url(&rel("afbeeldingen/a.png"))
            .unwrap()
            .unwrap(),
        "data:image/png;base64,iVBORw0K"
    );
    s.save_photo(&rel("afbeeldingen/b.SVG"), "PHN2Zy8-")
        .unwrap(); // url-safe, no padding
    assert_eq!(disk(&s, "afbeeldingen/b.SVG"), b"<svg/>");
    assert!(
        s.read_photo_data_url(&rel("afbeeldingen/b.SVG"))
            .unwrap()
            .unwrap()
            .starts_with("data:image/svg+xml;base64,")
    );
    s.save_photo(&rel("afbeeldingen/c.bmp"), "AA==").unwrap();
    assert!(
        s.read_photo_data_url(&rel("afbeeldingen/c.bmp"))
            .unwrap()
            .unwrap()
            .starts_with("data:image/jpeg;")
    );
    assert_eq!(
        s.save_photo(&rel("afbeeldingen/d.png"), "!!!")
            .unwrap_err()
            .code(),
        "invalid_argument"
    );
}

#[test]
fn seed_creates_an_encrypted_folder_with_the_admin_once() {
    let t = tempfile::tempdir().unwrap();
    let mut s = Storage::open_with_lock_dir(t.path().join("data"), &t.path().join("l")).unwrap();
    assert!(!s.codec().is_encrypted());
    s.seed_initial_data().unwrap();
    let admin = s.read_json(&rel("gebruikers/admin.json")).unwrap().unwrap();
    assert_eq!(admin["id"], json!("admin"));
    assert_eq!(admin["vakken"], json!(["bio", "nat", "schk", "wi"]));
    assert_eq!(admin["_meta"]["rev"], json!(1));
    let config = s.read_json(&rel("config.json")).unwrap().unwrap();
    assert_eq!(config["schema_version"], json!(5));
    // An older app may not write into it (M3 decision 65), and it has vakken to start with.
    let school = s.read_json(&rel("school.json")).unwrap().unwrap();
    assert_eq!(school["minAppVersion"], json!("1.3.0"));
    assert_eq!(
        crate::vakken::model::problems(&school),
        Vec::<String>::new()
    );
    assert_eq!(school["secties"]["nat"]["vakken"], json!(["1023"]));
    assert_eq!(
        school["secties"]["wi"]["vakken"],
        json!(["x-wisob", "1024", "1025", "1026", "1027"])
    );
    assert!(!crate::migrate_13::needed(&s).unwrap());
    assert_eq!(school["_meta"]["rev"], json!(1));
    assert_eq!(school["_meta"]["updatedBy"], Value::Null);
    // Step 41b: a new folder is encrypted, the admin under an encrypted name.
    assert!(s.codec().is_encrypted());
    assert!(s.data_dir().root().join("sleutels.json").is_file());
    assert!(
        s.data_dir()
            .root()
            .join("snapshots/sleutels.json")
            .is_file()
    );
    assert!(!s.data_dir().root().join("gebruikers/admin.json").exists());
    assert!(s.data_dir().root().join("afbeeldingen").is_dir());
    assert!(s.data_dir().root().join("opdrachten").is_dir());
    assert!(s.stamp_issues().is_empty());
    // Another user but no admin file: nothing is added. (An admin file is never deleted, M2.1:
    // this sets up the case.)
    crate::locks::unlocked(|| s.delete(&rel("gebruikers/admin.json"))).unwrap();
    s.write_json(&rel("gebruikers/x.json"), &json!({"id": "x"}), Expect::Any)
        .unwrap();
    s.seed_initial_data().unwrap();
    assert_eq!(s.read_json(&rel("gebruikers/admin.json")).unwrap(), None);
    // An existing config.json is left alone.
    s.write_json(
        &rel("config.json"),
        &json!({"schema_version": 2, "activeYear": "2025-2026"}),
        Expect::Any,
    )
    .unwrap();
    s.seed_initial_data().unwrap();
    let config = s.read_json(&rel("config.json")).unwrap().unwrap();
    assert_eq!(config["activeYear"], json!("2025-2026"));
}

#[test]
fn c19_stamps_are_checked_on_read_and_can_be_accepted() {
    let (_t, s) = setup();
    s.write_json(&rel("observaties/o.json"), &json!({"id": "o"}), Expect::Any)
        .unwrap();
    s.read_json(&rel("observaties/o.json")).unwrap();
    assert!(s.stamp_issues().is_empty());
    // A hand edit, and a file made outside Maatwerk.
    let text = String::from_utf8(disk(&s, "observaties/o.json"))
        .unwrap()
        .replace("\"o\"", "\"o2\"");
    put(&s, "observaties/o.json", text.as_bytes());
    put(&s, "observaties/p.json", b"{\"id\":\"p\"}");
    let all = s.read_all_json(&rel("observaties")).unwrap();
    assert_eq!(all.len(), 2, "a bad stamp never blocks reading");
    assert_eq!(
        s.stamp_issues(),
        vec![
            ("observaties/o.json".to_owned(), StampState::Mismatch),
            ("observaties/p.json".to_owned(), StampState::Missing),
        ]
    );
    s.accept_stamp(&rel("observaties/o.json")).unwrap();
    s.accept_stamp(&rel("observaties/gone.json")).unwrap();
    assert_eq!(
        s.stamp_issues(),
        vec![("observaties/p.json".to_owned(), StampState::Missing)]
    );
    let o = s.read_json(&rel("observaties/o.json")).unwrap().unwrap();
    assert_eq!(o["id"], json!("o2"), "accepted as it is");
    assert!(s.stamp_issues().len() == 1);
}

/// C1 since step 54b (decision 201): only an encrypted, normalised folder (or a new one) opens.
#[test]
fn schema_version_c1() {
    let tmp = tempfile::tempdir().unwrap();
    let locks = tmp.path().join("locks");
    let data = tmp.path().join("d");
    let open = || Storage::open_with_lock_dir(&data, &locks);
    let code = || open().err().map(|e| e.code());
    open().unwrap(); // a new, empty folder
    let older = |what: &str| assert_eq!(code(), Some("unsupported_folder"), "{what}");
    // Plain folders whose config.json is missing.
    fs::write(data.join("gebruikers.json"), "[]").unwrap();
    older("v1 files without config.json");
    fs::remove_file(data.join("gebruikers.json")).unwrap();
    fs::create_dir_all(data.join("2025-2026")).unwrap();
    older("a year folder without config.json");
    fs::remove_dir(data.join("2025-2026")).unwrap();
    fs::create_dir_all(data.join("gebruikers")).unwrap();
    older("plain gebruikers/ without config.json");
    for config in [
        "{\"activeYear\": \"2025-2026\"}",
        "{\"schema_version\": 1}",
        "{\"schema_version\": 2}",
        "{\"schema_version\": 3}",
        "{\"schema_version\": 4}",
        "{\"schema_version\": 4, \"genormaliseerd\": false}",
    ] {
        fs::write(data.join("config.json"), config).unwrap();
        older(config);
    }
    fs::remove_dir(data.join("gebruikers")).unwrap();
    fs::write(data.join("config.json"), "{\"half").unwrap();
    open().unwrap(); // unreadable (still syncing?) in a folder without data does not block
    // Current, but without its key file it does not open.
    for v in [4, 5] {
        let config = format!("{{\"schema_version\": {v}, \"genormaliseerd\": true}}");
        fs::write(data.join("config.json"), config).unwrap();
        assert_eq!(code(), Some("key_file"), "{v}");
    }
    for v in ["6", "99", "\"1\"", "1.5"] {
        fs::write(
            data.join("config.json"),
            format!("{{\"schema_version\": {v}}}"),
        )
        .unwrap();
        assert_eq!(code(), Some("unsupported_schema"), "{v}");
    }
}

#[test]
fn local_session_round_trip() {
    let tmp = tempfile::tempdir().unwrap();
    let session = LocalSession::new(tmp.path().join("cfg/session.json"));
    assert_eq!(session.read(), None);
    session
        .write(&json!({"userId": "jan", "activeYear": "2025-2026"}))
        .unwrap();
    assert_eq!(
        session.read(),
        Some(json!({"userId": "jan", "activeYear": "2025-2026"}))
    );
    fs::write(tmp.path().join("cfg/session.json"), "{").unwrap();
    assert_eq!(session.read(), None);
}

#[test]
fn iso_utc_matches_to_iso_string() {
    assert_eq!(iso_utc(at(0)), "1970-01-01T00:00:00.000Z");
    assert_eq!(iso_utc(at(951_782_400_000)), "2000-02-29T00:00:00.000Z");
    assert_eq!(iso_utc(at(1_793_000_000_042)), "2026-10-26T07:33:20.042Z");
    assert_eq!(
        iso_utc(UNIX_EPOCH - Duration::from_millis(1)),
        "1969-12-31T23:59:59.999Z"
    );
}

#[test]
fn n8_text_and_photo_writes_are_limited_to_their_folders() {
    for ok in [
        "opdrachten/opdracht_1/opdracht.typ",
        "opdrachten/op-1/A.TYP",
        "opdrachten/op_1/lib.typ",
    ] {
        assert!(check_opdracht_typ_path(&rel(ok)).is_ok(), "{ok}");
    }
    for bad in [
        "config.json",
        "opdrachten/opdracht_1.typ",
        "opdrachten/opdracht_1/opdracht.json",
        "opdrachten/opdracht_1/images/a.typ",
        "opdrachten/images/a.typ",
        "2025-2026/exams/t1.typ",
        "opdrachten",
        "opdrachten/lib.typ",
        "opdrachten/a.b/x.typ",
    ] {
        assert!(check_opdracht_typ_path(&rel(bad)).is_err(), "{bad}");
    }
    assert!(check_photo_path(&rel("afbeeldingen/logo.png")).is_ok());
    for bad in [
        "gebruikers.json",
        "afbeeldingen/sub/a.png",
        "fotos",
        "fotos/a.png",
        "opdrachten/afbeeldingen/a.png",
        "afbeeldingen/x.bat",
        "afbeeldingen/x.lnk",
        "afbeeldingen/x",
    ] {
        assert!(check_photo_path(&rel(bad)).is_err(), "{bad}");
    }
}

// ── Minimum app version (PLAN-2 decision 5) ─────────────────────────────────

/// A new folder with a school year and `school.json` (`minAppVersion` 0.9.0), opened as `app`.
fn fixture_as(app: &str) -> (tempfile::TempDir, Storage) {
    let (tmp, mut storage) = setup();
    storage.ensure_year("2025-2026").unwrap();
    let school = json!({ "naam": "Testschool", "minAppVersion": "0.9.0" });
    put(
        &storage,
        "school.json",
        serde_json::to_string_pretty(&school).unwrap().as_bytes(),
    );
    storage.set_app_version(app);
    (tmp, storage)
}

/// Sets `minAppVersion` the way a newer app would (a plain write, keeping every other field).
fn set_min_version(s: &Storage, min: &str) {
    let mut school = s.read_json(&rel("school.json")).unwrap().unwrap();
    school["minAppVersion"] = json!(min);
    put(
        s,
        "school.json",
        serde_json::to_string_pretty(&school).unwrap().as_bytes(),
    );
}

#[test]
fn min_version_absent_writes_normally() {
    let (_tmp, s) = fixture_as("0.6.0");
    let mut school = s.read_json(&rel("school.json")).unwrap().unwrap();
    school.as_object_mut().unwrap().remove("minAppVersion");
    put(
        &s,
        "school.json",
        serde_json::to_string_pretty(&school).unwrap().as_bytes(),
    );
    assert_eq!(s.read_only(), None);
    s.write_json(&rel("instellingen.json"), &json!({ "a": 1 }), Expect::Any)
        .unwrap();
}

#[test]
fn min_version_newer_than_the_app_refuses_every_write_but_reads() {
    let (_tmp, s) = fixture_as("0.6.0");
    set_min_version(&s, "0.9.0");
    assert_eq!(s.read_only(), Some("0.9.0".into()));

    // Reads work: the teacher can still look at everything.
    let school_before = disk(&s, "school.json");
    assert!(s.read_json(&rel("school.json")).unwrap().is_some());
    assert!(!s.list_years().is_empty());

    let refused = |r: Result<()>| match r {
        Err(Error::ReadOnly {
            min_version,
            app_version,
        }) => assert_eq!(
            (min_version.as_str(), app_version.as_str()),
            ("0.9.0", "0.6.0")
        ),
        other => panic!("expected ReadOnly, got {other:?}"),
    };
    refused(
        s.write_json(&rel("school.json"), &json!({ "naam": "x" }), Expect::Any)
            .map(drop),
    );
    refused(s.write_text(&rel("notes.txt"), "x", Expect::Any).map(drop));
    refused(s.write_bytes(&rel("a.bin"), b"x", Expect::Any));
    refused(s.save_photo(&rel("afbeeldingen/x.png"), "aGk="));
    refused(s.delete(&rel("school.json")));
    assert_eq!(disk(&s, "school.json"), school_before);
    assert!(!s.data_dir().resolve(&rel("notes.txt")).unwrap().exists());
}

/// Review 1.0 n8: an app that must be read-only creates no folders either.
#[test]
fn min_version_newer_than_the_app_creates_no_folders() {
    let (_tmp, s) = fixture_as("0.6.0");
    set_min_version(&s, "0.9.0");
    let year = s.ensure_year("2026-2027").unwrap();
    assert!(!year.exists());
    assert!(!s.ensure_dir(&rel("nieuw")).unwrap().exists());
    set_min_version(&s, "0.6.0");
    assert!(s.ensure_dir(&rel("nieuw")).unwrap().exists());
}

/// Review 1.0 m35: a temp file of a save in flight (or left by a crash) is not a real file,
/// also in a plain folder.
#[test]
fn temp_files_are_not_listed_in_plain_folders() {
    let (_tmp, s) = setup();
    s.write_text(&rel("opdrachten/op_1/main.typ"), "x", Expect::Any)
        .unwrap();
    let dir = s.ensure_dir(&rel("opdrachten/op_1")).unwrap();
    fs::write(dir.join("main.typ.4242-7.tmp"), "half").unwrap();
    assert_eq!(
        s.list_dir(&rel("opdrachten/op_1"), false).unwrap(),
        ["main.typ"]
    );
}

#[test]
fn min_version_equal_or_older_allows_writes() {
    let (_tmp, s) = fixture_as("0.9.0");
    set_min_version(&s, "0.9.0");
    assert_eq!(s.read_only(), None);
    s.write_json(&rel("instellingen.json"), &json!({ "a": 1 }), Expect::Any)
        .unwrap();
    let (_tmp, s) = fixture_as("0.10.0");
    set_min_version(&s, "0.9.0");
    s.delete(&rel("instellingen.json")).unwrap();
}

#[test]
fn min_version_raised_while_running_takes_effect_on_the_next_write() {
    let (_tmp, s) = fixture_as("0.9.0");
    s.write_json(&rel("instellingen.json"), &json!({ "a": 1 }), Expect::Any)
        .unwrap();
    // A colleague's newer app migrates the folder and raises the minimum.
    set_min_version(&s, "0.10.0");
    assert!(matches!(
        s.write_json(&rel("instellingen.json"), &json!({ "a": 2 }), Expect::Any),
        Err(Error::ReadOnly { .. })
    ));
}

#[test]
fn min_version_corrupt_school_json_sets_no_limit() {
    let (_tmp, s) = fixture_as("0.6.0");
    put(&s, "school.json", b"{ not json");
    assert_eq!(s.read_only(), None);
}

/// Review 18 M1: an encrypted folder whose `config.json` has not synced yet opens, and seeding
/// never writes a `config.json` into a folder that has data.
#[test]
fn review_18_m1_seeding_never_stamps_a_folder_that_has_data() {
    let t = tempfile::tempdir().unwrap();
    let (data, locks) = (t.path().join("d"), t.path().join("l"));
    let s = Storage::create_with_lock_dir(&data, &locks).unwrap();
    s.write_json(
        &rel("gebruikers/jan.json"),
        &json!({"id": "jan"}),
        Expect::Any,
    )
    .unwrap();
    drop(s);
    fs::remove_file(data.join("config.json")).unwrap();
    let mut s = Storage::open_with_lock_dir(&data, &locks).unwrap();
    assert!(s.codec().is_encrypted());
    s.seed_initial_data().unwrap();
    assert!(!data.join("config.json").exists());
    assert_eq!(s.read_json(&rel("gebruikers/admin.json")).unwrap(), None);
}

/// Review 1.0 M2: a folder with `config.json`, the key file and a year but no `gebruikers/` yet
/// (OneDrive has not downloaded it) gets no admin: a PIN-less admin at the real admin's name
/// could win the conflict pair.
#[test]
fn review_1_0_m2_a_folder_whose_users_have_not_synced_gets_no_admin() {
    let t = tempfile::tempdir().unwrap();
    let (data, locks) = (t.path().join("d"), t.path().join("l"));
    let s = Storage::create_with_lock_dir(&data, &locks).unwrap();
    s.ensure_year("2025-2026").unwrap();
    drop(s);
    assert!(!data.join("gebruikers").exists());
    let mut s = Storage::open_with_lock_dir(&data, &locks).unwrap();
    s.seed_initial_data().unwrap();
    assert!(!data.join("gebruikers").exists(), "no admin file");
    assert_eq!(s.read_json(&rel("gebruikers/admin.json")).unwrap(), None);

    // Only the key file synced (no config.json, no year): still nothing is written.
    let other = t.path().join("e");
    let s = Storage::create_with_lock_dir(&other, &locks).unwrap();
    drop(s);
    fs::remove_file(other.join("config.json")).unwrap();
    let mut s = Storage::open_with_lock_dir(&other, &locks).unwrap();
    s.seed_initial_data().unwrap();
    assert!(!other.join("config.json").exists());
    assert!(!other.join("gebruikers").exists());
}

/// Folder listings come sorted by name on every platform: the order of the files feeds float
/// sums (a year average over the exams), and APFS or ext4 list in another order than NTFS, so
/// macOS CI got a raw average one ulp off the golden (step 38 CI run 45568955569).
#[test]
fn listings_are_sorted_by_name_not_in_directory_order() {
    let (_t, s) = setup();
    let names: Vec<String> = (0..40).map(|i| format!("e{:02}", (i * 17) % 40)).collect();
    for n in &names {
        put(
            &s,
            &format!("exams/{n}.json"),
            format!("{{\"id\":\"{n}\"}}").as_bytes(),
        );
        put(&s, &format!("exams/{n}/x.txt"), b"");
    }
    let mut sorted = names.clone();
    sorted.sort();
    let ids: Vec<String> = s
        .read_all_json(&rel("exams"))
        .unwrap()
        .iter()
        .map(|v| v["id"].as_str().unwrap().to_owned())
        .collect();
    assert_eq!(ids, sorted);
    let named: Vec<String> = s
        .read_all_json_named(&rel("exams"))
        .unwrap()
        .into_iter()
        .map(|(n, _)| n)
        .collect();
    assert_eq!(
        named,
        sorted
            .iter()
            .map(|n| format!("{n}.json"))
            .collect::<Vec<_>>()
    );
    let files = s.list_dir(&rel("exams"), false).unwrap();
    assert_eq!(
        files,
        sorted
            .iter()
            .map(|n| format!("{n}.json"))
            .collect::<Vec<_>>()
    );
    assert_eq!(s.list_dir(&rel("exams"), true).unwrap(), sorted);
}

#[test]
fn non_ascii_names_and_long_paths_round_trip_on_disk() {
    // Review 4a n12: names with accents and paths over Windows' 260 characters (a deep OneDrive
    // folder) work for every operation, not only in the path checks.
    let (tmp, s) = setup();
    let deep = format!(
        "opdrachten/{}/{}",
        "é".repeat(40),
        "geschiedenis-van-de-natuurkunde-".repeat(4)
    );
    let file = rel(&format!("{deep}/Jöns Ærø ÿ.json"));
    assert!(
        tmp.path()
            .join("data")
            .join(file.as_str())
            .as_os_str()
            .len()
            > 260,
        "the test path must be long"
    );
    let hash = s
        .write_json(&file, &json!({"naam": "Ŝtéfan"}), Expect::Missing)
        .unwrap();
    let read = s.read_json_versioned(&file).unwrap().unwrap();
    // (`opdrachten/` files also get an integrity stamp in `_meta`.)
    assert_eq!((&read.data["naam"], &read.hash), (&json!("Ŝtéfan"), &hash));
    assert_eq!(
        s.list_dir(&rel(&deep), false).unwrap(),
        vec!["Jöns Ærø ÿ.json"]
    );
    assert_eq!(s.read_all_json_named(&rel(&deep)).unwrap().len(), 1);
    s.write_json(&file, &json!(2), Expect::Hash(&read.hash))
        .unwrap();
    s.delete(&file).unwrap();
    assert_eq!(s.read_json(&file).unwrap(), None);
}
