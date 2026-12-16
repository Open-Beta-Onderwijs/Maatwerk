// SPDX-License-Identifier: AGPL-3.0-or-later

//! Atomic file write: temp file next to the target, then rename over it (`sync.js:44-67`).

use std::fs;
use std::io;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

/// Renames tried before the last-resort direct write (S03, S04).
const RENAME_ATTEMPTS: u32 = 6;

/// Renames tried when there is no direct write to fall back on (encrypted files): with the same
/// backoff about 3 s, well within the time another writer waits for the commit lock.
const RENAME_ATTEMPTS_NO_FALLBACK: u32 = 15;

static TEMP_COUNTER: AtomicU64 = AtomicU64::new(0);

/// Writes `bytes` to `path` so readers never see a half-written file (S01, S02).
pub(crate) fn write_atomic(path: &Path, bytes: &[u8]) -> io::Result<()> {
    write_atomic_with(
        path,
        bytes,
        &|from, to| fs::rename(from, to),
        &std::thread::sleep,
    )
}

/// [`write_atomic`] with the rename and sleep injected, for failure tests.
pub(crate) fn write_atomic_with(
    path: &Path,
    bytes: &[u8],
    rename: &dyn Fn(&Path, &Path) -> io::Result<()>,
    sleep: &dyn Fn(Duration),
) -> io::Result<()> {
    let tmp = TempFile::write(path, bytes)?;
    tmp.commit_with(path, Some(bytes), rename, sleep)
}

/// A temp file written next to its target, not yet renamed over it. Writing it is the slow
/// part, so storage does it before taking the commit lock; dropping it without a commit removes
/// it.
pub(crate) struct TempFile {
    path: Option<PathBuf>,
}

impl TempFile {
    /// Creates missing parent folders and writes `bytes` to a fresh temp file, flushed to the
    /// disk before it is renamed over the target (review 1.0 m3: after a power loss the target
    /// holds the old or the new content, never a torn or zero-filled file).
    pub(crate) fn write(target: &Path, bytes: &[u8]) -> io::Result<TempFile> {
        use std::io::Write as _;
        if let Some(parent) = target.parent() {
            fs::create_dir_all(parent)?;
        }
        let path = temp_path(target);
        let tmp = TempFile { path: Some(path) };
        let mut file = fs::File::create(tmp.path.as_ref().unwrap())?;
        file.write_all(bytes)?;
        file.sync_all()?;
        Ok(tmp)
    }

    /// Renames the temp file over `target`, with retries. `fallback`: the bytes to write in place
    /// when the rename keeps failing (plain files only); `None` returns the error instead (an
    /// encrypted file torn by an in-place write would read as tampered on every PC, review 1.0
    /// m3). Nothing retries after that error, so without a fallback the rename is tried for
    /// longer ([`RENAME_ATTEMPTS_NO_FALLBACK`]).
    pub(crate) fn commit(self, target: &Path, fallback: Option<&[u8]>) -> io::Result<()> {
        self.commit_with(
            target,
            fallback,
            &|from, to| fs::rename(from, to),
            &std::thread::sleep,
        )
    }

    fn commit_with(
        mut self,
        target: &Path,
        fallback: Option<&[u8]>,
        rename: &dyn Fn(&Path, &Path) -> io::Result<()>,
        sleep: &dyn Fn(Duration),
    ) -> io::Result<()> {
        let tmp = self.path.take().expect("temp file committed twice");
        rename_or_write(&tmp, target, fallback, rename, sleep)
    }
}

impl Drop for TempFile {
    fn drop(&mut self) {
        if let Some(path) = self.path.take() {
            let _ = fs::remove_file(path);
        }
    }
}

fn rename_or_write(
    tmp: &Path,
    path: &Path,
    fallback: Option<&[u8]>,
    rename: &dyn Fn(&Path, &Path) -> io::Result<()>,
    sleep: &dyn Fn(Duration),
) -> io::Result<()> {
    // OneDrive or a virus scanner can briefly hold the target open; retry the rename.
    let attempts = if fallback.is_some() {
        RENAME_ATTEMPTS
    } else {
        RENAME_ATTEMPTS_NO_FALLBACK
    };
    let mut attempt = 0;
    loop {
        match rename(tmp, path) {
            Ok(()) => return Ok(()),
            Err(e) if attempt + 1 < attempts && is_sharing_error(&e) => {
                attempt += 1;
                sleep(Duration::from_millis(30 * u64::from(attempt)));
            }
            Err(e) => {
                let _ = fs::remove_file(tmp);
                // Last resort (S04, S05), plain files only: a direct write is better than losing
                // the change. A crash here can leave a partial file; readers then refuse it (S24).
                return match fallback {
                    Some(bytes) => fs::write(path, bytes),
                    None => Err(e),
                };
            }
        }
    }
}

/// The one reader for files in the shared data folder (review 1.0 M13): capped at
/// [`MAX_READ_BYTES`], and a sharing error (OneDrive, a virus scanner or a colleague's sync
/// replacing the file at that moment) is retried with the rename backoff (review 4a m6); after
/// the last attempt, or on any other error, the error is returned.
pub(crate) fn read_retrying(path: &Path) -> io::Result<Vec<u8>> {
    read_retrying_capped(path, MAX_READ_BYTES)
}

/// [`read_retrying`] with a smaller cap (a key file is a few hundred bytes).
pub(crate) fn read_retrying_capped(path: &Path, cap: u64) -> io::Result<Vec<u8>> {
    read_retrying_with(path, &|p| read_capped(p, cap), &std::thread::sleep)
}

/// [`read_retrying`] as text; invalid UTF-8 is replaced, as Node's `'utf8'` decoding does.
pub(crate) fn read_text_retrying(path: &Path) -> io::Result<String> {
    read_retrying(path).map(|b| String::from_utf8_lossy(&b).into_owned())
}

/// The largest file the storage reads (security review m3): the vault's plain limit and room
/// for its header. Nothing Maatwerk writes comes near it (images 25 MiB, photos 5 MiB); a
/// planted multi-GB file is refused instead of read into memory on every PC.
pub(crate) const MAX_READ_BYTES: u64 = crate::vault::MAX_PLAIN_BYTES as u64 + 1024 * 1024;

/// The file's bytes, or `InvalidData` when it holds more than `cap` (also when it grows while
/// being read: at most `cap + 1` bytes are read).
pub(crate) fn read_capped(path: &Path, cap: u64) -> io::Result<Vec<u8>> {
    let file = fs::File::open(path)?;
    let hint = file.metadata().map_or(0, |m| m.len());
    if hint > cap {
        return Err(too_large(cap));
    }
    read_all_capped(file, cap, hint)
}

/// Everything `reader` gives, or `InvalidData` once it gives more than `cap` (a zip entry, whose
/// declared size a crafted archive can lie about, inflates at most `cap + 1` bytes).
pub(crate) fn read_all_capped(reader: impl io::Read, cap: u64, hint: u64) -> io::Result<Vec<u8>> {
    let mut bytes = Vec::with_capacity(usize::try_from(hint.min(cap)).unwrap_or(0));
    #[allow(
        clippy::disallowed_methods,
        reason = "the capped reader itself: at most cap + 1 bytes"
    )]
    io::Read::read_to_end(&mut reader.take(cap + 1), &mut bytes)?;
    if bytes.len() as u64 > cap {
        return Err(too_large(cap));
    }
    Ok(bytes)
}

/// Whether `err` is the refusal of [`read_capped`] (a file over its cap).
pub(crate) fn is_too_large(err: &io::Error) -> bool {
    err.kind() == io::ErrorKind::InvalidData && err.to_string().starts_with(TOO_LARGE)
}

const TOO_LARGE: &str = "het bestand is groter dan";

fn too_large(cap: u64) -> io::Error {
    let size = if cap >= 1024 * 1024 {
        format!("{} MiB", cap / (1024 * 1024))
    } else if cap >= 1024 {
        format!("{} KiB", cap / 1024)
    } else {
        format!("{cap} bytes")
    };
    io::Error::new(io::ErrorKind::InvalidData, format!("{TOO_LARGE} {size}"))
}

/// Removes a file; a sharing error (OneDrive holding it for a moment) is retried with the rename
/// backoff, like reads and renames (review 1.0 n7). A missing file is an error for the caller.
pub(crate) fn remove_retrying(path: &Path) -> io::Result<()> {
    remove_retrying_with(path, &|p| fs::remove_file(p), &std::thread::sleep)
}

fn remove_retrying_with(
    path: &Path,
    remove: &dyn Fn(&Path) -> io::Result<()>,
    sleep: &dyn Fn(Duration),
) -> io::Result<()> {
    read_retrying_with(path, &|p| remove(p).map(|()| vec![]), sleep).map(drop)
}

/// [`read_retrying`] with the read and sleep injected, for failure tests.
pub(crate) fn read_retrying_with(
    path: &Path,
    read: &dyn Fn(&Path) -> io::Result<Vec<u8>>,
    sleep: &dyn Fn(Duration),
) -> io::Result<Vec<u8>> {
    let mut attempt = 0;
    loop {
        match read(path) {
            Err(e) if attempt + 1 < RENAME_ATTEMPTS && is_sharing_error(&e) => {
                attempt += 1;
                sleep(Duration::from_millis(30 * u64::from(attempt)));
            }
            result => return result,
        }
    }
}

/// `<target>.<pid>-<n>.tmp` in the target's folder (S06: same folder; a counter added because
/// the port writes from several threads).
fn temp_path(path: &Path) -> PathBuf {
    let n = TEMP_COUNTER.fetch_add(1, Ordering::Relaxed);
    let mut name = path.file_name().unwrap_or_default().to_os_string();
    name.push(format!(".{}-{n}.tmp", std::process::id()));
    path.with_file_name(name)
}

/// Whether `name` is a temp file name of [`temp_path`] (`<target>.<pid>-<n>.tmp`): never a
/// real file, also not in a plain folder (review 1.0 m35).
pub(crate) fn is_temp_name(name: &str) -> bool {
    let Some(rest) = name.strip_suffix(".tmp") else {
        return false;
    };
    let Some((target, tag)) = rest.rsplit_once('.') else {
        return false;
    };
    let digits = |s: &str| !s.is_empty() && s.bytes().all(|b| b.is_ascii_digit());
    !target.is_empty()
        && tag
            .split_once('-')
            .is_some_and(|(pid, n)| digits(pid) && digits(n))
}

/// `EPERM`, `EBUSY`, `EACCES`, and on Windows access denied, sharing and lock violations.
fn is_sharing_error(e: &io::Error) -> bool {
    if matches!(
        e.kind(),
        io::ErrorKind::PermissionDenied | io::ErrorKind::ResourceBusy
    ) {
        return true;
    }
    let code = e.raw_os_error();
    if cfg!(windows) {
        matches!(code, Some(5 | 32 | 33))
    } else {
        matches!(code, Some(1 | 13 | 16))
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::cell::{Cell, RefCell};

    #[test]
    fn security_m3_a_file_over_the_cap_is_not_read() {
        let dir = tempfile::tempdir().unwrap();
        let path = dir.path().join("groot.json");
        fs::write(&path, vec![b'x'; 11]).unwrap();
        assert_eq!(read_capped(&path, 11).unwrap().len(), 11);
        let err = read_capped(&path, 10).unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::InvalidData);
        assert!(err.to_string().contains("groter dan"), "{err}");
        assert!(MAX_READ_BYTES > crate::vault::MAX_PLAIN_BYTES as u64);
        assert!(is_too_large(&err));
        assert!(!is_too_large(&io::Error::from(io::ErrorKind::InvalidData)));
    }

    /// Review 1.0 M13: a reader that never ends (a crafted zip entry) gives at most `cap + 1`
    /// bytes before the refusal.
    #[test]
    fn an_endless_reader_is_cut_at_the_cap() {
        let err = read_all_capped(io::repeat(7), 1000, u64::MAX).unwrap_err();
        assert!(is_too_large(&err), "{err}");
        assert_eq!(
            read_all_capped(&[1u8, 2, 3][..], 3, 0).unwrap(),
            vec![1, 2, 3]
        );
    }

    /// Review 1.0 M13 (02 m2): `config.json` goes through the capped reader too.
    #[test]
    fn check_folder_refuses_an_oversized_config_json() {
        let dir = tempfile::tempdir().unwrap();
        fs::File::create(dir.path().join("config.json"))
            .unwrap()
            .set_len(MAX_READ_BYTES + 1)
            .unwrap();
        let err = super::super::check_folder(dir.path()).unwrap_err();
        assert!(err.to_string().contains("groter dan"), "{err}");
    }

    fn names_in(dir: &Path) -> Vec<String> {
        let mut v: Vec<String> = fs::read_dir(dir)
            .unwrap()
            .map(|e| e.unwrap().file_name().into_string().unwrap())
            .collect();
        v.sort();
        v
    }

    #[test]
    fn s01_s02_writes_content_creates_parents_leaves_no_temp() {
        let tmp = tempfile::tempdir().unwrap();
        let target = tmp.path().join("a/b/c.json");
        write_atomic(&target, b"{}").unwrap();
        write_atomic(&target, b"[1]").unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"[1]");
        assert_eq!(names_in(&tmp.path().join("a/b")), vec!["c.json"]);
    }

    /// Review 4a m6: a read that hits a file being replaced (a sharing error on Windows) is
    /// retried with the rename backoff; other errors and a missing file are not.
    #[test]
    fn reads_retry_sharing_errors_only() {
        let calls = Cell::new(0);
        let sleeps = RefCell::new(vec![]);
        let read = |_: &Path| {
            calls.set(calls.get() + 1);
            if calls.get() < 3 {
                Err(io::Error::from(io::ErrorKind::PermissionDenied))
            } else {
                Ok(b"ok".to_vec())
            }
        };
        let sleep = |d: Duration| sleeps.borrow_mut().push(d.as_millis());
        assert_eq!(
            read_retrying_with(Path::new("x"), &read, &sleep).unwrap(),
            b"ok"
        );
        assert_eq!(*sleeps.borrow(), vec![30, 60]);

        let calls = Cell::new(0);
        let missing = |_: &Path| {
            calls.set(calls.get() + 1);
            Err(io::Error::from(io::ErrorKind::NotFound))
        };
        let err =
            read_retrying_with(Path::new("x"), &missing, &|_| panic!("no sleep")).unwrap_err();
        assert_eq!((err.kind(), calls.get()), (io::ErrorKind::NotFound, 1));

        let calls = Cell::new(0);
        let held = |_: &Path| {
            calls.set(calls.get() + 1);
            Err(io::Error::from(io::ErrorKind::PermissionDenied))
        };
        let err = read_retrying_with(Path::new("x"), &held, &|_| {}).unwrap_err();
        assert_eq!(err.kind(), io::ErrorKind::PermissionDenied);
        assert_eq!(calls.get(), RENAME_ATTEMPTS);
    }

    /// Review 1.0 n7: a delete retries a sharing error like a read; other errors at once.
    #[test]
    fn removes_retry_sharing_errors_only() {
        let calls = Cell::new(0);
        let sleeps = RefCell::new(vec![]);
        let remove = |_: &Path| {
            calls.set(calls.get() + 1);
            if calls.get() < 3 {
                Err(io::Error::from_raw_os_error(if cfg!(windows) {
                    32
                } else {
                    16
                }))
            } else {
                Ok(())
            }
        };
        remove_retrying_with(Path::new("x"), &remove, &|d| {
            sleeps.borrow_mut().push(d.as_millis())
        })
        .unwrap();
        assert_eq!((calls.get(), sleeps.borrow().clone()), (3, vec![30, 60]));

        let calls = Cell::new(0);
        let missing = |_: &Path| {
            calls.set(calls.get() + 1);
            Err(io::Error::from(io::ErrorKind::NotFound))
        };
        let err =
            remove_retrying_with(Path::new("x"), &missing, &|_| panic!("no sleep")).unwrap_err();
        assert_eq!((err.kind(), calls.get()), (io::ErrorKind::NotFound, 1));
    }

    #[test]
    fn s03_retries_sharing_errors_with_backoff() {
        let tmp = tempfile::tempdir().unwrap();
        let target = tmp.path().join("x.json");
        let calls = Cell::new(0);
        let sleeps = RefCell::new(vec![]);
        let rename = |a: &Path, b: &Path| {
            calls.set(calls.get() + 1);
            if calls.get() <= 3 {
                Err(io::Error::from(io::ErrorKind::PermissionDenied))
            } else {
                fs::rename(a, b)
            }
        };
        write_atomic_with(&target, b"ok", &rename, &|d| {
            sleeps.borrow_mut().push(d.as_millis())
        })
        .unwrap();
        assert_eq!(calls.get(), 4);
        assert_eq!(*sleeps.borrow(), vec![30, 60, 90]);
        assert_eq!(fs::read(&target).unwrap(), b"ok");
        assert_eq!(names_in(tmp.path()), vec!["x.json"]);
    }

    #[test]
    fn s04_after_six_failed_renames_removes_temp_and_writes_directly() {
        let tmp = tempfile::tempdir().unwrap();
        let target = tmp.path().join("x.json");
        let calls = Cell::new(0);
        let sleeps = RefCell::new(vec![]);
        let rename = |_: &Path, _: &Path| {
            calls.set(calls.get() + 1);
            Err(io::Error::from_raw_os_error(if cfg!(windows) {
                32
            } else {
                16
            }))
        };
        write_atomic_with(&target, b"direct", &rename, &|d| {
            sleeps.borrow_mut().push(d.as_millis())
        })
        .unwrap();
        assert_eq!(calls.get(), 6);
        assert_eq!(*sleeps.borrow(), vec![30, 60, 90, 120, 150]);
        assert_eq!(fs::read(&target).unwrap(), b"direct");
        assert_eq!(names_in(tmp.path()), vec!["x.json"]);
    }

    #[test]
    fn s05_other_rename_errors_write_directly_at_once() {
        let tmp = tempfile::tempdir().unwrap();
        let target = tmp.path().join("x.json");
        let calls = Cell::new(0);
        let rename = |_: &Path, _: &Path| {
            calls.set(calls.get() + 1);
            Err(io::Error::other("cross-device"))
        };
        write_atomic_with(&target, b"d", &rename, &|_| panic!("no sleep expected")).unwrap();
        assert_eq!(calls.get(), 1);
        assert_eq!(fs::read(&target).unwrap(), b"d");
        assert_eq!(names_in(tmp.path()), vec!["x.json"]);
    }

    /// Review 1.0 m3: an encrypted file is never written in place; the rename's error is
    /// returned, the target keeps its content and no temp file is left.
    #[test]
    fn without_a_fallback_a_failed_rename_is_an_error_and_writes_nothing() {
        let tmp = tempfile::tempdir().unwrap();
        let target = tmp.path().join("x.mwk");
        fs::write(&target, b"old").unwrap();
        let calls = Cell::new(0);
        let rename = |_: &Path, _: &Path| {
            calls.set(calls.get() + 1);
            Err(io::Error::from_raw_os_error(if cfg!(windows) {
                32
            } else {
                16
            }))
        };
        let err = TempFile::write(&target, b"new")
            .unwrap()
            .commit_with(&target, None, &rename, &|_| {})
            .unwrap_err();
        assert!(is_sharing_error(&err), "{err}");
        assert_eq!(calls.get(), RENAME_ATTEMPTS_NO_FALLBACK);
        assert_eq!(fs::read(&target).unwrap(), b"old");
        assert_eq!(names_in(tmp.path()), vec!["x.mwk"]);

        let other = |_: &Path, _: &Path| Err(io::Error::other("cross-device"));
        TempFile::write(&target, b"new")
            .unwrap()
            .commit_with(&target, None, &other, &|_| panic!("no sleep expected"))
            .unwrap_err();
        assert_eq!(fs::read(&target).unwrap(), b"old");
        assert_eq!(names_in(tmp.path()), vec!["x.mwk"]);
    }

    /// Ultrareview 1.0 (1): without the in-place write nothing else saves the change, so the
    /// rename is retried for about 3 s: a file held for longer than 0,45 s is still replaced.
    #[test]
    fn without_a_fallback_the_rename_is_retried_for_about_three_seconds() {
        let tmp = tempfile::tempdir().unwrap();
        let target = tmp.path().join("x.mwk");
        fs::write(&target, b"old").unwrap();
        let waited = Cell::new(0);
        let sleep = |d: Duration| waited.set(waited.get() + d.as_millis());
        let held_for = |ms: u128| {
            let waited = &waited;
            move |from: &Path, to: &Path| {
                if waited.get() < ms {
                    Err(io::Error::from(io::ErrorKind::PermissionDenied))
                } else {
                    fs::rename(from, to)
                }
            }
        };
        TempFile::write(&target, b"new")
            .unwrap()
            .commit_with(&target, None, &held_for(2500), &sleep)
            .unwrap();
        assert_eq!(fs::read(&target).unwrap(), b"new");

        waited.set(0);
        TempFile::write(&target, b"newer")
            .unwrap()
            .commit_with(&target, None, &held_for(u128::MAX), &sleep)
            .unwrap_err();
        assert!((2800..=3500).contains(&waited.get()), "{}", waited.get());
        assert_eq!(fs::read(&target).unwrap(), b"new");
    }

    #[test]
    fn s06_temp_file_sits_next_to_the_target() {
        let tmp = tempfile::tempdir().unwrap();
        let target = tmp.path().join("sub/x.json");
        let seen = RefCell::new(None);
        let rename = |a: &Path, b: &Path| {
            *seen.borrow_mut() = Some(a.to_path_buf());
            fs::rename(a, b)
        };
        write_atomic_with(&target, b"1", &rename, &|_| {}).unwrap();
        let tmp_path = seen.into_inner().unwrap();
        assert_eq!(tmp_path.parent(), target.parent());
        let name = tmp_path.file_name().unwrap().to_str().unwrap().to_owned();
        assert!(
            name.starts_with(&format!("x.json.{}-", std::process::id())),
            "{name}"
        );
        assert!(name.ends_with(".tmp"));
        assert!(is_temp_name(&name), "{name}");
    }

    #[test]
    fn temp_names_are_recognised() {
        assert!(is_temp_name("main.typ.4242-7.tmp"));
        assert!(is_temp_name("x.4242-0.tmp"));
        for name in [
            "main.typ",
            "notes.tmp",
            "a.42.tmp",
            "a.-1.tmp",
            "a.1-.tmp",
            ".1-2.tmp",
        ] {
            assert!(!is_temp_name(name), "{name}");
        }
    }
}
