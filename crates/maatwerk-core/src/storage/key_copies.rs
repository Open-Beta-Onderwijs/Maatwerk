// SPDX-License-Identifier: AGPL-3.0-or-later

//! The copies of `sleutels.json` and "Sleutel herstellen" (layout report section 5 and Q5,
//! ADR-0012). Besides `snapshots/sleutels.json` and the copy in every snapshot zip, each PC keeps
//! the key file of every school it opened in a local cache (`<cache>/<schoolId>.json`). When the
//! shared `sleutels.json` is missing or does not open, the app never makes a new key (that would
//! orphan every file): it offers to put back a copy that opens with this build's KEK **and**
//! opens the folder's files.

use std::fs;
use std::path::{Path, PathBuf};

use super::atomic::{read_all_capped, read_retrying_capped, write_atomic};
use super::codec::{Codec, Entry, is_vault_name};
use crate::error::{Error, Result};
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
    let Ok(bytes) = read_key(root.join(KEY_FILE)) else {
        return Ok(());
    };
    let Some(file) = opens(&bytes, &Kek::builtin()) else {
        return Ok(());
    };
    let Some(name) = cache_name(&file.school_id) else {
        return Ok(());
    };
    let target = cache.join(name);
    if read_key(&target).is_ok_and(|old| old == bytes) {
        return Ok(());
    }
    write_atomic(&target, &bytes).map_err(|e| Error::io(KEY_FILE, e))
}

/// The copy "Sleutel herstellen" would put back, when the folder's `sleutels.json` is missing or
/// does not open; `None` when it opens or no copy fits. A copy fits only when it decodes the
/// folder's names ([`Fit::Yes`]): a folder whose `gebruikers/` and root hold no encrypted name
/// yet (not synced, review 1.0 m2) gets no copy, so no other school's cached key is put back.
pub fn key_file_copy(root: &Path, cache: &Path) -> Option<KeyCopy> {
    let kek = Kek::builtin();
    if read_key(root.join(KEY_FILE))
        .is_ok_and(|b| opens(&b, &kek).is_some_and(|f| fits(&f, &kek, root) != Fit::No))
    {
        return None;
    }
    let good = |bytes: &[u8]| opens(bytes, &kek).is_some_and(|f| fits(&f, &kek, root) == Fit::Yes);
    candidates(root, cache).into_iter().find(|c| good(&c.bytes))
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
    if !read_key(&second)
        .is_ok_and(|b| opens(&b, &kek).is_some_and(|f| fits(&f, &kek, root) == Fit::Yes))
    {
        write_atomic(&second, &copy.bytes).map_err(|e| Error::io("snapshots", e))?;
    }
    write_atomic(&root.join(KEY_FILE), &copy.bytes).map_err(|e| Error::io(KEY_FILE, e))?;
    tracing::info!("key file restored from {}", copy.source);
    Ok(copy.source)
}

/// The copies to try, best first: the second copy, this PC's cache (the entry named by the
/// folder's `schoolId` first, review 1.0 m2), the snapshot zips (newest first).
fn candidates(root: &Path, cache: &Path) -> Vec<KeyCopy> {
    let mut out = vec![];
    if let Ok(bytes) = read_key(root.join("snapshots").join(KEY_FILE)) {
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
    // The school ids the folder's own copies name (they need not open to name it).
    let mut named = vec![];
    for copy in [root.join(KEY_FILE), root.join("snapshots").join(KEY_FILE)] {
        if let Some(name) = read_key(copy).ok().and_then(|b| school_cache_name(&b)) {
            named.push(name);
        }
    }
    cached.sort_by_key(|p| {
        let name = p.file_name().and_then(|n| n.to_str()).unwrap_or_default();
        (!named.iter().any(|n| n == name), p.clone())
    });
    for path in cached {
        if let Ok(bytes) = read_key(&path) {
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
    let entry = zip.by_name(KEY_FILE).ok()?;
    // A key file is small; a bigger entry is not one (its declared size may lie: capped read).
    if entry.size() > KEY_FILE_CAP {
        return None;
    }
    read_all_capped(entry, KEY_FILE_CAP, 0).ok()
}

/// The largest key file read (review 1.0 M13): a key file is a few hundred bytes, one entry per
/// key; a bigger file is not one.
const KEY_FILE_CAP: u64 = 64 * 1024;

/// A key file or a copy of it, through the capped reader.
fn read_key(path: impl AsRef<Path>) -> std::io::Result<Vec<u8>> {
    read_retrying_capped(path.as_ref(), KEY_FILE_CAP)
}

/// `<schoolId>.json` of a key file's bytes, read without opening it.
fn school_cache_name(bytes: &[u8]) -> Option<String> {
    let file: KeyFile = serde_json::from_slice(bytes).ok()?;
    cache_name(&file.school_id)
}

fn opens(bytes: &[u8], kek: &Kek) -> Option<KeyFile> {
    let file: KeyFile = serde_json::from_slice(bytes).ok()?;
    file.open(kek).ok()?;
    Some(file)
}

/// Whether a key fits a folder ([`check_names`]).
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum Fit {
    /// Most of the folder's encrypted names decode.
    Yes,
    /// The folder has no encrypted names to check (new, or not synced yet).
    Unchecked,
    /// Most do not decode: another school's key, or a folder with names of two keys.
    No,
}

/// Whether the key file's keys fit the folder ([`check_names`]).
fn fits(file: &KeyFile, kek: &Kek, root: &Path) -> Fit {
    file.open(kek).map_or(Fit::No, |keys| {
        check_names(&Codec::encrypted(Vault::new(&keys)), root)
    })
}

/// Whether `codec` decodes the folder's encrypted names in `gebruikers/` and the root. AES-SIV
/// authenticates each name, so another school's key decodes none of them. Not "any one name
/// decodes" (review 1.0 M1): a new key seeded on a PC before the folder synced decodes its own
/// admin and nothing else, so a folder holding names of two keys fits the key that decodes
/// **more than half** of them, and no key when they are even. A name that does not decode under
/// the key that fits is a stray file (Gegevenscontrole reports it).
pub(crate) fn check_names(codec: &Codec, root: &Path) -> Fit {
    let (mut own, mut foreign) = (0usize, 0usize);
    for dir in ["gebruikers", ""] {
        for name in vault_names(&root.join(dir)) {
            match codec.entry(dir, &name) {
                Entry::Foreign => foreign += 1,
                _ => own += 1,
            }
        }
    }
    if own + foreign == 0 {
        Fit::Unchecked
    } else if own > foreign {
        if foreign > 0 {
            tracing::warn!(
                "{foreign} of {} encrypted names do not decode",
                own + foreign
            );
        }
        Fit::Yes
    } else {
        Fit::No
    }
}

/// Whether `codec` may open the folder: [`check_names`] is not [`Fit::No`] (a folder without
/// encrypted names opens with its key file).
pub(crate) fn names_fit(codec: &Codec, root: &Path) -> bool {
    check_names(codec, root) != Fit::No
}

/// Whether the folder holds encrypted names (in `gebruikers/` or the root).
pub(crate) fn has_vault_names(root: &Path) -> bool {
    ["gebruikers", ""]
        .iter()
        .any(|dir| !vault_names(&root.join(dir)).is_empty())
}

fn vault_names(dir: &Path) -> Vec<String> {
    fs::read_dir(dir)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_file()))
        .filter_map(|e| e.file_name().into_string().ok())
        .filter(|n| is_vault_name(n))
        .collect()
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
    use crate::paths::RelPath;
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
        let err = restore_key_file(&root, &cache).unwrap_err().to_string();
        assert!(err.contains("no copy of the key file fits"), "{err}");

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
        let err = restore_key_file(&root, &cache).unwrap_err().to_string();
        assert!(err.contains("no copy of the key file fits"), "{err}");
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

    /// The physical names in `gebruikers/`.
    fn user_names(root: &Path) -> Vec<String> {
        vault_names(&root.join("gebruikers"))
    }

    /// Review 1.0 M1: a folder holding names of two keys (a key seeded on a PC before the
    /// folder synced) does not fit a key because one name decodes; the key of most names fits.
    #[test]
    fn review_1_0_m1_a_folder_with_names_of_two_keys() {
        let tmp = tempfile::tempdir().unwrap();
        let root = folder(tmp.path(), "a");
        let second = RelPath::parse("gebruikers/gebr-2.json").unwrap();
        let s = Storage::open_with_lock_dir(&root, &tmp.path().join("locks")).unwrap();
        s.write_json(&second, &serde_json::json!({ "id": "gebr-2" }), Expect::Any)
            .unwrap();
        let second = s
            .data_dir()
            .resolve(&s.codec().physical(&second).unwrap())
            .unwrap();
        drop(s);
        let other = folder(tmp.path(), "b");
        let theirs = user_names(&other).pop().unwrap();
        fs::copy(
            other.join("gebruikers").join(&theirs),
            root.join("gebruikers").join(&theirs),
        )
        .unwrap();
        let ours = Codec::from_key_file(&root).unwrap();
        let foreign = Codec::from_key_file(&other).unwrap();

        // Two names of the folder's key, one of another: the folder's key fits.
        assert_eq!(check_names(&ours, &root), Fit::Yes);
        assert_eq!(check_names(&foreign, &root), Fit::No);
        assert!(Codec::for_folder(&root).is_ok());

        // One name of each key: neither fits, the folder is refused.
        fs::remove_file(second).unwrap();
        assert_eq!(user_names(&root).len(), 2);
        assert_eq!(check_names(&ours, &root), Fit::No);
        assert_eq!(check_names(&foreign, &root), Fit::No);
        let err = Codec::for_folder(&root).unwrap_err();
        assert!(matches!(err, Error::KeyFile { .. }), "{err}");
    }

    /// Review 1.0 m2: with no name to check, no cached key is put back (it may be another
    /// school's), and the second copy is not overwritten.
    #[test]
    fn review_1_0_m2_no_restore_when_no_name_can_be_checked() {
        let tmp = tempfile::tempdir().unwrap();
        let cache = tmp.path().join("cache");
        let other = folder(tmp.path(), "other");
        cache_key_file(&other, &cache).unwrap();
        // A folder whose key files and users have not synced: only config.json is there.
        let root = folder(tmp.path(), "a");
        fs::remove_file(root.join(KEY_FILE)).unwrap();
        fs::remove_file(root.join("snapshots").join(KEY_FILE)).unwrap();
        fs::remove_dir_all(root.join("gebruikers")).unwrap();
        assert_eq!(key_file_copy(&root, &cache), None);
        let err = restore_key_file(&root, &cache).unwrap_err().to_string();
        assert!(err.contains("no copy of the key file fits"), "{err}");
        assert!(!root.join(KEY_FILE).exists(), "nothing written");
        assert!(!root.join("snapshots").join(KEY_FILE).exists());
    }

    /// Review 1.0 m2: the cached copy named by the folder's `schoolId` is tried first.
    #[test]
    fn review_1_0_m2_the_cache_entry_of_this_school_comes_first() {
        let tmp = tempfile::tempdir().unwrap();
        let cache = tmp.path().join("cache");
        let mut folders = vec![];
        for name in ["x", "y", "z"] {
            let dir = folder(tmp.path(), name);
            cache_key_file(&dir, &cache).unwrap();
            folders.push(dir);
        }
        for dir in &folders {
            let own = fs::read(dir.join(KEY_FILE)).unwrap();
            // Only the main key file names the school (it need not open).
            fs::remove_file(dir.join("snapshots").join(KEY_FILE)).unwrap();
            let first = candidates(dir, &cache).into_iter().next().unwrap();
            assert_eq!(first.bytes, own, "{}", dir.display());
        }
    }

    #[test]
    fn cache_names_come_only_from_plain_ids() {
        assert_eq!(cache_name("ab-12").as_deref(), Some("ab-12.json"));
        for bad in ["", "../x", "a/b", "C:x", &"a".repeat(65)] {
            assert_eq!(cache_name(bad), None, "{bad}");
        }
    }
}
