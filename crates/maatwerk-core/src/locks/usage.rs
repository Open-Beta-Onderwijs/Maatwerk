// SPDX-License-Identifier: AGPL-3.0-or-later

//! Where the observaties are used (step 55a.3, decision 217): the Observaties tab's Toets/PO lock,
//! delete guard and kept scopes (edit-locks.md decisions 12-13) need the tests and rubrics of
//! every vak that link an observatie. A teacher no longer reads another vak's exams or rubrics,
//! so the core answers with only what those rules use: per observatie, the scope of each linked
//! test and rubric (jaarlaag, schoolsoorten, vak, wiskunde variants). No titles, no ids, nothing
//! about students.

use std::collections::BTreeMap;

use serde::Serialize;
use serde_json::Value;

use super::{exam_wi_variants, ids_of, jaarlagen_of, texts};
use crate::Result;
use crate::ids::{text, text_or_number};
use crate::paths::RelPath;
use crate::storage::Storage;

/// The scope of a test that links an observatie.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct TestScope {
    pub jaarlaag: String,
    pub schoolsoort: Vec<String>,
    pub subject: String,
    /// The wiskunde variants of the test; empty when any variant fits.
    pub variants: Vec<String>,
}

/// The scope of a rubric that links an observatie.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct RubricScope {
    pub jaarlagen: Vec<String>,
    pub schoolsoort: Vec<String>,
    pub subject: String,
}

/// What links one observatie.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct ObsUse {
    pub tests: Vec<TestScope>,
    pub rubrics: Vec<RubricScope>,
}

/// Every linked observatie's use. `complete` is false when a year's exams or the rubrics could
/// not all be read: the UI then fails closed (review 37 m2).
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct ObsUsage {
    pub usage: BTreeMap<String, ObsUse>,
    pub complete: bool,
}

/// One pass over every year's exams and the rubrics.
pub fn observatie_usage(storage: &Storage) -> Result<ObsUsage> {
    let mut out = ObsUsage {
        complete: true,
        ..ObsUsage::default()
    };
    let years = match storage.try_list_years() {
        Ok(years) => years,
        Err(_) => {
            out.complete = false;
            vec![]
        }
    };
    for year in years {
        let dir = RelPath::parse(&format!("{year}/exams"))?;
        let Ok((files, skipped)) = storage.read_all_json_counted(&dir) else {
            out.complete = false;
            continue;
        };
        // An exam that does not read now may link an observatie (review 1.0 m16).
        if skipped > 0 {
            out.complete = false;
        }
        for (_, exam) in files {
            for id in ids_of(&exam, "obs_ids") {
                out.usage.entry(id).or_default().tests.push(TestScope {
                    jaarlaag: exam
                        .get("jaarlaag")
                        .and_then(text_or_number)
                        .unwrap_or_default(),
                    schoolsoort: texts(&exam, "schoolsoort"),
                    subject: text(&exam, "subject"),
                    variants: exam_wi_variants(&exam),
                });
            }
        }
    }
    let dir = RelPath::parse(crate::rubrics::RUBRICS_DIR)?;
    match storage.read_all_json_counted(&dir) {
        Ok((files, skipped)) => {
            if skipped > 0 {
                out.complete = false;
            }
            for (_, rubric) in files {
                let mut ids = ids_of(&rubric, "obs_ids");
                for c in rubric
                    .get("categories")
                    .and_then(Value::as_array)
                    .into_iter()
                    .flatten()
                {
                    ids.extend(ids_of(c, "obs_ids"));
                }
                for id in ids {
                    out.usage.entry(id).or_default().rubrics.push(RubricScope {
                        jaarlagen: jaarlagen_of(&rubric),
                        schoolsoort: texts(&rubric, "schoolsoort"),
                        subject: text(&rubric, "subject"),
                    });
                }
            }
        }
        Err(_) => out.complete = false,
    }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use crate::storage::Expect;

    #[test]
    fn decision_217_the_usage_names_scopes_of_every_vak_only() {
        let tmp = tempfile::tempdir().unwrap();
        let s = Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks"))
            .unwrap();
        let put = |rel: &str, v: Value| {
            s.write_json(&RelPath::parse(rel).unwrap(), &v, Expect::Any)
                .unwrap();
        };
        put(
            "2025-2026/exams/t-bio.json",
            json!({ "id": "t-bio", "title": "Geheim", "subject": "bio", "jaarlaag": 4,
                    "schoolsoort": ["Havo"], "obs_ids": ["o1"] }),
        );
        put(
            "2024-2025/exams/t-nat.json",
            json!({ "id": "t-nat", "subject": "nat", "jaarlaag": "3", "obs_ids": ["o1", "o2"] }),
        );
        put(
            "rubrics/r.json",
            json!({ "id": "r", "naam": "Verslag", "subject": "bio", "schoolsoort": ["Vwo"],
                    "jaarlagen": ["5"], "obs_ids": [], "categories": [
                    { "id": "a", "naam": "x", "max": 2, "soort": "normaal", "obs_ids": ["o3"],
                      "niveaus": [{ "min": 0, "max": 1, "uitleg": "x" },
                                  { "min": 2, "max": 2, "uitleg": "y" }] }] }),
        );
        let u = observatie_usage(&s).unwrap();
        assert!(u.complete);
        assert_eq!(u.usage["o1"].tests.len(), 2);
        assert_eq!(u.usage["o2"].tests[0].subject, "nat");
        assert_eq!(u.usage["o2"].tests[0].jaarlaag, "3");
        assert_eq!(
            u.usage["o3"].rubrics,
            vec![RubricScope {
                jaarlagen: vec!["5".into()],
                schoolsoort: vec!["Vwo".into()],
                subject: "bio".into(),
            }]
        );
        // Ultrareview 1.0 (4): a jaarlaag may be a number, as in a test.
        s.write_text(
            &RelPath::parse("rubrics/r4.json").unwrap(),
            r#"{ "id": "r4", "subject": "bio", "jaarlagen": [4, "5"], "obs_ids": ["o4"] }"#,
            Expect::Any,
        )
        .unwrap();
        assert_eq!(
            observatie_usage(&s).unwrap().usage["o4"].rubrics[0].jaarlagen,
            ["4", "5"]
        );
        // Nothing but scopes: no title, no exam id, no rubric name.
        let text = serde_json::to_string(&u).unwrap();
        for secret in ["Geheim", "t-bio", "Verslag"] {
            assert!(!text.contains(secret), "{secret} in {text}");
        }
    }

    /// Review 1.0 m16: a skipped exam or rubric file (unreadable, tampered, unparsable) makes the
    /// usage incomplete, so the UI fails closed.
    #[test]
    fn a_skipped_file_makes_the_usage_incomplete() {
        let usage_with = |extra: &[(&str, &str)]| {
            let tmp = tempfile::tempdir().unwrap();
            let s =
                Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks"))
                    .unwrap();
            let base = [
                (
                    "2025-2026/exams/t.json",
                    r#"{ "id": "t", "obs_ids": ["o1"] }"#,
                ),
                ("rubrics/r.json", r#"{ "id": "r", "obs_ids": [] }"#),
            ];
            for (rel, text) in base.iter().chain(extra) {
                s.write_text(&RelPath::parse(rel).unwrap(), text, Expect::Any)
                    .unwrap();
            }
            observatie_usage(&s).unwrap()
        };
        assert!(usage_with(&[]).complete);
        assert!(!usage_with(&[("2025-2026/exams/half.json", "{ half")]).complete);
        let u = usage_with(&[("rubrics/half.json", "{ half")]);
        assert!(!u.complete);
        assert_eq!(u.usage["o1"].tests.len(), 1, "what reads is still reported");
        // A `null` file is an empty record, not a skipped one.
        assert!(usage_with(&[("rubrics/leeg.json", "null")]).complete);
    }
}
