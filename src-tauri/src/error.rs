// SPDX-License-Identifier: AGPL-3.0-or-later

//! The error every command returns: `{ code, message, details }` (ADR-0002 section 2). The UI
//! rejects with it as a `BackendError` (`ui/src/bridge/errors.ts`) and maps `code` to Dutch text.

use maatwerk_core::Error;
use serde::Serialize;
use specta::Type;

/// Stable error codes. One per core error variant, `typst` for a failed compile (the message is
/// the diagnostics as text), plus `internal` for failures of the shell itself (a crashed blocking
/// task).
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Type)]
#[serde(rename_all = "snake_case")]
pub enum ErrorCode {
    InvalidPath,
    NotFound,
    CorruptJson,
    Conflict,
    Locked,
    UnsupportedSchema,
    /// The folder is from before 0.47 (step 54b); the message is Dutch.
    UnsupportedFolder,
    InvalidArgument,
    /// `school.json` asks for a newer app (`minAppVersion`): writes are refused.
    ReadOnly,
    /// The session's role does not allow the write (step 35); the message is Dutch.
    Forbidden,
    /// Data depends on what the write would change or delete (step 41); the message is Dutch.
    EditLocked,
    /// An encrypted file does not open: changed outside Maatwerk (ADR-0012 item 7).
    Tampered,
    /// The encrypted folder's key file is missing or does not open with this build's key.
    KeyFile,
    /// The folder could not be migrated to 1.3; its own screen shows why (`migration`).
    Migration,
    /// No data folder set, chosen or beside the program yet (first run, step 16a).
    NoDataFolder,
    Io,
    Typst,
    Internal,
}

/// Structured context; only the fields that apply are set.
#[derive(Debug, Clone, Default, PartialEq, Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct ErrorDetails {
    /// Data-relative path the error is about.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub path: Option<String>,
    /// `conflict`: the colleague who wrote the file, from `_meta.updatedBy`, when known.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub updated_by: Option<String>,
    /// `unsupported_schema`: the `schema_version` found; `read_only`: the
    /// `minAppVersion` from `school.json`; `corrupt_json`: the hash of the unreadable bytes.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub found: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Type)]
pub struct CommandError {
    pub code: ErrorCode,
    /// English, for logs and developers, and the UI shows its own Dutch text per `code`;
    /// except for `forbidden`, `invalid_argument`, `edit_locked`, `unsupported_folder` and
    /// `typst`, where it is the text the teacher sees (see `From<Error>` and `typst`).
    pub message: String,
    pub details: ErrorDetails,
}

impl CommandError {
    /// A failure of the shell itself; logged here, so every one is in the log file.
    pub fn internal(message: impl Into<String>) -> CommandError {
        let message = message.into();
        tracing::error!("internal error: {message}");
        CommandError {
            code: ErrorCode::Internal,
            message,
            details: ErrorDetails::default(),
        }
    }

    /// First run: the teacher has to choose the data folder.
    pub fn no_data_folder() -> CommandError {
        CommandError {
            code: ErrorCode::NoDataFolder,
            message: "no data folder chosen yet".to_owned(),
            details: ErrorDetails::default(),
        }
    }

    /// The migration to 1.3 did not finish: the folder stays closed.
    pub fn migration(message: impl Into<String>) -> CommandError {
        CommandError {
            code: ErrorCode::Migration,
            message: message.into(),
            details: ErrorDetails::default(),
        }
    }

    /// A compile that failed; `message` is what the teacher sees (Typst's error text).
    pub fn typst(message: impl Into<String>) -> CommandError {
        CommandError {
            code: ErrorCode::Typst,
            message: message.into(),
            details: ErrorDetails::default(),
        }
    }
}

impl From<Error> for CommandError {
    fn from(e: Error) -> CommandError {
        // These messages are already the Dutch text for the UI (`Ongeldige opdracht.`).
        let message = match &e {
            Error::InvalidArgument { message }
            | Error::Forbidden { message }
            | Error::EditLocked { message, .. } => message.clone(),
            Error::UnsupportedFolder => maatwerk_core::storage::OLDER_FOLDER.to_owned(),
            other => other.to_string(),
        };
        let path = |p: &str| ErrorDetails {
            path: Some(p.to_owned()),
            ..ErrorDetails::default()
        };
        let (code, details) = match &e {
            Error::InvalidPath { path: p, .. } => (ErrorCode::InvalidPath, path(p)),
            Error::NotFound { path: p } => (ErrorCode::NotFound, path(p)),
            // `found`: the hash of the unreadable bytes, for an overwrite the teacher confirms.
            Error::CorruptJson { path: p, hash, .. } => (
                ErrorCode::CorruptJson,
                ErrorDetails {
                    found: Some(hash.clone()),
                    ..path(p)
                },
            ),
            Error::Conflict {
                path: p,
                updated_by,
            } => (
                ErrorCode::Conflict,
                ErrorDetails {
                    updated_by: updated_by.clone(),
                    ..path(p)
                },
            ),
            Error::Locked { path: p } => (ErrorCode::Locked, path(p)),
            Error::UnsupportedSchema { found } => (
                ErrorCode::UnsupportedSchema,
                ErrorDetails {
                    found: Some(found.clone()),
                    ..ErrorDetails::default()
                },
            ),
            Error::UnsupportedFolder => (ErrorCode::UnsupportedFolder, ErrorDetails::default()),
            Error::InvalidArgument { .. } => (ErrorCode::InvalidArgument, ErrorDetails::default()),
            Error::ReadOnly { min_version, .. } => (
                ErrorCode::ReadOnly,
                ErrorDetails {
                    found: Some(min_version.clone()),
                    ..ErrorDetails::default()
                },
            ),
            Error::Forbidden { .. } => (ErrorCode::Forbidden, ErrorDetails::default()),
            Error::EditLocked { path: p, .. } => (ErrorCode::EditLocked, path(p)),
            Error::GuestReadOnly => (
                ErrorCode::ReadOnly,
                ErrorDetails {
                    found: Some("gast".to_owned()),
                    ..ErrorDetails::default()
                },
            ),
            Error::Tampered { path: p, .. } => (ErrorCode::Tampered, path(p)),
            Error::KeyFile { .. } => (ErrorCode::KeyFile, ErrorDetails::default()),
            Error::Io { path: p, .. } => (ErrorCode::Io, path(p)),
        };
        CommandError {
            code,
            message,
            details,
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn codes_match_the_core_codes() {
        let errors = [
            Error::InvalidPath {
                path: "a".into(),
                reason: "r",
            },
            Error::NotFound { path: "a".into() },
            Error::CorruptJson {
                path: "a".into(),
                message: "m".into(),
                hash: "h".into(),
            },
            Error::Conflict {
                path: "a".into(),
                updated_by: None,
            },
            Error::Locked { path: "a".into() },
            Error::UnsupportedSchema { found: "9".into() },
            Error::UnsupportedFolder,
            Error::InvalidArgument {
                message: "m".into(),
            },
            Error::ReadOnly {
                min_version: "9.0.0".into(),
                app_version: "0.6.0".into(),
            },
            Error::Forbidden {
                message: "m".into(),
            },
            Error::EditLocked {
                path: "a".into(),
                message: "m".into(),
            },
            Error::GuestReadOnly,
            Error::Tampered {
                path: "a".into(),
                reason: "r".into(),
            },
            Error::KeyFile {
                message: "m".into(),
            },
            Error::Io {
                path: "a".into(),
                source: std::io::Error::other("x"),
            },
        ];
        for e in errors {
            let core_code = e.code();
            let json = serde_json::to_value(CommandError::from(e)).unwrap();
            assert_eq!(json["code"], core_code);
        }
    }

    #[test]
    fn serialises_as_code_message_details() {
        let e = CommandError::from(Error::Conflict {
            path: "2025-2026/exams/t1.json".into(),
            updated_by: Some("jan".into()),
        });
        assert_eq!(
            serde_json::to_value(e).unwrap(),
            serde_json::json!({
                "code": "conflict",
                "message": "conflict on 2025-2026/exams/t1.json",
                "details": { "path": "2025-2026/exams/t1.json", "updatedBy": "jan" }
            })
        );
    }
}
