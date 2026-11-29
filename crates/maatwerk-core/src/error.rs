// SPDX-License-Identifier: AGPL-3.0-or-later

//! The one error type of the core (ADR-0002 section 2). Each variant has a stable `code` that the
//! bridge sends to the UI, which maps it to Dutch text.

use std::io;

/// Result alias for the core.
pub type Result<T, E = Error> = std::result::Result<T, E>;

#[derive(Debug, thiserror::Error)]
pub enum Error {
    /// A path from the UI that is not a safe relative path inside the data folder.
    #[error("invalid path {path:?}: {reason}")]
    InvalidPath { path: String, reason: &'static str },

    /// A file that must exist does not.
    #[error("not found: {path}")]
    NotFound { path: String },

    /// A file exists but does not parse as JSON (or is not UTF-8). Never overwritten blindly
    /// (S24): `hash` is the hash of its bytes, so a write the teacher confirms can replace exactly
    /// this file and nothing a colleague wrote since (review 4a m4).
    #[error("corrupt JSON in {path}: {message}")]
    CorruptJson {
        path: String,
        message: String,
        hash: String,
    },

    /// Compare-and-swap failed: someone else wrote the file since it was read. `updated_by` is the
    /// other user's id from `_meta.updatedBy` when known (S27).
    #[error("conflict on {path}")]
    Conflict {
        path: String,
        updated_by: Option<String>,
    },

    /// The commit lock could not be taken in time (another process holds it).
    #[error("data folder busy, try again: {path}")]
    Locked { path: String },

    /// The data folder has a `schema_version` this build does not understand (ADR-0003 C1).
    #[error("unsupported schema_version {found} in config.json")]
    UnsupportedSchema { found: String },

    /// The folder is still in the v1 format and must be migrated first (ADR-0003 C1).
    #[error("data folder needs migration from schema_version {found}")]
    NeedsMigration { found: u64 },

    /// The migration found something it must not guess about (unmigrated legacy data, a corrupt
    /// file); `message` lists it in Dutch for the admin. Nothing was changed.
    #[error("migration blocked: {message}")]
    MigrationBlocked { message: String },

    /// Invalid argument that is not a path (e.g. bad base64, bad year name).
    #[error("invalid argument: {message}")]
    InvalidArgument { message: String },

    /// `school.json` asks for a newer app (`minAppVersion`, PLAN-2 decision 5): this app may
    /// read the folder but not write it.
    #[error(
        "read-only: the data folder needs Maatwerk {min_version} or newer (this is {app_version})"
    )]
    ReadOnly {
        min_version: String,
        app_version: String,
    },

    /// A gast is logged in (step 36, decision 81): this app writes nothing. Shares the code
    /// `read_only` with the version guard; the UI knows it is a gast.
    #[error("read-only: logged in as a guest")]
    GuestReadOnly,

    /// The session's role does not allow this write (step 35: a score of a student outside the
    /// teacher's groups); `message` is Dutch, for the teacher.
    #[error("forbidden: {message}")]
    Forbidden { message: String },

    /// A change the data depends on refused (step 41, `docs/reference/edit-locks.md`): the
    /// message is Dutch and says why (e.g. "Er zijn al scores voor deze PO: ...").
    #[error("{message}")]
    EditLocked { path: String, message: String },

    /// An encrypted file does not open (ADR-0012 item 7): changed outside Maatwerk, moved from
    /// another file, truncated, or under a key this folder does not have. Never read as content.
    #[error("{path} changed outside Maatwerk ({reason})")]
    Tampered { path: String, reason: String },

    /// The encrypted folder's key file (`sleutels.json`) is missing, unreadable, made with another
    /// build's key or with the public test key (ADR-0012 item 4). Nothing can be read.
    #[error("key file: {message}")]
    KeyFile { message: String },

    /// Any other I/O error.
    #[error("I/O error on {path}: {source}")]
    Io {
        path: String,
        #[source]
        source: io::Error,
    },
}

impl Error {
    /// Stable machine-readable code (`conflict`, `corrupt_json`, ...).
    pub fn code(&self) -> &'static str {
        match self {
            Error::InvalidPath { .. } => "invalid_path",
            Error::NotFound { .. } => "not_found",
            Error::CorruptJson { .. } => "corrupt_json",
            Error::Conflict { .. } => "conflict",
            Error::Locked { .. } => "locked",
            Error::UnsupportedSchema { .. } => "unsupported_schema",
            Error::NeedsMigration { .. } => "needs_migration",
            Error::MigrationBlocked { .. } => "migration_blocked",
            Error::InvalidArgument { .. } => "invalid_argument",
            Error::ReadOnly { .. } => "read_only",
            Error::Forbidden { .. } => "forbidden",
            Error::EditLocked { .. } => "edit_locked",
            Error::GuestReadOnly => "read_only",
            Error::Tampered { .. } => "tampered",
            Error::KeyFile { .. } => "key_file",
            Error::Io { .. } => "io",
        }
    }

    pub(crate) fn io(path: impl Into<String>, source: io::Error) -> Self {
        Error::Io {
            path: path.into(),
            source,
        }
    }
}
