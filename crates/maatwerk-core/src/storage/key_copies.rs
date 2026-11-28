// SPDX-License-Identifier: AGPL-3.0-or-later

//! The copies of `sleutels.json` and "Sleutel herstellen" (layout report section 5 and Q5,
//! ADR-0012). Besides `snapshots/sleutels.json` and the copy in every snapshot zip, each PC keeps
//! the key file of every school it opened in a local cache (`<cache>/<schoolId>.json`). When the
//! shared `sleutels.json` is missing or does not open, the app never makes a new key (that would
//! orphan every file): it offers to put back a copy that opens with this build's KEK **and**
//! opens the folder's files.

use std::fs;
use std::io::Read as _;
use std::path::{Path, PathBuf};

use super::atomic::write_atomic;
use super::codec::{Codec, Entry, is_vault_name};
use crate::error::{Error, Result};
use crate::paths::RelPath;
use crate::vault::{KEY_FILE, Kek, KeyFile, Vault};

/// A key file copy that fits the folder.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct KeyCopy {
    /// Where it was found, in Dutch for the start screen ("de reservekopie in snapshots", ...).
    pub source: String,
    bytes: Vec<u8>,
}

/// Keeps this PC's copy of the folder's key file: `<cache>/<schoolId>.json`, written when it
/// differs. A key file that does not open with this build's KEK is not cached.
pub fn cache_key_file(root: &Path, cache: &Path) -> Result<()> {
    let Ok(bytes) = fs::read(root.join(KEY_FILE)) else {
        return Ok(());
    };
    let Some(file) = opens(&bytes, &Kek::builtin()) else {
        return Ok(());
    };
    let Some(name) = cache_name(&file.school_id) else {
        return Ok(());
    };
    let target = cache.join(name);
    if fs::read(&target).is_ok_and(|old| old == bytes) {
        return Ok(());
    }
    write_atomic(&target, &bytes).map_err(|e| Error::io(KEY_FILE, e))
}

/// The copy "Sleutel herstellen" would put back, when the folder's `sleutels.json` is missing or
/// does not open; `None` when it opens or no copy fits.
pub fn key_file_copy(root: &Path, cache: &Path) -> Option<KeyCopy> {
    let kek = Kek::builtin();
    if fs::read(root.join(KEY_FILE)).is_ok_and(|b| opens(&b, &kek).is_some()) {
        return None;
    }
    let sample = sample_file(root);
    candidates(root, cache)
        .into_iter()
        .find(|c| opens(&c.bytes, &kek).is_some_and(|f| fits(&f, &kek, sample.as_ref())))
}

/// "Sleutel herstellen": writes the copy back as `sleutels.json` (and as `snapshots/sleutels.json`
/// when that one is missing or does not open). Refused while the folder's key file opens.
/// Returns where the copy came from.
pub fn restore_key_file(root: &Path, cache: &Path) -> Result<String> {
    let copy = key_file_copy(root, cache).ok_or_else(|| Error::KeyFile {
        message: "no copy of the key file fits this folder (or the key file opens)".into(),
    })?;
    let kek = Kek::builtin();
    let second = root.join("snapshots").join(KEY_FILE);
    if !fs::read(&second).is_ok_and(|b| opens(&b, &kek).is_some()) {
        write_atomic(&second, &copy.bytes).map_err(|e| Error::io("snapshots", e))?;
    }
    write_atomic(&root.join(KEY_FILE), &copy.bytes).map_err(|e| Error::io(KEY_FILE, e))?;
    tracing::info!("key file restored from {}", copy.source);
    Ok(copy.source)
}

/// The copies to try, best first: the second copy, this PC's cache, the snapshot zips (newest
/// first).
fn candidates(root: &Path, cache: &Path) -> Vec<KeyCopy> {
    let mut out = vec![];
    if let Ok(bytes) = fs::read(root.join("snapshots").join(KEY_FILE)) {
        out.push(KeyCopy {
            source: "de reservekopie in snapshots".into(),
            bytes,
        });
    }
    let mut cached: Vec<PathBuf> = fs::read_dir(cache)
        .into_iter()
        .flatten()
        .flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().is_some_and(|e| e == "json"))
        .collect();
    cached.sort();
    for path in cached {
        if let Ok(bytes) = fs::read(&path) {
            out.push(KeyCopy {
                source: "de kopie op deze computer".into(),
                bytes,
            });
        }
    }
    let mut zips: Vec<(String, PathBuf)> = fs::read_dir(root.join("snapshots"))
        .into_iter()
        .flatten()
        .flatten()
        .filter_map(|e| Some((e.file_name().into_string().ok()?, e.path())))
        .filter(|(name, _)| name.ends_with(".zip"))
        .collect();
    zips.sort_by(|a, b| b.0.cmp(&a.0));
    for (name, path) in zips {
        if let Some(bytes) = zip_key_file(&path) {
            let stem = name.trim_end_matches(".zip");
            out.push(KeyCopy {
                source: format!("de snapshot van {stem}"),
                bytes,
            });
        }
    }
    out
}

fn zip_key_file(path: &Path) -> Option<Vec<u8>> {
    let mut zip = zip::ZipArchive::new(fs::File::open(path).ok()?).ok()?;
    let mut entry = zip.by_name(KEY_FILE).ok()?;
    // A key file is small; a bigger entry is not one.
    if entry.size() > 64 * 1024 {
        return None;
    }
    let mut bytes = vec![];
    entry.read_to_end(&mut bytes).ok()?;
    Some(bytes)
}

fn opens(bytes: &[u8], kek: &Kek) -> Option<KeyFile> {
    let file: KeyFile = serde_json::from_slice(bytes).ok()?;
    file.open(kek).ok()?;
    Some(file)
}

/// Whether the key opens the sample file (any key fits a folder without encrypted files).
fn fits(file: &KeyFile, kek: &Kek, sample: Option<&(String, PathBuf)>) -> bool {
    let Some((physical, path)) = sample else {
        return true;
    };
    let Ok(keys) = file.open(kek) else {
        return false;
    };
    let codec = Codec::encrypted(Vault::new(&keys));
    let (parent, name) = physical.rsplit_once('/').unwrap_or(("", physical));
    let Entry::File(logical) = codec.entry(parent, name) else {
        return false;
    };
    let logical = if parent.is_empty() {
        logical
    } else {
        format!("{parent}/{logical}")
    };
    let (Ok(rel), Ok(bytes)) = (RelPath::parse(&logical), fs::read(path)) else {
        return false;
    };
    codec.open(&rel, bytes).is_ok()
}

/// One encrypted file of the folder (the first in `gebruikers/`, else in the root), with its
/// physical path relative to the root.
fn sample_file(root: &Path) -> Option<(String, PathBuf)> {
    for dir in ["gebruikers", ""] {
        let mut names: Vec<String> = fs::read_dir(root.join(dir))
            .into_iter()
            .flatten()
            .flatten()
            .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
            .filter_map(|e| e.file_name().into_string().ok())
            .filter(|n| is_vault_name(n) && !n.contains('-'))
            .collect();
        names.sort();
        if let Some(name) = names.into_iter().next() {
            let physical = if dir.is_empty() {
                name.clone()
            } else {
                format!("{dir}/{name}")
            };
            return Some((physical, root.join(dir).join(name)));
        }
    }
    None
}

/// `<schoolId>.json` when the id is a plain UUID-like name (it comes from a shared file).
fn cache_name(school_id: &str) -> Option<String> {
    let ok = !school_id.is_empty()
        && school_id.len() <= 64
        && school_id
            .bytes()
            .all(|b| b.is_ascii_hexdigit() || b == b'-');
    ok.then(|| format!("{school_id}.json"))
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::storage::{Expect, Storage, init_encrypted};

    fn folder(tmp: &Path, name: &str) -> PathBuf {
        let root = tmp.join(name);
        fs::create_dir_all(&root).unwrap();
        init_encrypted(&root).unwrap();
        let s = Storage::open_with_lock_dir(&root, &tmp.join("locks")).unwrap();
        s.write_json(
            &RelPath::parse("gebruikers/gebr-1.json").unwrap(),
            &serde_json::json!({ "id": "gebr-1" }),
            Expect::Any,
        )
        .unwrap();
        root
    }

    #[test]
    fn a_lost_key_file_is_put_back_from_a_copy_that_fits() {
        let tmp = tempfile::tempdir().unwrap();
        let cache = tmp.path().join("cache");
        let root = folder(tmp.path(), "a");
        let original = fs::read(root.join(KEY_FILE)).unwrap();
        cache_key_file(&root, &cache).unwrap();
        assert_eq!(fs::read_dir(&cache).unwrap().count(), 1);
        assert_eq!(key_file_copy(&root, &cache), None, "the key file opens");
        assert!(restore_key_file(&root, &cache).is_err());

        // Lost: the second copy in snapshots/ comes first.
        fs::remove_file(root.join(KEY_FILE)).unwrap();
        let copy = key_file_copy(&root, &cache).unwrap();
        assert_eq!(copy.source, "de reservekopie in snapshots");
        // Both gone: this PC's cache; the second copy is written back too.
        fs::remove_file(root.join("snapshots").join(KEY_FILE)).unwrap();
        fs::write(root.join(KEY_FILE), b"{ half synced").unwrap();
        assert_eq!(
            restore_key_file(&root, &cache).unwrap(),
            "de kopie op deze computer"
        );
        assert_eq!(fs::read(root.join(KEY_FILE)).unwrap(), original);
        assert_eq!(
            fs::read(root.join("snapshots").join(KEY_FILE)).unwrap(),
            original
        );
        let s = Storage::open_with_lock_dir(&root, &tmp.path().join("locks")).unwrap();
        assert!(
            s.read_json(&RelPath::parse("gebruikers/gebr-1.json").unwrap())
                .unwrap()
                .is_some()
        );
    }

    #[test]
    fn another_schools_key_never_fits() {
        let tmp = tempfile::tempdir().unwrap();
        let cache = tmp.path().join("cache");
        let other = folder(tmp.path(), "other");
        cache_key_file(&other, &cache).unwrap();
        let root = folder(tmp.path(), "a");
        fs::remove_file(root.join(KEY_FILE)).unwrap();
        fs::remove_file(root.join("snapshots").join(KEY_FILE)).unwrap();
        // Only the other school's key is around (cache and a planted second copy).
        fs::copy(other.join(KEY_FILE), root.join("snapshots").join(KEY_FILE)).unwrap();
        assert_eq!(key_file_copy(&root, &cache), None);
        assert!(restore_key_file(&root, &cache).is_err());
        assert!(!root.join(KEY_FILE).exists(), "nothing written");
    }

    #[test]
    fn a_snapshot_zip_holds_a_copy() {
        let tmp = tempfile::tempdir().unwrap();
        let cache = tmp.path().join("cache");
        let root = folder(tmp.path(), "a");
        let s = Storage::open_with_lock_dir(&root, &tmp.path().join("locks")).unwrap();
        let at = time::macros::datetime!(2026-11-29 08:15);
        crate::snapshots::write_zip_of(&root, s.codec(), at).unwrap();
        drop(s);
        fs::remove_file(root.join(KEY_FILE)).unwrap();
        fs::remove_file(root.join("snapshots").join(KEY_FILE)).unwrap();
        let copy = key_file_copy(&root, &cache).unwrap();
        assert!(
            copy.source.starts_with("de snapshot van 2026-11-29"),
            "{copy:?}"
        );
    }

    #[test]
    fn cache_names_come_only_from_plain_ids() {
        assert_eq!(cache_name("ab-12").as_deref(), Some("ab-12.json"));
        for bad in ["", "../x", "a/b", "C:x", &"a".repeat(65)] {
            assert_eq!(cache_name(bad), None, "{bad}");
        }
    }
}
