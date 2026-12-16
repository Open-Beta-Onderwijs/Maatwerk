// SPDX-License-Identifier: AGPL-3.0-or-later

//! Logical and physical files (ADR-0012, layout report sections 1-3, step 41b sub-task 4).
//!
//! The app, the UI and the watcher's changes name files by their **logical** path
//! (`2025-2026/scores/nat/900001.json`). On disk an encrypted folder holds the **physical** file:
//! the same folders (folder names stay plain), the file name encrypted (`<base32>.mwk`) and the
//! content sealed by the [`Vault`]. Files that stay plain ([`encrypts`] is false) keep their name
//! and content. A new folder has no key until it is seeded ([`Codec::new_folder`]): it maps only
//! the files that stay plain; plain folders are not read any more (step 54b, decision 203).
//!
//! Only the last segment maps, so the logical and physical parent folder are the same string.

use std::path::Path;
use std::sync::Arc;

use crate::error::{Error, Result};
use crate::paths::RelPath;
use crate::vault::{Compression, Vault, VaultError};

/// `config.json` and the key file stay plain at the root: every app reads them first.
const PLAIN_AT_ROOT: [&str; 2] = ["config.json", crate::vault::KEY_FILE];

/// Whether the file at the logical path `rel` is encrypted (name and content) in an encrypted
/// folder (layout report sections 1 and 3):
///
/// - plain: `config.json`, `sleutels.json` and its copy `snapshots/sleutels.json`, the snapshot
///   zips, everything in an opdracht folder but its `.json` (the `.typ` sources and images Typst
///   and the editor open by name), and the school logo and watermark in `afbeeldingen/`;
/// - encrypted: every other file (the data files, `opdracht.json`, the gebruiker photos, the
///   claim file `snapshots/state.json`).
pub(crate) fn encrypts(rel: &str) -> bool {
    let (parent, name) = rel.rsplit_once('/').unwrap_or(("", rel));
    let top = rel.split('/').next().unwrap_or("");
    let lower = name.to_ascii_lowercase();
    if parent.is_empty() {
        return !PLAIN_AT_ROOT.contains(&name);
    }
    if top.eq_ignore_ascii_case("snapshots") && parent.eq_ignore_ascii_case("snapshots") {
        return !(name == crate::vault::KEY_FILE
            || lower.ends_with(".zip")
            || lower.ends_with(".zip.partial"));
    }
    if top.eq_ignore_ascii_case("opdrachten") {
        return lower.ends_with(".json");
    }
    if parent.eq_ignore_ascii_case(super::IMAGES_DIR) {
        let stem = lower.split('.').next().unwrap_or("");
        return !(stem == "school-logo" || stem == "school-watermerk");
    }
    true
}

/// How one physical entry of a folder reads.
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Entry {
    /// The file with this logical name.
    File(String),
    /// An OneDrive conflict copy of the logical file `name` (`suffix` as OneDrive added it).
    /// Listings skip it (layout report Q6); Gegevenscontrole reports it.
    Conflict { name: String, suffix: String },
    /// Not a file of this folder: a plain name where an encrypted one belongs (a leftover),
    /// a `.mwk` name that does not decode here, or a temp file.
    Foreign,
}

/// Maps logical to physical files, encrypted with a [`Vault`]; without one (a new folder before
/// its key file is made) only the files that stay plain. Cheap to clone (the vault is shared).
#[derive(Clone, Default)]
pub struct Codec {
    vault: Option<Arc<Vault>>,
}

impl std::fmt::Debug for Codec {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(if self.vault.is_some() {
            "Codec(encrypted)"
        } else {
            "Codec(new folder)"
        })
    }
}

impl Codec {
    /// A new folder without a key yet: the files that stay plain map to themselves, every other
    /// file is refused ([`Error::KeyFile`]) and not listed. Seeding makes the key.
    pub(crate) fn new_folder() -> Self {
        Self { vault: None }
    }

    /// An encrypted codec under a fresh key (tests that need no key file on disk).
    #[cfg(test)]
    pub(crate) fn test_encrypted() -> Self {
        let kek = crate::vault::Kek::test();
        let (_, keys) = crate::vault::KeyFile::create(&kek, "test").unwrap();
        Codec::encrypted(Vault::new(&keys))
    }

    pub fn encrypted(vault: Vault) -> Self {
        Self {
            vault: Some(Arc::new(vault)),
        }
    }

    pub fn is_encrypted(&self) -> bool {
        self.vault.is_some()
    }

    /// The codec of the data folder at `root`, for [`super::Storage`] and the tools that read a
    /// folder by path (Gegevenscontrole, the CLI): encrypted when `config.json` has
    /// [`super::ENCRYPTED_VERSION`], its `sleutels.json` opened with this build's KEK; a new
    /// folder (no `config.json`, nothing encrypted) gets [`Codec::new_folder`]; an older folder
    /// is refused ([`super::check_folder`]).
    /// A missing or unopenable key file is [`Error::KeyFile`]: a new key is never made here (it
    /// would orphan every file, layout report section 5).
    ///
    /// Also encrypted when `config.json` is missing or does not parse (not synced yet, damaged)
    /// but the folder shows it is encrypted (a key file, its copy in `snapshots/`, or encrypted
    /// names): it must never be read or seeded as plain (review 41b M1). And the key file must
    /// fit the folder: another school's key file decodes none of its names ([`Error::KeyFile`]).
    pub(crate) fn for_folder(root: &Path) -> Result<Codec> {
        use crate::vault::KEY_FILE;
        // Every reader by path gets the same refusal of an older folder as `Storage::open`.
        super::check_folder(root)?;
        let config = read_root(root, "config.json")?;
        let version = config
            .as_deref()
            .and_then(|b| serde_json::from_slice::<serde_json::Value>(b).ok())
            .and_then(|c| c.get("schema_version")?.as_u64());
        let looks_encrypted = || {
            root.join(KEY_FILE).is_file()
                || root.join("snapshots").join(KEY_FILE).is_file()
                || super::key_copies::has_vault_names(root)
        };
        match version {
            Some(super::ENCRYPTED_VERSION) => {}
            Some(_) => return Err(Error::UnsupportedFolder),
            None if !looks_encrypted() => return Ok(Codec::new_folder()),
            None => {}
        }
        let codec = Codec::from_key_file(root)?;
        if !super::key_copies::names_fit(&codec, root) {
            return Err(Error::KeyFile {
                message: format!("{KEY_FILE} does not fit the files of this folder"),
            });
        }
        Ok(codec)
    }

    /// The codec of `root/sleutels.json`, whatever `config.json` says (the migration opens the
    /// key file before the marker is written).
    pub(crate) fn from_key_file(root: &Path) -> Result<Codec> {
        Codec::from_key_file_with(root, &crate::vault::Kek::builtin())
    }

    /// [`Self::from_key_file`] with another KEK (the developer tools, key from `.env`).
    pub(crate) fn from_key_file_with(root: &Path, kek: &crate::vault::Kek) -> Result<Codec> {
        use crate::vault::{KEY_FILE, KeyFile};
        let key_error = |message: String| Error::KeyFile { message };
        let bytes = read_root(root, KEY_FILE)?
            .ok_or_else(|| key_error(format!("{KEY_FILE} is missing")))?;
        let file: KeyFile = serde_json::from_slice(&bytes)
            .map_err(|e| key_error(format!("{KEY_FILE} does not parse: {e}")))?;
        let keys = file.open(kek).map_err(|e| key_error(e.to_string()))?;
        Ok(Codec::encrypted(Vault::new(&keys)))
    }

    /// The vault for the file `rel`: `None` for a file that stays plain; a new folder refuses
    /// every other file (no key yet).
    fn vault_for(&self, rel: &str) -> Result<Option<&Vault>> {
        if !encrypts(rel) {
            return Ok(None);
        }
        match self.vault.as_deref() {
            Some(vault) => Ok(Some(vault)),
            None => Err(Error::KeyFile {
                message: format!("{rel}: the data folder has no key file yet"),
            }),
        }
    }

    /// The physical path of the logical file `rel`.
    pub fn physical(&self, rel: &RelPath) -> Result<RelPath> {
        let Some(vault) = self.vault_for(rel.as_str())? else {
            return Ok(rel.clone());
        };
        let (parent, name) = rel.as_str().rsplit_once('/').unwrap_or(("", rel.as_str()));
        let physical = vault
            .encrypt_name(parent, name)
            .map_err(|e| name_error(rel, e))?;
        if parent.is_empty() {
            RelPath::parse(&physical)
        } else {
            RelPath::parse(&format!("{parent}/{physical}"))
        }
    }

    /// What the physical entry `name` of the folder `parent` (`""` for the root) is.
    pub fn entry(&self, parent: &str, name: &str) -> Entry {
        // A save in flight, or one a crash left behind (review 1.0 m35).
        if super::atomic::is_temp_name(name) {
            return Entry::Foreign;
        }
        let join = |n: &str| {
            if parent.is_empty() {
                n.to_owned()
            } else {
                format!("{parent}/{n}")
            }
        };
        let Some(vault) = &self.vault else {
            // A new folder: only what stays plain is its own.
            return if is_vault_name(name) || encrypts(&join(name)) {
                Entry::Foreign
            } else {
                Entry::File(name.to_owned())
            };
        };
        if !is_vault_name(name) {
            return if encrypts(&join(name)) {
                Entry::Foreign
            } else {
                Entry::File(name.to_owned())
            };
        }
        match vault.decrypt_name(parent, name) {
            // A name that decodes to a file that should be plain was not written by Maatwerk.
            Ok(decoded) if !encrypts(&join(&decoded.name)) => Entry::Foreign,
            Ok(decoded) => match decoded.conflict {
                None => Entry::File(decoded.name),
                Some(suffix) => Entry::Conflict {
                    name: decoded.name,
                    suffix,
                },
            },
            Err(_) => Entry::Foreign,
        }
    }

    /// The logical path of the physical file `physical` (relative to the data root), when it is
    /// an original (not a conflict copy or a foreign file).
    pub(crate) fn logical_of(&self, physical: &str) -> Option<String> {
        let (parent, name) = physical.rsplit_once('/').unwrap_or(("", physical));
        match self.entry(parent, name) {
            Entry::File(n) if parent.is_empty() => Some(n),
            Entry::File(n) => Some(format!("{parent}/{n}")),
            _ => None,
        }
    }

    /// The bytes to store for `plain` at the logical path `rel` (fresh nonce each call).
    pub fn seal(&self, rel: &RelPath, plain: &[u8]) -> Result<Vec<u8>> {
        let Some(vault) = self.vault_for(rel.as_str())? else {
            return Ok(plain.to_vec());
        };
        // Photos are compressed already (layout report Q4).
        let image = rel
            .extension()
            .is_some_and(|e| crate::opdracht_images::IMAGE_EXTS.contains(&e.as_str()));
        let compression = if image {
            Compression::Stored
        } else {
            Compression::Deflate
        };
        vault
            .seal(rel.as_str(), plain, compression)
            .map_err(|e| Error::Io {
                path: rel.to_string(),
                source: std::io::Error::other(e.to_string()),
            })
    }

    /// The plain content of the bytes stored at the logical path `rel`. Bytes that do not
    /// authenticate (changed outside Maatwerk, moved from another file, truncated, another key)
    /// are [`Error::Tampered`], never wrong content.
    pub fn open(&self, rel: &RelPath, stored: Vec<u8>) -> Result<Vec<u8>> {
        let Some(vault) = self.vault_for(rel.as_str())? else {
            return Ok(stored);
        };
        vault
            .open(rel.as_str(), &stored)
            .map_err(|e| Error::Tampered {
                path: rel.to_string(),
                reason: e.to_string(),
            })
    }
}

/// A file directly in the data root; `None` if missing.
fn read_root(root: &Path, name: &str) -> Result<Option<Vec<u8>>> {
    match super::atomic::read_retrying(&root.join(name)) {
        Ok(bytes) => Ok(Some(bytes)),
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => Ok(None),
        Err(e) => Err(Error::io(name, e)),
    }
}

/// `<something>.mwk` (any case): the shape of an encrypted name, conflict copies included.
pub(crate) fn is_vault_name(name: &str) -> bool {
    name.len() > 4
        && name
            .get(name.len() - 4..)
            .is_some_and(|ext| ext.eq_ignore_ascii_case(".mwk"))
}

fn name_error(rel: &RelPath, e: VaultError) -> Error {
    Error::InvalidPath {
        path: rel.to_string(),
        reason: match e {
            VaultError::NameTooLong(_) => "file name longer than 64 bytes",
            _ => "file name cannot be encrypted",
        },
    }
}
