// SPDX-License-Identifier: AGPL-3.0-or-later

//! Watcher spec rows S28-S40 (`docs/specs/storage-spec.md`). The engine runs on a virtual
//! clock against a real temp folder; the driver tests use real threads.

use std::path::PathBuf;
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::mpsc;
use std::time::{Duration, Instant};

use serde_json::json;

use super::engine::{DEBOUNCE, Engine, FLUSH};
use super::*;
use crate::paths::RelPath;
use crate::storage::{Expect, Storage};

/// One encrypted codec for every engine test (data folders are encrypted, step 54b).
fn codec() -> Codec {
    static CODEC: std::sync::OnceLock<Codec> = std::sync::OnceLock::new();
    CODEC.get_or_init(Codec::test_encrypted).clone()
}

/// The physical path of the logical file `rel` under [`codec`].
fn physical(root: &std::path::Path, rel: &str) -> PathBuf {
    let physical = codec().physical(&RelPath::parse(rel).unwrap()).unwrap();
    let mut p = root.to_path_buf();
    p.extend(physical.as_str().split('/'));
    p
}

struct Rig {
    _tmp: tempfile::TempDir,
    root: PathBuf,
    engine: Engine,
    t0: Instant,
}

impl Rig {
    fn new() -> Rig {
        Rig::with_files(&[])
    }

    /// Files present before the watcher starts (the initial snapshot sees them).
    fn with_files(files: &[(&str, &str)]) -> Rig {
        let tmp = tempfile::tempdir().unwrap();
        for (rel, content) in files {
            write_file(tmp.path(), rel, content);
        }
        Rig::from_dir(tmp)
    }

    /// A rig on a folder prepared by the test (the initial snapshot sees its files).
    fn from_dir(tmp: tempfile::TempDir) -> Rig {
        let dir = DataDir::open(tmp.path()).unwrap();
        let root = dir.root().to_path_buf();
        let mut engine = Engine::new(dir, codec());
        engine.snapshot();
        Rig {
            _tmp: tmp,
            root,
            engine,
            t0: Instant::now(),
        }
    }

    fn write(&self, rel: &str, content: &str) {
        write_file(&self.root, rel, content);
    }

    fn remove(&self, rel: &str) {
        std::fs::remove_file(self.path(rel)).unwrap();
    }

    fn path(&self, rel: &str) -> PathBuf {
        physical(&self.root, rel)
    }

    fn at(&self, ms: u64) -> Instant {
        self.t0 + Duration::from_millis(ms)
    }

    /// An OS notification for `rel` at `ms`.
    fn event(&mut self, rel: &str, ms: u64) {
        let path = self.path(rel);
        let now = self.at(ms);
        self.engine.on_event(&path, now);
    }

    fn poll(&mut self, ms: u64) {
        let now = self.at(ms);
        self.engine.poll(now);
    }

    /// Batches flushed up to and including `ms`.
    fn run_to(&mut self, ms: u64) -> Vec<Vec<Change>> {
        let now = self.at(ms);
        self.engine.advance(now)
    }

    /// Every change flushed up to `ms`, flattened.
    fn changes_to(&mut self, ms: u64) -> Vec<Change> {
        self.run_to(ms).into_iter().flatten().collect()
    }
}

/// Writes the logical file `rel` as Maatwerk stores it (sealed under [`codec`]).
fn write_file(root: &std::path::Path, rel: &str, content: &str) {
    let p = physical(root, rel);
    std::fs::create_dir_all(p.parent().unwrap()).unwrap();
    let sealed = codec()
        .seal(&RelPath::parse(rel).unwrap(), content.as_bytes())
        .unwrap();
    std::fs::write(p, sealed).unwrap();
}

fn change(rel: &str, kind: ChangeKind, meta: Option<Value>) -> Change {
    Change::new(rel, kind, meta)
}

const SETTLE: u64 = 600; // debounce + flush

#[test]
fn s28_external_add_is_reported_after_debounce_and_flush() {
    let mut rig = Rig::new();
    rig.write("gebruikers.json", r#"{"_meta":{"rev":1},"x":1}"#);
    rig.event("gebruikers.json", 0);
    assert!(rig.changes_to(SETTLE - 1).is_empty());
    assert_eq!(
        rig.changes_to(SETTLE),
        [change(
            "gebruikers.json",
            ChangeKind::Added,
            Some(json!({"rev": 1}))
        )]
    );
    assert_eq!(
        (DEBOUNCE + FLUSH).as_millis(),
        u128::from(SETTLE),
        "reference timings"
    );
}

#[test]
fn s29_changes_and_deletes_are_reported_and_meta_is_null_without_object_meta() {
    let mut rig = Rig::with_files(&[
        ("a.json", "[1]"),
        ("b.json", r#"{"x":1}"#),
        ("opdrachten/o.typ", "= Titel"),
        ("c.json", r#"{"_meta":{"rev":1}}"#),
    ]);
    rig.write("a.json", "[1, 2]");
    rig.write("b.json", r#"{"x":2}"#);
    rig.write("opdrachten/o.typ", "= Andere titel");
    rig.remove("c.json");
    for rel in ["a.json", "b.json", "opdrachten/o.typ", "c.json"] {
        rig.event(rel, 0);
    }
    let mut got = rig.changes_to(SETTLE);
    got.sort_by(|a, b| a.rel_path.cmp(&b.rel_path));
    assert_eq!(
        got,
        [
            change("a.json", ChangeKind::Changed, None),
            change("b.json", ChangeKind::Changed, None),
            change("c.json", ChangeKind::Deleted, None),
            change("opdrachten/o.typ", ChangeKind::Changed, None),
        ]
    );
}

#[test]
fn s29_meta_null_is_reported_as_none() {
    let mut rig = Rig::new();
    rig.write("a.json", r#"{"_meta":null}"#);
    rig.event("a.json", 0);
    assert_eq!(
        rig.changes_to(SETTLE),
        [change("a.json", ChangeKind::Added, None)]
    );
}

/// M5 decision 117: the folders of 1.5 need no change here.
#[test]
fn a_list_of_eindtermen_and_a_leerlijn_are_reported() {
    use crate::eindtermen::testdata::{LEERLIJN, LIJST};
    for path in [LIJST, LEERLIJN] {
        let mut rig = Rig::new();
        rig.write(path, r#"{"_meta":{"rev":1}}"#);
        rig.event(path, 0);
        let meta = Some(json!({"rev": 1}));
        assert_eq!(
            rig.changes_to(SETTLE),
            [change(path, ChangeKind::Added, meta)]
        );
    }
}

#[test]
fn s30_own_writes_and_deletes_are_never_reported() {
    let mut rig = Rig::with_files(&[("b.json", "{}")]);
    rig.write("a.json", r#"{"own":1}"#);
    rig.engine.note_write("a.json", br#"{"own":1}"#);
    rig.remove("b.json");
    rig.engine.note_delete("b.json");
    rig.event("a.json", 0);
    rig.event("b.json", 0);
    assert!(rig.changes_to(5_000).is_empty());
    // Nor by the poll.
    rig.poll(10_000);
    assert!(rig.changes_to(20_000).is_empty());
}

#[test]
fn s30_a_later_external_change_to_an_own_file_is_reported() {
    let mut rig = Rig::new();
    rig.write("a.json", r#"{"own":1}"#);
    rig.engine.note_write("a.json", br#"{"own":1}"#);
    rig.write("a.json", r#"{"theirs":1}"#);
    rig.event("a.json", 0);
    assert_eq!(
        rig.changes_to(SETTLE),
        [change("a.json", ChangeKind::Changed, None)]
    );
}

#[test]
fn s31_relevance() {
    for rel in [
        "config.json",
        "2025-2026/exams/t1.json",
        "berichten/opdracht_o1/20261205T104200123Z-1a2b3c4d.json", // step 48: live threads
        "opdrachten/o.typ",
        "opdrachten/O.TYP",
        "users/u.JSON",
        "x/fotos/a.json",
        "x/temp/a.json",
        "x/rapporten/a.json",
    ] {
        assert!(is_relevant(rel), "{rel} should be watched");
    }
    for rel in [
        "afbeeldingen/a.json",
        "bak/a.json",
        "templates/a.typ",
        "temp/a.json",
        "rapporten/a.json",
        "snapshots/state.json",
        "Snapshots/state.json", // review 1.0 n21: top folders compare ASCII-case-insensitively
        "TEMPLATES/a.typ",
        "opdrachten/_preview_x.typ",
        "_preview_x.json",
        "a.txt",
        "a.json.1234.tmp",
        "opdrachten/images/i/a.png",
        ".json",
        "json",
    ] {
        assert!(!is_relevant(rel), "{rel} should be ignored");
    }
}

#[test]
fn s31_events_for_ignored_files_are_dropped() {
    let mut rig = Rig::new();
    // The images folder (step 18).
    rig.write("afbeeldingen/a.json", "{}");
    rig.write("a.txt", "x");
    rig.event("afbeeldingen/a.json", 0);
    rig.event("a.txt", 0);
    assert!(rig.changes_to(5_000).is_empty());
    assert_eq!(rig.engine.next_deadline(), None);
}

#[test]
fn s32_poll_finds_missed_changes_outside_years_and_in_the_active_year_only() {
    let mut rig = Rig::with_files(&[(
        "config.json",
        r#"{"activeYear":"2025-2026","schoolName":"x"}"#,
    )]);
    rig.write("gebruikers.json", "[]");
    rig.write("2025-2026/exams/t1.json", "{}");
    rig.write("2024-2025/exams/t0.json", "{}");
    rig.write("afbeeldingen/f.json", "{}");
    rig.poll(0);
    let mut got: Vec<String> = rig
        .changes_to(SETTLE)
        .into_iter()
        .map(|c| c.rel_path)
        .collect();
    got.sort();
    assert_eq!(got, ["2025-2026/exams/t1.json", "gebruikers.json"]);
}

#[test]
fn s32_an_event_for_another_year_is_reported() {
    let mut rig = Rig::with_files(&[("config.json", r#"{"activeYear":"2025-2026"}"#)]);
    rig.write("2024-2025/exams/t0.json", "{}");
    rig.event("2024-2025/exams/t0.json", 0);
    assert_eq!(
        rig.changes_to(SETTLE),
        [change("2024-2025/exams/t0.json", ChangeKind::Added, None)]
    );
}

#[test]
fn s32_scope_year_overrides_config() {
    let mut rig = Rig::with_files(&[("config.json", r#"{"activeYear":"2025-2026"}"#)]);
    rig.engine.set_scope_year(Some("2024-2025".into()));
    rig.write("2025-2026/exams/t1.json", "{}");
    rig.write("2024-2025/exams/t0.json", "{}");
    rig.poll(0);
    let got: Vec<String> = rig
        .changes_to(SETTLE)
        .into_iter()
        .map(|c| c.rel_path)
        .collect();
    assert_eq!(got, ["2024-2025/exams/t0.json"]);
}

#[test]
fn s32_without_an_active_year_the_poll_skips_all_year_folders() {
    let mut rig = Rig::new();
    rig.write("2025-2026/exams/t1.json", "{}");
    rig.write("opdrachten.json", "[]");
    rig.poll(0);
    let got: Vec<String> = rig
        .changes_to(SETTLE)
        .into_iter()
        .map(|c| c.rel_path)
        .collect();
    assert_eq!(got, ["opdrachten.json"]);
}

#[test]
fn s33_poll_reports_deletes_of_known_files_in_scope_only() {
    let mut rig = Rig::with_files(&[
        ("config.json", r#"{"activeYear":"2025-2026"}"#),
        ("gebruikers.json", "[]"),
        ("2025-2026/exams/t1.json", "{}"),
        ("2024-2025/exams/t0.json", "{}"),
    ]);
    rig.remove("gebruikers.json");
    rig.remove("2025-2026/exams/t1.json");
    rig.remove("2024-2025/exams/t0.json");
    rig.poll(0);
    let mut got: Vec<(String, ChangeKind)> = rig
        .changes_to(SETTLE)
        .into_iter()
        .map(|c| (c.rel_path, c.kind))
        .collect();
    got.sort_by(|a, b| a.0.cmp(&b.0));
    assert_eq!(
        got,
        [
            ("2025-2026/exams/t1.json".into(), ChangeKind::Deleted),
            ("gebruikers.json".into(), ChangeKind::Deleted),
        ]
    );
}

#[test]
fn s34_quirk_first_touch_with_same_content_is_reported_later_touches_not() {
    let mut rig = Rig::with_files(&[("a.json", "{}")]);
    let touch = |rig: &Rig| {
        // A new mtime with the same bytes.
        let file = std::fs::File::options()
            .write(true)
            .open(rig.path("a.json"))
            .unwrap();
        let later = std::time::SystemTime::now() + Duration::from_secs(5);
        file.set_modified(later).unwrap();
    };
    touch(&rig);
    rig.event("a.json", 0);
    assert_eq!(
        rig.changes_to(SETTLE),
        [change("a.json", ChangeKind::Changed, None)]
    );
    touch(&rig);
    rig.event("a.json", 1_000);
    assert!(rig.changes_to(1_000 + SETTLE).is_empty());
}

/// Review 5a m4: a colleague's write with the same size inside one mtime tick of the state the
/// start snapshot saw (no hash yet) left the stat unchanged and was not reported. A recent mtime
/// makes such a write possible, so an event then counts as a change.
#[test]
fn m4_same_size_write_within_one_mtime_tick_is_reported() {
    let mut rig = Rig::with_files(&[("a.json", r#"{"v":1}"#)]);
    let mtime = std::fs::metadata(rig.path("a.json"))
        .unwrap()
        .modified()
        .unwrap();
    rig.write("a.json", r#"{"v":2}"#);
    let file = std::fs::File::options()
        .write(true)
        .open(rig.path("a.json"))
        .unwrap();
    file.set_modified(mtime).unwrap();
    drop(file);
    // A wall clock at the epoch puts every mtime "in the future", which counts as recent: the
    // test no longer depends on how fast this machine runs (review 41 m7).
    rig.engine.wall = || std::time::SystemTime::UNIX_EPOCH;
    rig.event("a.json", 0);
    assert_eq!(
        rig.changes_to(SETTLE),
        [change("a.json", ChangeKind::Changed, None)]
    );
    // Now the hash is known: the same bytes again are not a change.
    rig.event("a.json", 1_000);
    assert!(rig.changes_to(1_000 + SETTLE).is_empty());
}

/// The other side of m4: an event on a file whose mtime is old and whose stat did not change
/// (OneDrive touching attributes, a read) is still not a change, so reading every file once
/// does not make the UI reload them all.
#[test]
fn m4_an_event_on_an_old_unchanged_file_is_not_a_change() {
    let rig_files = [("a.json", r#"{"v":1}"#)];
    let root = tempfile::tempdir().unwrap();
    write_file(root.path(), "a.json", rig_files[0].1);
    let old = std::time::SystemTime::now() - Duration::from_secs(3_600);
    std::fs::File::options()
        .write(true)
        .open(physical(root.path(), "a.json"))
        .unwrap()
        .set_modified(old)
        .unwrap();
    let mut rig = Rig::from_dir(root);
    rig.engine.wall = std::time::SystemTime::now;
    rig.event("a.json", 0);
    assert!(rig.changes_to(SETTLE).is_empty());
}

#[test]
fn s35_unparsable_json_is_checked_once_more_after_a_second() {
    let mut rig = Rig::new();
    rig.write("a.json", r#"{"half":"#);
    rig.event("a.json", 0);
    assert!(rig.changes_to(1_000).is_empty());
    rig.write("a.json", r#"{"half":1}"#);
    // Check at 500 failed; retry at 1500; flush at 1600.
    assert!(rig.changes_to(1_599).is_empty());
    assert_eq!(
        rig.changes_to(1_600),
        [change("a.json", ChangeKind::Added, None)]
    );
}

#[test]
fn s35_still_unparsable_after_the_retry_waits_for_the_next_event() {
    let mut rig = Rig::new();
    rig.write("a.json", "{");
    rig.event("a.json", 0);
    assert!(rig.changes_to(10_000).is_empty());
    assert_eq!(rig.engine.next_deadline(), None, "no further retries");
    rig.write("a.json", "{}");
    rig.event("a.json", 20_000);
    assert_eq!(
        rig.changes_to(20_000 + SETTLE),
        [change("a.json", ChangeKind::Added, None)]
    );
}

#[test]
fn s36_events_within_the_debounce_give_one_check() {
    let mut rig = Rig::new();
    rig.write("a.json", "{}");
    rig.event("a.json", 0);
    rig.event("a.json", 300);
    rig.event("a.json", 700);
    assert!(
        rig.changes_to(1_000).is_empty(),
        "debounce restarted at 700"
    );
    let batches = rig.run_to(1_300);
    assert_eq!(batches, [vec![change("a.json", ChangeKind::Added, None)]]);
}

#[test]
fn s36_checks_within_100ms_of_the_first_emit_form_one_batch() {
    let mut rig = Rig::new();
    for rel in ["a.json", "b.json", "c.json"] {
        rig.write(rel, "{}");
    }
    rig.event("a.json", 0);
    rig.event("b.json", 99); // emitted at 599, inside a's flush window (500-600)
    rig.event("c.json", 150); // emitted at 650, after the flush at 600
    let batches = rig.run_to(10_000);
    let names: Vec<Vec<&str>> = batches
        .iter()
        .map(|b| b.iter().map(|c| c.rel_path.as_str()).collect())
        .collect();
    assert_eq!(names, [vec!["a.json", "b.json"], vec!["c.json"]]);
}

#[cfg(windows)]
#[test]
fn s40_an_unreadable_file_is_skipped_without_a_retry() {
    use std::os::windows::fs::OpenOptionsExt;
    let mut rig = Rig::new();
    rig.write("a.json", "{}");
    let exclusive = std::fs::File::options()
        .read(true)
        .share_mode(0)
        .open(rig.path("a.json"))
        .unwrap();
    rig.event("a.json", 0);
    assert!(rig.changes_to(10_000).is_empty());
    assert_eq!(rig.engine.next_deadline(), None);
    drop(exclusive);
    rig.event("a.json", 20_000);
    assert_eq!(
        rig.changes_to(20_000 + SETTLE),
        [change("a.json", ChangeKind::Added, None)]
    );
}

#[test]
fn a_link_out_of_the_data_folder_is_not_read() {
    let outside = tempfile::tempdir().unwrap();
    std::fs::write(outside.path().join("x.json"), r#"{"_meta":{"secret":1}}"#).unwrap();
    let mut rig = Rig::new();
    let link = rig.path("lnk");
    #[cfg(windows)]
    let made = std::os::windows::fs::symlink_dir(outside.path(), &link)
        .or_else(|_| junction(outside.path(), &link));
    #[cfg(unix)]
    let made = std::os::unix::fs::symlink(outside.path(), &link);
    if made.is_err() {
        eprintln!("skipped: cannot create a link here");
        return;
    }
    rig.event("lnk/x.json", 0);
    assert!(rig.changes_to(10_000).is_empty());
}

#[cfg(windows)]
fn junction(target: &std::path::Path, link: &std::path::Path) -> std::io::Result<()> {
    let status = std::process::Command::new("cmd")
        .args(["/C", "mklink", "/J"])
        .arg(link)
        .arg(target)
        .output()?
        .status;
    if status.success() {
        Ok(())
    } else {
        Err(std::io::Error::other("mklink failed"))
    }
}

// ── Driver ───────────────────────────────────────────────────────────────────

/// Changes from `rx` until one for `path` arrives (at most [`WAIT`]): no fixed window that a
/// loaded machine may miss (review 1.0 m61).
fn recv_until(rx: &mpsc::Receiver<Vec<Change>>, path: &str) -> Vec<Change> {
    let deadline = Instant::now() + WAIT;
    let mut out: Vec<Change> = vec![];
    while !out.iter().any(|c| c.rel_path == path) {
        let Some(left) = deadline.checked_duration_since(Instant::now()) else {
            break;
        };
        match rx.recv_timeout(left) {
            Ok(batch) => out.extend(batch),
            Err(_) => break,
        }
    }
    out
}

/// The ceiling of a wait for an event that should come soon.
const WAIT: Duration = Duration::from_secs(20);

/// Waits until `n` OS watches have been started (signalled on `started`), at most [`WAIT`].
fn wait_starts(started: &mpsc::Receiver<usize>, n: usize) -> usize {
    let deadline = Instant::now() + WAIT;
    let mut seen = 0;
    while seen < n {
        let Some(left) = deadline.checked_duration_since(Instant::now()) else {
            break;
        };
        match started.recv_timeout(left) {
            Ok(count) => seen = count,
            Err(_) => break,
        }
    }
    seen
}

#[test]
fn s39_after_a_notification_error_the_os_watch_is_restarted() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = DataDir::open(tmp.path()).unwrap();
    let starts = Arc::new(AtomicUsize::new(0));
    let counted = Arc::clone(&starts);
    let (started_tx, started) = mpsc::channel();
    let start: Box<StartOsWatch> = Box::new(move |_root, tx| {
        let n = counted.fetch_add(1, Ordering::SeqCst);
        if n == 0 {
            let _ = tx.send(Msg::WatchError("boom".into()));
        }
        let _ = started_tx.send(n + 1);
        Ok(Box::new(()))
    });
    let options = WatchOptions {
        poll: Duration::from_secs(60),
        restart: Duration::from_millis(200),
        refresh: Some(Duration::from_secs(60)),
    };
    let watcher = Watcher::start_with(dir, codec(), options, start, |_| {});
    wait_starts(&started, 2);
    watcher.close();
    assert_eq!(starts.load(Ordering::SeqCst), 2);
}

#[test]
fn s39_polling_continues_without_os_notifications() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = DataDir::open(tmp.path()).unwrap();
    let start: Box<StartOsWatch> = Box::new(|_, _| Err("unavailable".into()));
    let options = WatchOptions {
        poll: Duration::from_millis(700),
        restart: Duration::from_secs(60),
        refresh: Some(Duration::from_secs(60)),
    };
    let (tx, rx) = mpsc::channel();
    let watcher = Watcher::start_with(dir.clone(), codec(), options, start, move |b| {
        let _ = tx.send(b);
    });
    watcher.wait_ready();
    write_file(dir.root(), "a.json", "{}");
    let got = recv_until(&rx, "a.json");
    watcher.close();
    assert_eq!(got, [change("a.json", ChangeKind::Added, None)]);
}

#[test]
fn driver_reports_external_writes_but_not_own_writes() {
    let tmp = tempfile::tempdir().unwrap();
    let locks = tempfile::tempdir().unwrap();
    let mut storage = Storage::create_with_lock_dir(tmp.path(), locks.path()).unwrap();
    // The new folder's own files are from long before the start: macOS may deliver their events
    // late (see the next test). This test is about writes after the start.
    let old = std::time::SystemTime::now() - Duration::from_secs(3_600);
    for entry in std::fs::read_dir(tmp.path()).unwrap() {
        let path = entry.unwrap().path();
        if path.is_file() {
            let file = std::fs::File::options().write(true).open(path).unwrap();
            file.set_modified(old).unwrap();
        }
    }
    let (tx, rx) = mpsc::channel();
    let watcher = Watcher::start(
        storage.data_dir().clone(),
        storage.codec().clone(),
        WatchOptions::default(),
        move |b| {
            let _ = tx.send(b);
        },
    );
    storage.set_observer(watcher.observer());
    watcher.wait_ready();
    let own = RelPath::parse("eigen.json").unwrap();
    storage
        .write_json(&own, &json!({"a": 1}), Expect::Any)
        .unwrap();
    // Another app on the same folder (sealed as Maatwerk writes it).
    let other = Storage::open_with_lock_dir(tmp.path(), locks.path()).unwrap();
    other
        .write_bytes(&RelPath::parse("extern.json").unwrap(), b"{}", Expect::Any)
        .unwrap();
    let got = recv_until(&rx, "extern.json");
    watcher.close();
    assert_eq!(got, [change("extern.json", ChangeKind::Added, None)]);
}

/// The cause of a flaky run of the test above on macOS (M5.1d): FSEvents may still deliver the
/// event of a write from just before the watch started. The snapshot has no hash of that file and
/// its mtime is recent, so the engine cannot tell it from a colleague's write within the same
/// mtime tick (m4) and reports it once. Writes after the start are never reported.
#[test]
fn a_late_event_of_a_write_before_the_start_is_reported_once() {
    let tmp = tempfile::tempdir().unwrap();
    let locks = tempfile::tempdir().unwrap();
    let storage = Storage::create_with_lock_dir(tmp.path(), locks.path()).unwrap();
    let config = RelPath::parse("config.json").unwrap();
    let mut engine = Engine::new(storage.data_dir().clone(), storage.codec().clone());
    // Every mtime counts as recent (as in the m4 test).
    engine.wall = || std::time::SystemTime::UNIX_EPOCH;
    engine.snapshot();
    let physical = storage.codec().physical(&config).unwrap();
    let path = storage.data_dir().resolve(&physical).unwrap();
    let t0 = Instant::now();
    let settle = DEBOUNCE + FLUSH;
    engine.on_event(&path, t0);
    let first = engine.advance(t0 + settle).concat();
    assert_eq!(first.len(), 1);
    assert_eq!(first[0].rel_path, "config.json");
    assert_eq!(first[0].kind, ChangeKind::Changed);
    engine.on_event(&path, t0 + settle);
    assert!(engine.advance(t0 + settle * 2).is_empty());
}

// ── Review 4b ────────────────────────────────────────────────────────────────

#[test]
fn m1_review_os_notifications_are_started_afresh_periodically() {
    // The Windows backend of notify stops silently on errors, so S39 alone is not enough.
    let tmp = tempfile::tempdir().unwrap();
    let dir = DataDir::open(tmp.path()).unwrap();
    let starts = Arc::new(AtomicUsize::new(0));
    let counted = Arc::clone(&starts);
    let (started_tx, started) = mpsc::channel();
    let start: Box<StartOsWatch> = Box::new(move |_root, _tx| {
        let _ = started_tx.send(counted.fetch_add(1, Ordering::SeqCst) + 1);
        Ok(Box::new(()))
    });
    let options = WatchOptions {
        poll: Duration::from_secs(60),
        restart: Duration::from_secs(60),
        refresh: Some(Duration::from_millis(100)),
    };
    let watcher = Watcher::start_with(dir, codec(), options, start, |_| {});
    wait_starts(&started, 3);
    watcher.close();
    assert!(starts.load(Ordering::SeqCst) >= 3);
}

/// Review 1.0 m29: a recursive inotify watch walks the whole data folder, so only Windows
/// restarts it on a timer.
#[test]
fn m29_os_notifications_are_refreshed_on_windows_only() {
    assert_eq!(WatchOptions::default().refresh.is_some(), cfg!(windows));
    let tmp = tempfile::tempdir().unwrap();
    let dir = DataDir::open(tmp.path()).unwrap();
    let starts = Arc::new(AtomicUsize::new(0));
    let counted = Arc::clone(&starts);
    let start: Box<StartOsWatch> = Box::new(move |_root, _tx| {
        counted.fetch_add(1, Ordering::SeqCst);
        Ok(Box::new(()))
    });
    let options = WatchOptions {
        poll: Duration::from_secs(60),
        restart: Duration::from_millis(50),
        refresh: None,
    };
    let watcher = Watcher::start_with(dir, codec(), options, start, |_| {});
    watcher.wait_ready();
    std::thread::sleep(Duration::from_millis(300));
    watcher.close();
    assert_eq!(starts.load(Ordering::SeqCst), 1);
}

#[test]
#[should_panic(expected = "poll interval")]
fn n7_a_poll_shorter_than_the_debounce_is_refused() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = DataDir::open(tmp.path()).unwrap();
    let options = WatchOptions {
        poll: Duration::from_millis(100),
        ..WatchOptions::default()
    };
    let _ = Watcher::start(dir, codec(), options, |_| {});
}

#[test]
fn m1_a_check_during_an_own_write_waits_until_the_write_is_noted() {
    let mut rig = Rig::with_files(&[("a.json", r#"{"v":1}"#)]);
    // Storage: will_change, rename ... (the check runs here) ... note_write.
    rig.engine.will_change("a.json");
    rig.write("a.json", r#"{"v":2}"#);
    rig.event("a.json", 0);
    assert!(rig.changes_to(5_000).is_empty(), "not reported mid-write");
    rig.engine.note_write("a.json", br#"{"v":2}"#);
    assert!(rig.changes_to(20_000).is_empty(), "nor after it");
}

#[test]
fn m1_a_failed_own_write_releases_the_file() {
    let mut rig = Rig::with_files(&[("a.json", r#"{"v":1}"#)]);
    rig.engine.will_change("a.json");
    rig.engine.change_failed("a.json");
    // A colleague's write (a different size; same-size writes within one mtime tick: the m4
    // tests).
    rig.write("a.json", r#"{"v":33}"#);
    rig.event("a.json", 0);
    assert_eq!(
        rig.changes_to(SETTLE),
        [change("a.json", ChangeKind::Changed, None)]
    );
}

#[test]
fn m4_own_writes_to_ignored_paths_are_not_tracked() {
    let mut rig = Rig::new();
    rig.write("templates/t.json", "{}");
    rig.engine.note_write("templates/t.json", b"{}");
    rig.write("templates/t.json", r#"{"colleague":1}"#);
    rig.poll(0);
    assert!(
        rig.changes_to(10_000).is_empty(),
        "S31: templates/ is ignored"
    );
}

// ── Step 10 (review 4b n6) ───────────────────────────────────────────────────

/// A panic in the watcher thread (here: the change callback) is logged and the thread starts
/// again, so later colleague changes are still reported.
#[test]
fn n6_a_panic_in_the_watcher_thread_restarts_it() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = DataDir::open(tmp.path()).unwrap();
    let start: Box<StartOsWatch> = Box::new(|_, _| Err("unavailable".into()));
    let options = WatchOptions {
        poll: Duration::from_millis(700),
        restart: Duration::from_millis(100),
        refresh: Some(Duration::from_secs(60)),
    };
    let calls = Arc::new(AtomicUsize::new(0));
    let counted = Arc::clone(&calls);
    let (tx, rx) = mpsc::channel();
    let (panicking_tx, panicking) = mpsc::channel();
    let watcher = Watcher::start_with(dir.clone(), codec(), options, start, move |b| {
        if counted.fetch_add(1, Ordering::SeqCst) == 0 {
            let _ = panicking_tx.send(());
            panic!("callback failed");
        }
        let _ = tx.send(b);
    });
    watcher.wait_ready();
    write_file(dir.root(), "a.json", "{}");
    // Signalled by the first call, just before it panics (review 1.0 m61: no fixed window).
    panicking
        .recv_timeout(WAIT)
        .expect("the first change reaches the callback");
    write_file(dir.root(), "b.json", "{}");
    let got = recv_until(&rx, "b.json");
    watcher.close();
    assert_eq!(got, [change("b.json", ChangeKind::Added, None)]);
}

/// Closing does not wait for a scan that hangs (a slow OneDrive read): the thread is left to
/// finish on its own.
#[test]
fn n6_close_does_not_wait_for_a_hanging_thread() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = DataDir::open(tmp.path()).unwrap();
    let start: Box<StartOsWatch> = Box::new(|_, _| {
        std::thread::sleep(Duration::from_secs(10));
        Ok(Box::new(()))
    });
    let watcher = Watcher::start_with(dir, codec(), WatchOptions::default(), start, |_| {});
    let t0 = Instant::now();
    watcher.close();
    assert!(t0.elapsed() < Duration::from_secs(5), "{:?}", t0.elapsed());
}

/// Step 41b: on an encrypted folder the watcher reports logical paths with the decrypted
/// `_meta`, ignores conflict copies, and does not report this process's own writes.
#[test]
fn an_encrypted_folder_is_watched_by_logical_path() {
    let tmp = tempfile::tempdir().unwrap();
    let locks = tempfile::tempdir().unwrap();
    crate::storage::init_encrypted(tmp.path()).unwrap();
    let mut ours = Storage::open_with_lock_dir(tmp.path(), locks.path()).unwrap();
    // A colleague's PC: another handle (its own observer-less storage) on the same folder.
    let other_locks = tempfile::tempdir().unwrap();
    let theirs = Storage::open_with_lock_dir(tmp.path(), other_locks.path()).unwrap();
    let score = RelPath::parse("2025-2026/scores/nat/900001.json").unwrap();
    theirs
        .write_json(
            &score,
            &json!({ "_meta": { "rev": 1 }, "s": 1 }),
            Expect::Any,
        )
        .unwrap();

    let dir = DataDir::open(tmp.path()).unwrap();
    let t0 = Instant::now();
    let at = |ms: u64| t0 + Duration::from_millis(ms);
    let engine = Arc::new(Mutex::new(Engine::new(dir, ours.codec().clone())));
    engine.lock().unwrap().snapshot();
    let physical = ours.physical_path(&score).unwrap();

    // The colleague changes it: reported under the logical path, with the plain `_meta`.
    theirs
        .write_json(
            &score,
            &json!({ "_meta": { "rev": 2 }, "s": 2 }),
            Expect::Any,
        )
        .unwrap();
    engine.lock().unwrap().on_event(&physical, at(0));
    let changes: Vec<Change> = engine.lock().unwrap().advance(at(SETTLE)).concat();
    assert_eq!(changes.len(), 1, "{changes:?}");
    assert_eq!(
        (changes[0].rel_path.as_str(), changes[0].kind),
        (score.as_str(), ChangeKind::Changed)
    );
    // `_meta` as written (with the integrity stamp `write_json` adds).
    assert_eq!(changes[0].meta.as_ref().unwrap()["rev"], 2);

    // A conflict copy next to it is not a change of any logical file.
    let copy = physical.with_file_name(format!(
        "{}-LAPTOP.mwk",
        physical.file_stem().unwrap().to_str().unwrap()
    ));
    std::fs::copy(&physical, &copy).unwrap();
    engine.lock().unwrap().on_event(&copy, at(1000));
    assert!(
        engine
            .lock()
            .unwrap()
            .advance(at(1000 + SETTLE))
            .concat()
            .is_empty()
    );

    // Our own write is noted with its plain content and not reported back.
    struct Forward(Arc<Mutex<Engine>>);
    impl WriteObserver for Forward {
        fn note_write(&self, rel: &RelPath, content: &[u8]) {
            self.0.lock().unwrap().note_write(rel.as_str(), content);
        }
        fn note_delete(&self, rel: &RelPath) {
            self.0.lock().unwrap().note_delete(rel.as_str());
        }
    }
    ours.set_observer(Arc::new(Forward(Arc::clone(&engine))));
    ours.write_json(
        &score,
        &json!({ "_meta": { "rev": 3 }, "s": 3 }),
        Expect::Any,
    )
    .unwrap();
    engine.lock().unwrap().on_event(&physical, at(2000));
    assert!(
        engine
            .lock()
            .unwrap()
            .advance(at(2000 + SETTLE))
            .concat()
            .is_empty()
    );

    // The poll finds a file the colleague adds, by its logical path.
    let added = RelPath::parse("2025-2026/scores/nat/900002.json").unwrap();
    theirs
        .write_json(&added, &json!({ "s": 4 }), Expect::Any)
        .unwrap();
    engine
        .lock()
        .unwrap()
        .set_scope_year(Some("2025-2026".into()));
    engine.lock().unwrap().poll(at(3000));
    let changes: Vec<Change> = engine.lock().unwrap().advance(at(3000 + SETTLE)).concat();
    let found: Vec<_> = changes
        .iter()
        .map(|c| (c.rel_path.as_str(), c.kind))
        .collect();
    assert_eq!(found, [(added.as_str(), ChangeKind::Added)]);
}

// ── Step 55 (Linux CI) ───────────────────────────────────────────────────────

/// inotify reports reads (open, close-after-read) as `Access` events. They are no change: passed
/// on, a read of a file written within `SAME_TICK` made the engine report it as changed
/// (`driver_reports_external_writes_but_not_own_writes` failed on Linux after 54b).
#[test]
fn access_events_are_not_passed_on() {
    use notify::event::{AccessKind, AccessMode, CreateKind, EventKind, ModifyKind};
    let path = PathBuf::from("/data/config.json");
    let event = |kind| notify::Event::new(kind).add_path(path.clone());
    assert_eq!(event_msg(event(EventKind::Access(AccessKind::Read))), None);
    assert_eq!(
        event_msg(event(EventKind::Access(AccessKind::Close(
            AccessMode::Read
        )))),
        None
    );
    assert_eq!(
        event_msg(event(EventKind::Access(AccessKind::Open(AccessMode::Any)))),
        None
    );
    // A close after writing is a change.
    assert_eq!(
        event_msg(event(EventKind::Access(AccessKind::Close(
            AccessMode::Write
        )))),
        Some(vec![path.clone()])
    );
    assert_eq!(
        event_msg(event(EventKind::Create(CreateKind::File))),
        Some(vec![path.clone()])
    );
    assert_eq!(
        event_msg(event(EventKind::Modify(ModifyKind::Any))),
        Some(vec![path.clone()])
    );
    // Review 1.0 n20: an attribute change (chmod, OneDrive) is no content change either.
    assert_eq!(
        event_msg(event(EventKind::Modify(ModifyKind::Metadata(
            notify::event::MetadataKind::Any
        )))),
        None
    );
    assert_eq!(
        event_msg(event(EventKind::Modify(ModifyKind::Data(
            notify::event::DataChange::Any
        )))),
        Some(vec![path.clone()])
    );
}
