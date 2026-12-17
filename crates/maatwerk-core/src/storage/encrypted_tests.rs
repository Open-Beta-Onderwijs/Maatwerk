// SPDX-License-Identifier: AGPL-3.0-or-later

//! Storage on an encrypted folder (ADR-0012, step 41b sub-task 4): the same logical API, the
//! files on disk under encrypted names and sealed contents.

use std::sync::Mutex;

use serde_json::json;

use super::*;

fn rel(s: &str) -> RelPath {
    RelPath::parse(s).unwrap()
}

fn setup() -> (tempfile::TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let data = tmp.path().join("data");
    fs::create_dir_all(&data).unwrap();
    init_encrypted(&data).unwrap();
    let storage = Storage::open_with_lock_dir(&data, &tmp.path().join("locks")).unwrap();
    assert!(storage.codec().is_encrypted());
    (tmp, storage)
}

/// Every file below the data root, by physical path (forward slashes), sorted.
fn physical_files(s: &Storage) -> Vec<String> {
    fn walk(root: &Path, dir: &Path, out: &mut Vec<String>) {
        for entry in fs::read_dir(dir).unwrap().flatten() {
            let path = entry.path();
            if path.is_dir() {
                walk(root, &path, out);
            } else {
                let rel = path.strip_prefix(root).unwrap().to_string_lossy();
                out.push(rel.replace('\\', "/"));
            }
        }
    }
    let mut out = vec![];
    walk(s.data_dir().root(), s.data_dir().root(), &mut out);
    out.sort();
    out
}

fn disk(s: &Storage, logical: &str) -> Vec<u8> {
    fs::read(s.physical_path(&rel(logical)).unwrap()).unwrap()
}

fn contains(haystack: &[u8], needle: &str) -> bool {
    haystack
        .windows(needle.len())
        .any(|w| w == needle.as_bytes())
}

#[test]
fn a_data_file_is_stored_under_an_encrypted_name_and_reads_back() {
    let (_t, s) = setup();
    let score = rel("2025-2026/scores/nat/900001.json");
    let hash = s
        .write_json(
            &score,
            &json!({ "naam": "Fenna de Vries" }),
            Expect::Missing,
        )
        .unwrap();
    let read = s.read_json_versioned(&score).unwrap().unwrap();
    assert_eq!(read.data["naam"], "Fenna de Vries");
    assert_eq!(
        read.hash, hash,
        "the CAS token is the hash of the plain JSON"
    );
    let files = physical_files(&s);
    let stored: Vec<_> = files
        .iter()
        .filter(|f| f.starts_with("2025-2026/"))
        .collect();
    assert_eq!(stored.len(), 1, "{files:?}");
    assert!(stored[0].starts_with("2025-2026/scores/nat/") && stored[0].ends_with(".mwk"));
    assert!(!stored[0].contains("900001"));
    let bytes = disk(&s, score.as_str());
    assert!(bytes.starts_with(b"MWK1"));
    assert!(!contains(&bytes, "Fenna"));
    // config.json and the key file stay plain at the root.
    assert!(files.contains(&"config.json".to_owned()));
    assert!(files.contains(&"sleutels.json".to_owned()));
}

#[test]
fn plain_files_keep_their_name_and_content() {
    let (_t, s) = setup();
    let plain = [
        ("opdrachten/opdracht_1/main.typ", "= Krachten"),
        ("opdrachten/opdracht_1/images/figuur.svg", "<svg/>"),
        ("afbeeldingen/school-logo.svg", "<svg>logo</svg>"),
        ("afbeeldingen/school-watermerk.svg", "<svg>wm</svg>"),
    ];
    for (p, content) in plain {
        s.write_bytes(&rel(p), content.as_bytes(), Expect::Any)
            .unwrap();
        let path = s.data_dir().resolve(&rel(p)).unwrap();
        assert_eq!(fs::read(path).unwrap(), content.as_bytes(), "{p}");
    }
    // opdracht.json and a gebruiker photo are encrypted.
    s.write_json(
        &rel("opdrachten/opdracht_1/opdracht.json"),
        &json!({ "titel": "Krachten" }),
        Expect::Any,
    )
    .unwrap();
    s.save_photo(&rel("afbeeldingen/gebr-1.png"), "iVBORw0KGgo=")
        .unwrap();
    let files = physical_files(&s);
    assert!(!files.iter().any(|f| f.ends_with("opdracht.json")));
    assert!(!files.iter().any(|f| f.ends_with("gebr-1.png")));
    assert_eq!(
        s.read_photo_data_url(&rel("afbeeldingen/gebr-1.png"))
            .unwrap()
            .unwrap(),
        "data:image/png;base64,iVBORw0KGgo="
    );
    assert_eq!(
        s.list_dir(&rel("afbeeldingen"), false).unwrap(),
        ["gebr-1.png", "school-logo.svg", "school-watermerk.svg"]
    );
}

#[test]
fn which_files_are_encrypted() {
    for p in [
        "school.json",
        "instellingen.json",
        "gebruikers/admin.json",
        "aanwezigheid/admin.json",
        "2025-2026/students-2025-2026.json",
        "2025-2026/exams/nat-toets.json",
        "templates/rtti/nat_3.json",
        "opdrachten/opdracht_1/opdracht.json",
        "afbeeldingen/gebr-1.jpg",
        "afbeeldingen/school-logo-oud.png",
        "snapshots/state.json",
    ] {
        assert!(encrypts(p), "{p}");
    }
    for p in [
        "config.json",
        "sleutels.json",
        "snapshots/sleutels.json",
        "snapshots/2026-11-28 0930.zip",
        "snapshots/2026-11-28 0930.zip.partial",
        "opdrachten/opdracht_1/main.typ",
        "opdrachten/opdracht_1/images/foto.jpg",
        "afbeeldingen/school-logo.png",
        "afbeeldingen/School-Watermerk.SVG",
    ] {
        assert!(!encrypts(p), "{p}");
    }
}

#[test]
fn listings_give_logical_names_in_logical_order_and_skip_conflicts_and_foreign_files() {
    let (_t, s) = setup();
    let dir = rel("2025-2026/scores/nat");
    for n in ["900003", "900001", "900002"] {
        s.write_json(
            &dir.join(&format!("{n}.json")).unwrap(),
            &json!({ "n": n }),
            Expect::Any,
        )
        .unwrap();
    }
    // An OneDrive conflict copy of 900001 and a plain leftover file.
    let original = s.physical_path(&dir.join("900001.json").unwrap()).unwrap();
    let stem = original.file_stem().unwrap().to_str().unwrap().to_owned();
    fs::copy(
        &original,
        original.with_file_name(format!("{stem}-LAPTOP.mwk")),
    )
    .unwrap();
    fs::write(
        original.with_file_name("900009.json"),
        b"{\"n\": \"plain\"}",
    )
    .unwrap();
    let named = s.read_all_json_named(&dir).unwrap();
    let names: Vec<&str> = named.iter().map(|(n, _)| n.as_str()).collect();
    assert_eq!(names, ["900001.json", "900002.json", "900003.json"]);
    assert_eq!(
        s.list_dir(&dir, false).unwrap(),
        ["900001.json", "900002.json", "900003.json"]
    );
    assert_eq!(
        s.codec().entry(dir.as_str(), &format!("{stem}-LAPTOP.mwk")),
        Entry::Conflict {
            name: "900001.json".into(),
            suffix: "-LAPTOP".into()
        }
    );
    assert_eq!(s.list_dir(&rel("2025-2026/scores"), true).unwrap(), ["nat"]);
}

#[test]
fn cas_works_on_the_plain_content() {
    let (_t, s) = setup();
    let f = rel("school.json");
    let h1 = s
        .write_json(&f, &json!({ "naam": "A" }), Expect::Missing)
        .unwrap();
    assert!(matches!(
        s.write_json(&f, &json!({ "naam": "B" }), Expect::Missing),
        Err(Error::Conflict { .. })
    ));
    let h2 = s
        .write_json(&f, &json!({ "naam": "B" }), Expect::Hash(&h1))
        .unwrap();
    assert!(matches!(
        s.write_json(&f, &json!({ "naam": "C" }), Expect::Hash(&h1)),
        Err(Error::Conflict { .. })
    ));
    assert_eq!(s.read_json_versioned(&f).unwrap().unwrap().hash, h2);
}

#[derive(Default)]
struct Notes(Mutex<Vec<String>>);

impl WriteObserver for Notes {
    fn note_write(&self, rel: &RelPath, content: &[u8]) {
        let text = String::from_utf8_lossy(content).into_owned();
        self.0
            .lock()
            .unwrap()
            .push(format!("write {rel} {}", text.len()));
    }
    fn note_delete(&self, rel: &RelPath) {
        self.0.lock().unwrap().push(format!("delete {rel}"));
    }
}

#[test]
fn an_unchanged_write_is_skipped_and_the_watcher_hears_logical_paths() {
    let (_t, mut s) = setup();
    let notes = Arc::new(Notes::default());
    s.set_observer(notes.clone());
    let f = rel("gebruikers/gebr-1.json");
    let value = json!({ "id": "gebr-1" });
    let h1 = s.write_json(&f, &value, Expect::Any).unwrap();
    let before = disk(&s, f.as_str());
    let h2 = s.write_json(&f, &value, Expect::Hash(&h1)).unwrap();
    assert_eq!(h1, h2);
    assert_eq!(
        disk(&s, f.as_str()),
        before,
        "no new nonce for the same content"
    );
    s.delete(&f).unwrap();
    assert_eq!(s.read_bytes(&f).unwrap(), None);
    let notes = notes.0.lock().unwrap();
    assert_eq!(notes.len(), 2, "{notes:?}");
    assert!(notes[0].starts_with("write gebruikers/gebr-1.json "));
    assert_eq!(notes[1], "delete gebruikers/gebr-1.json");
    assert!(
        !physical_files(&s)
            .iter()
            .any(|f| f.starts_with("gebruikers/"))
    );
}

#[test]
fn a_changed_or_swapped_file_is_tampered_never_wrong_content() {
    let (_t, s) = setup();
    let a = rel("2025-2026/scores/nat/900001.json");
    let b = rel("2025-2026/scores/nat/900002.json");
    s.write_json(&a, &json!({ "score": 1 }), Expect::Any)
        .unwrap();
    s.write_json(&b, &json!({ "score": 2 }), Expect::Any)
        .unwrap();
    // b's bytes under a's name: they authenticate for b's path only.
    fs::copy(s.physical_path(&b).unwrap(), s.physical_path(&a).unwrap()).unwrap();
    assert!(matches!(s.read_json(&a), Err(Error::Tampered { .. })));
    let names: Vec<String> = s
        .read_all_json_named(&rel("2025-2026/scores/nat"))
        .unwrap()
        .into_iter()
        .map(|(n, _)| n)
        .collect();
    assert_eq!(names, ["900002.json"], "the tampered file is skipped");
    assert_eq!(s.tampered_files(), ["2025-2026/scores/nat/900001.json"]);
    // Read-only until restored (ADR-0012 item 7): every ordinary write is refused.
    for expect in [Expect::Hash("00"), Expect::Missing, Expect::Any] {
        assert!(
            matches!(
                s.write_json(&a, &json!({ "score": 3 }), expect),
                Err(Error::Tampered { .. })
            ),
            "{expect:?}"
        );
    }
    // A restore expects a file that does not open; it is not for a good file.
    assert!(matches!(
        s.write_json(&b, &json!({ "score": 3 }), Expect::Unreadable),
        Err(Error::Conflict { .. })
    ));
    s.write_json(&a, &json!({ "score": 3 }), Expect::Unreadable)
        .unwrap();
    assert_eq!(s.read_json(&a).unwrap().unwrap()["score"], 3);
    assert!(s.tampered_files().is_empty(), "forgotten once written");
}

#[test]
fn a_tampered_photo_may_be_replaced_by_a_new_upload() {
    let (_t, s) = setup();
    let photo = rel("afbeeldingen/gebr-1.png");
    s.save_photo(&photo, "iVBORw0KGgo=").unwrap();
    let path = s.physical_path(&photo).unwrap();
    let mut bytes = fs::read(&path).unwrap();
    let last = bytes.len() - 1;
    bytes[last] ^= 1;
    fs::write(&path, bytes).unwrap();
    assert_eq!(s.read_photo_data_url(&photo).unwrap(), None);
    assert_eq!(s.tampered_files(), ["afbeeldingen/gebr-1.png"]);
    s.save_photo(&photo, "iVBORw0KGgo=").unwrap();
    assert!(s.read_photo_data_url(&photo).unwrap().is_some());
    assert!(s.tampered_files().is_empty());
}

#[test]
fn an_encrypted_folder_without_its_key_file_does_not_open() {
    let (t, s) = setup();
    let root = s.data_dir().root().to_path_buf();
    drop(s);
    fs::remove_file(root.join("sleutels.json")).unwrap();
    let Err(err) = Storage::open_with_lock_dir(&root, &t.path().join("locks")) else {
        panic!("opened")
    };
    assert!(matches!(err, Error::KeyFile { .. }), "{err}");
    // A key file of another school build (another KEK) does not open either.
    let (other, _) =
        crate::vault::KeyFile::create(&crate::vault::Kek::from_bytes([9; 32]), "x").unwrap();
    fs::write(
        root.join("sleutels.json"),
        serde_json::to_vec(&other).unwrap(),
    )
    .unwrap();
    let Err(err) = Storage::open_with_lock_dir(&root, &t.path().join("locks")) else {
        panic!("opened")
    };
    assert!(matches!(err, Error::KeyFile { .. }), "{err}");
    assert!(
        init_encrypted(&root).is_err(),
        "never over an existing folder"
    );
}

/// Step 54b (decision 203): no plain codec. A new folder before seeding has no key: it maps the
/// files that stay plain, refuses every other one and lists no plain data file.
#[test]
fn a_new_folder_before_seeding_writes_nothing_plain() {
    let tmp = tempfile::tempdir().unwrap();
    let s = Storage::open_with_lock_dir(tmp.path().join("d"), &tmp.path().join("l")).unwrap();
    assert!(!s.codec().is_encrypted());
    let f = rel("2025-2026/scores/nat/900001.json");
    let err = s
        .write_json(&f, &json!({ "a": 1 }), Expect::Any)
        .unwrap_err();
    assert!(matches!(err, Error::KeyFile { .. }), "{err}");
    assert!(!s.data_dir().resolve(&f).unwrap().exists());
    let typ = rel("opdrachten/o1/opdracht.typ");
    assert_eq!(
        s.physical_path(&typ).unwrap(),
        s.data_dir().resolve(&typ).unwrap()
    );
    // A plain data file put there by hand is not this folder's.
    fs::create_dir_all(s.data_dir().root().join("gebruikers")).unwrap();
    fs::write(s.data_dir().root().join("gebruikers/x.json"), "{}").unwrap();
    assert!(
        s.list_dir(&rel("gebruikers"), false).unwrap().is_empty(),
        "not listed"
    );
}

/// Review 41b M1: an encrypted folder is never opened or seeded as plain, and a key file that
/// does not fit its files (another school's, same build) is refused.
#[test]
fn an_encrypted_folder_is_never_taken_for_a_plain_or_new_one() {
    let t = tempfile::tempdir().unwrap();
    let mut s =
        Storage::open_with_lock_dir(t.path().join("data"), &t.path().join("locks")).unwrap();
    s.seed_initial_data().unwrap();
    let root = s.data_dir().root().to_path_buf();
    let locks = t.path().join("locks");
    drop(s);
    let open = || Storage::open_with_lock_dir(&root, &locks);
    let admin_files = || {
        fs::read_dir(root.join("gebruikers"))
            .unwrap()
            .flatten()
            .count()
    };
    assert_eq!(admin_files(), 1);

    // (a) config.json damaged: still encrypted, the admin is found, nothing seeded.
    let config = fs::read(root.join("config.json")).unwrap();
    fs::write(root.join("config.json"), b"{ half").unwrap();
    let mut s = open().unwrap();
    assert!(s.codec().is_encrypted());
    s.seed_initial_data().unwrap();
    drop(s);
    assert_eq!(admin_files(), 1, "no second (plain) admin");

    // (b) config.json and sleutels.json both gone: a lost key, never a new one.
    fs::remove_file(root.join("config.json")).unwrap();
    let key = fs::read(root.join("sleutels.json")).unwrap();
    fs::remove_file(root.join("sleutels.json")).unwrap();
    assert!(matches!(open(), Err(Error::KeyFile { .. })));
    assert!(init_encrypted(&root).is_err());
    assert_eq!(fs::read(root.join("snapshots/sleutels.json")).unwrap(), key);
    // Without the copy too, the encrypted names still tell.
    fs::remove_file(root.join("snapshots/sleutels.json")).unwrap();
    assert!(matches!(open(), Err(Error::KeyFile { .. })));

    // (c) another school's key file of this build: does not fit, refused.
    let other = t.path().join("other");
    fs::create_dir_all(&other).unwrap();
    init_encrypted(&other).unwrap();
    fs::copy(other.join("sleutels.json"), root.join("sleutels.json")).unwrap();
    fs::write(root.join("config.json"), &config).unwrap();
    let Err(err) = open() else { panic!("opened") };
    assert!(matches!(err, Error::KeyFile { .. }), "{err}");
    assert!(err.to_string().contains("does not fit"), "{err}");
    fs::write(root.join("sleutels.json"), &key).unwrap();
    assert!(open().is_ok());
}

#[test]
fn review_1_0_m7_logs_name_encrypted_files_by_their_physical_name() {
    let (_t, s) = setup();
    let logical = "2025-2026/scores/nat/900001.json";
    let logged = s.log_path(logical);
    assert!(!logged.contains("900001"), "{logged}");
    assert_eq!(
        logged,
        s.codec().physical(&rel(logical)).unwrap().to_string()
    );
    assert!(logged.starts_with("2025-2026/scores/nat/") && logged.ends_with(".mwk"));
    // A plain file keeps its logical name.
    assert_eq!(s.log_path("config.json"), "config.json");

    // A folder without a key yet: a short hash of the name instead.
    let tmp = tempfile::tempdir().unwrap();
    let fresh = Storage::open_with_lock_dir(tmp.path().join("d"), &tmp.path().join("l")).unwrap();
    assert!(!fresh.codec().is_encrypted());
    let hashed = fresh.log_path(logical);
    assert!(!hashed.contains("900001"), "{hashed}");
    assert!(hashed.starts_with("2025-2026/scores/nat/#"), "{hashed}");
    assert_eq!(hashed, fresh.log_path(logical), "the same name each time");
}
