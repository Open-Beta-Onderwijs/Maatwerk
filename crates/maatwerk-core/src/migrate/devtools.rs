// SPDX-License-Identifier: AGPL-3.0-or-later

//! Developer tools for encrypted folders (ADR-0012 item 8): `maatwerk-cli decrypt` and
//! `encrypt`, with the KEK the developer passes (from `.env`), never the app's. Both write a new
//! folder and never change the source. Not shipped to schools.
//!
//! - [`decrypt_folder`]: a v4 folder to a plain v3 folder (`schema_version` 3), every file under
//!   its logical name. `sleutels.json`, the claim file and `snapshots/` are left out (the
//!   snapshots hold encrypted files). A file that does not open is reported and left out; a
//!   conflict copy gets its OneDrive suffix back before the extension; a foreign file is copied
//!   as it is and reported.
//! - [`encrypt_folder`]: a v3 folder copied (without `snapshots/`) and run through the same v3 ->
//!   v4 migration as the app, under the given KEK.

use std::fs;
use std::io;
use std::path::{Path, PathBuf};

use serde_json::{Map, Value};
use time::OffsetDateTime;

use super::v4::{self, CLAIM_FILE};
use super::{folder_version, walk_all};
use crate::error::{Error, Result};
use crate::integrity;
use crate::paths::RelPath;
use crate::storage::atomic::write_atomic;
use crate::storage::{Codec, ENCRYPTED_VERSION, Entry};
use crate::vault::{KEY_FILE, Kek};

/// What a tool did.
#[derive(Debug, Default, PartialEq, Eq)]
pub struct ToolReport {
    /// Files written to the output folder.
    pub files: usize,
    /// Things to look at (English, for the developer): files left out or copied as they are.
    pub notes: Vec<String>,
}

/// Writes the plain v3 copy of the encrypted folder `src` to `out` (missing or empty).
pub fn decrypt_folder(src: &Path, out: &Path, kek: &Kek) -> Result<ToolReport> {
    let version = folder_version(src)?;
    if version != ENCRYPTED_VERSION {
        return Err(invalid(format!(
            "{} is not an encrypted folder (schema_version {version}, not {ENCRYPTED_VERSION})",
            src.display()
        )));
    }
    check_out(out)?;
    let codec = Codec::from_key_file_with(src, kek)?;
    let mut report = ToolReport::default();
    for physical in walk_all(src).map_err(|e| Error::io(".", e))? {
        if physical == KEY_FILE
            || physical == CLAIM_FILE
            || physical.starts_with("snapshots/")
            || physical.ends_with(".tmp")
        {
            continue;
        }
        let (parent, name) = physical.rsplit_once('/').unwrap_or(("", &physical));
        let join = |n: &str| {
            if parent.is_empty() {
                n.to_owned()
            } else {
                format!("{parent}/{n}")
            }
        };
        let (logical, written_as) = match codec.entry(parent, name) {
            Entry::File(n) => (join(&n), join(&n)),
            Entry::Conflict { name: n, suffix } => {
                let copy = match n.rsplit_once('.') {
                    Some((stem, ext)) => format!("{stem}{suffix}.{ext}"),
                    None => format!("{n}{suffix}"),
                };
                (join(&n), join(&copy))
            }
            Entry::Foreign => {
                report.notes.push(format!(
                    "{physical}: not a Maatwerk file here, copied as it is"
                ));
                (physical.clone(), physical.clone())
            }
        };
        let bytes = fs::read(path_of(src, &physical)).map_err(|e| Error::io(&physical, e))?;
        // A decoded name (file or conflict copy) is sealed; a plain name is copied as it is.
        let plain = if logical != physical {
            match codec.open(&RelPath::parse(&logical)?, bytes) {
                Ok(plain) => plain,
                Err(Error::Tampered { reason, .. }) => {
                    report.notes.push(format!(
                        "{logical} ({physical}): does not open ({reason}), left out"
                    ));
                    continue;
                }
                Err(e) => return Err(e),
            }
        } else {
            bytes
        };
        let plain = if written_as == "config.json" {
            plain_config(&plain)
        } else {
            plain
        };
        write(out, &written_as, &plain)?;
        report.files += 1;
    }
    Ok(report)
}

/// Writes the encrypted copy of the plain v3 folder `src` to `out` (missing or empty): the app's
/// v3 -> v4 migration under `kek`. `who` names this PC in the claim; `now` names the snapshot.
pub fn encrypt_folder(
    src: &Path,
    out: &Path,
    kek: &Kek,
    who: &str,
    now: OffsetDateTime,
) -> Result<ToolReport> {
    let version = folder_version(src)?;
    if version != 3 {
        return Err(invalid(format!(
            "{} is not a plain v3 folder (schema_version {version}); migrate it first",
            src.display()
        )));
    }
    if src.join(KEY_FILE).exists() {
        return Err(invalid(format!(
            "{} has a {KEY_FILE}: a half-migrated folder, let the app finish it",
            src.display()
        )));
    }
    check_out(out)?;
    let mut files = 0;
    for rel in walk_all(src).map_err(|e| Error::io(".", e))? {
        if rel.starts_with("snapshots/") || rel == CLAIM_FILE {
            continue;
        }
        let bytes = fs::read(path_of(src, &rel)).map_err(|e| Error::io(&rel, e))?;
        write(out, &rel, &bytes)?;
        files += 1;
    }
    let survey = v4::run_with(out, who, now, kek)?;
    Ok(ToolReport {
        files,
        notes: survey.warnings,
    })
}

/// `config.json` with `schema_version` 3 (other fields kept), stamped as the app writes it.
fn plain_config(bytes: &[u8]) -> Vec<u8> {
    let mut config = match serde_json::from_slice(bytes) {
        Ok(Value::Object(map)) => map,
        _ => Map::new(),
    };
    config.remove("_meta");
    config.insert("schema_version".into(), 3.into());
    integrity::stamped_text(&Value::Object(config))
        .1
        .into_bytes()
}

pub(super) fn check_out(out: &Path) -> Result<()> {
    match fs::read_dir(out) {
        Ok(mut entries) => match entries.next() {
            Some(_) => Err(invalid(format!(
                "{} is not empty; give a new or empty folder",
                out.display()
            ))),
            None => Ok(()),
        },
        Err(e) if e.kind() == io::ErrorKind::NotFound => {
            fs::create_dir_all(out).map_err(|e| Error::io(out.display().to_string(), e))
        }
        Err(e) => Err(Error::io(out.display().to_string(), e)),
    }
}

fn write(root: &Path, rel: &str, bytes: &[u8]) -> Result<()> {
    write_atomic(&path_of(root, rel), bytes).map_err(|e| Error::io(rel, e))
}

fn path_of(root: &Path, rel: &str) -> PathBuf {
    let mut p = root.to_path_buf();
    p.extend(rel.split('/'));
    p
}

fn invalid(message: String) -> Error {
    Error::InvalidArgument { message }
}

#[cfg(test)]
mod tests {
    use std::collections::BTreeMap;

    use super::*;
    use crate::storage::Storage;

    fn fixture() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/migrate/v3/data")
    }

    fn now() -> OffsetDateTime {
        OffsetDateTime::from_unix_timestamp(1_795_772_000).unwrap()
    }

    fn tree(root: &Path) -> BTreeMap<String, Vec<u8>> {
        walk_all(root)
            .unwrap()
            .into_iter()
            .map(|rel| {
                let bytes = fs::read(path_of(root, &rel)).unwrap();
                (rel, bytes)
            })
            .collect()
    }

    /// Changed by the migration itself: the version marker and `minAppVersion`.
    fn comparable(mut t: BTreeMap<String, Vec<u8>>) -> BTreeMap<String, Vec<u8>> {
        t.retain(|rel, _| {
            rel != "config.json" && rel != "school.json" && !rel.starts_with("snapshots/")
        });
        t
    }

    #[test]
    fn encrypt_then_decrypt_gives_the_plain_folder_back() {
        let tmp = tempfile::tempdir().unwrap();
        let kek = Kek::from_bytes([7; 32]);
        let enc = tmp.path().join("enc");
        let dec = tmp.path().join("dec");
        let r = encrypt_folder(&fixture(), &enc, &kek, "PC-DEV", now()).unwrap();
        assert!(r.files > 10, "{r:?}");
        assert_eq!(folder_version(&enc).unwrap(), ENCRYPTED_VERSION);
        // Under another KEK than this build's: the app's codec cannot open it.
        assert!(matches!(
            Codec::for_folder(&enc),
            Err(Error::KeyFile { .. })
        ));
        assert!(
            !enc.join("school.json").exists(),
            "school.json is encrypted"
        );

        let r = decrypt_folder(&enc, &dec, &kek).unwrap();
        assert!(r.notes.is_empty(), "{r:?}");
        assert_eq!(comparable(tree(&dec)), comparable(tree(&fixture())));
        assert_eq!(folder_version(&dec).unwrap(), 3);
        assert!(!dec.join(KEY_FILE).exists() && !dec.join("snapshots").exists());
        // The plain copy opens as an ordinary v3 folder.
        let s = Storage::open_with_lock_dir(&dec, &tmp.path().join("locks")).unwrap();
        assert!(!s.codec().is_encrypted());
        assert!(
            s.read_json(&RelPath::parse("school.json").unwrap())
                .unwrap()
                .is_some()
        );
    }

    #[test]
    fn decrypt_reports_what_does_not_open_and_keeps_conflict_copies() {
        let tmp = tempfile::tempdir().unwrap();
        let kek = Kek::from_bytes([7; 32]);
        let enc = tmp.path().join("enc");
        encrypt_folder(&fixture(), &enc, &kek, "PC-DEV", now()).unwrap();
        let codec = Codec::from_key_file_with(&enc, &kek).unwrap();
        let school = codec
            .physical(&RelPath::parse("school.json").unwrap())
            .unwrap();
        let stem = school.as_str().strip_suffix(".mwk").unwrap();
        // An OneDrive conflict copy (same bytes, AD of the original) and a changed file.
        fs::copy(
            enc.join(school.as_str()),
            enc.join(format!("{stem}-PC-2.mwk")),
        )
        .unwrap();
        let users = walk_all(&enc.join("gebruikers")).unwrap();
        let victim = enc.join("gebruikers").join(&users[0]);
        let mut bytes = fs::read(&victim).unwrap();
        bytes[30] ^= 1;
        fs::write(&victim, bytes).unwrap();
        fs::write(enc.join("gebruikers/los.json"), b"{}").unwrap();

        let dec = tmp.path().join("dec");
        let r = decrypt_folder(&enc, &dec, &kek).unwrap();
        assert_eq!(r.notes.len(), 2, "{r:?}");
        assert!(r.notes.iter().any(|n| n.contains("does not open")), "{r:?}");
        assert!(
            r.notes.iter().any(|n| n.starts_with("gebruikers/los.json")),
            "{r:?}"
        );
        assert_eq!(
            fs::read(dec.join("school-PC-2.json")).unwrap(),
            fs::read(dec.join("school.json")).unwrap()
        );

        // Refusals: a non-empty output, a plain source, the wrong key.
        let err = decrypt_folder(&enc, &dec, &kek).unwrap_err().to_string();
        assert!(err.contains("is not empty"), "{err}");
        let err = decrypt_folder(&fixture(), &tmp.path().join("x"), &kek)
            .unwrap_err()
            .to_string();
        assert!(err.contains("is not an encrypted folder"), "{err}");
        assert!(matches!(
            decrypt_folder(&enc, &tmp.path().join("y"), &Kek::from_bytes([8; 32])),
            Err(Error::KeyFile { .. })
        ));
        let err = encrypt_folder(&enc, &tmp.path().join("z"), &kek, "PC", now())
            .unwrap_err()
            .to_string();
        assert!(err.contains("is not a plain v3 folder"), "{err}");
    }
}
