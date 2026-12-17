// SPDX-License-Identifier: AGPL-3.0-or-later

//! The school's AI switch (step 32c, decision 73 and the answers under decision 75): an
//! additive field in `instellingen.json`, set by the admin on Beheer › Instellingen:
//!
//! ```json
//! { "ai": { "enabled": false } }
//! ```
//!
//! Missing, or anything but `false`, means on. A file that is there but cannot be read (locked,
//! damaged, tampered) fails closed (decision 227): a school that switched the assistant off
//! for privacy does not get it back on a PC while the error lasts. No `minAppVersion` raise: no app before the
//! switch has an AI assistant, so an older app has nothing to switch off, and every older app
//! keeps the field when it saves the settings (the Instellingen tab writes the whole object
//! back). Raising the version would lock older apps out of the data for no gain.

use serde_json::Value;

use crate::error::{Error, Result};
use crate::paths::RelPath;
use crate::snapshots::SETTINGS_FILE;
use crate::storage::Storage;

/// The object in `instellingen.json` that holds the switch.
pub(crate) const SCHOOL_FIELD: &str = "ai";

/// Whether the school allows the AI assistant (`ai.enabled` is not `false`).
pub(crate) fn school_allows(instellingen: Option<&Value>) -> bool {
    instellingen
        .and_then(|v| v.get(SCHOOL_FIELD))
        .and_then(|ai| ai.get("enabled"))
        .and_then(Value::as_bool)
        != Some(false)
}

/// The teacher's message when `instellingen.json` cannot be read.
pub(crate) const UNREADABLE: &str = "De AI-instellingen van de school konden niet gelezen worden.";

/// [`school_allows`] for the data folder: a missing file is on, an unreadable one an error
/// ([`UNREADABLE`], decision 227; Gegevenscontrole reports the file).
pub fn school_allows_in(storage: &Storage) -> Result<bool> {
    let rel = RelPath::parse(SETTINGS_FILE)?;
    match storage.read_json(&rel) {
        Ok(value) => Ok(school_allows(value.as_ref())),
        Err(e) => {
            tracing::warn!("reading {SETTINGS_FILE} for the AI switch failed: {e}");
            Err(Error::InvalidArgument {
                message: UNREADABLE.into(),
            })
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;

    #[test]
    fn missing_or_true_is_on() {
        assert!(school_allows(None));
        assert!(school_allows(Some(&json!({}))));
        assert!(school_allows(Some(&json!({ "ai": {} }))));
        assert!(school_allows(Some(&json!({ "ai": { "enabled": true } }))));
        // Anything that is not the boolean false keeps it on.
        assert!(school_allows(Some(&json!({ "ai": { "enabled": "nee" } }))));
        assert!(school_allows(Some(&json!({ "ai": false }))));
    }

    /// Review 1.0 m28 (decision 227): a missing file is on, an unreadable one is refused.
    #[test]
    fn an_unreadable_file_fails_closed() {
        let tmp = tempfile::tempdir().unwrap();
        let data = tmp.path().join("data");
        std::fs::create_dir_all(&data).unwrap();
        crate::storage::init_encrypted(&data).unwrap();
        let s = Storage::open_with_lock_dir(&data, &tmp.path().join("locks")).unwrap();
        assert!(school_allows_in(&s).unwrap());
        let rel = RelPath::parse(SETTINGS_FILE).unwrap();
        std::fs::write(s.physical_path(&rel).unwrap(), b"damaged").unwrap();
        let err = school_allows_in(&s).unwrap_err();
        assert!(
            err.to_string().contains("konden niet gelezen worden"),
            "{err}"
        );
    }

    #[test]
    fn false_is_off() {
        assert!(!school_allows(Some(
            &json!({ "snapshots": { "daily": 7 }, "ai": { "enabled": false } })
        )));
    }
}
