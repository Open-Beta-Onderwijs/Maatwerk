// SPDX-License-Identifier: AGPL-3.0-or-later

//! The synthetic fixture `beoordeling` (1.6, M6 decisions 71-88): a toets of every taxonomie and
//! cijferbepaling in a class havo/vwo. It passes Gegevenscontrole and the grade rules read it.

use std::fs;
use std::path::Path;
use std::process::Command;

use maatwerk_core::validate::IssueKind;
use maatwerk_grades::{Exam, Niveau, Norm, Normering, ScoreRecord, Taxonomie};
use serde_json::Value;

fn fixture(data: &Path) {
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tools/fixtures/generate.mjs");
    let node = Command::new("node")
        .args([script.as_path(), Path::new("beoordeling"), data])
        .output()
        .expect("node runs");
    let error = String::from_utf8_lossy(&node.stderr);
    assert!(node.status.success(), "{error}");
}

#[test]
fn the_fixture_has_every_new_field_and_no_problem() {
    let tmp = tempfile::tempdir().unwrap();
    let data = tmp.path().join("data");
    fixture(&data);
    let exam = |name: &str| -> Exam {
        let path = data.join(format!("2025-2026/exams/wi-{name}-2025-2026.json"));
        let value: Value = serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
        serde_json::from_value(value).unwrap()
    };
    let cesuur = |percentage| {
        Some(Norm::Cesuur {
            percentage,
            cijfer: 5.5,
        })
    };
    let one = |norm| Some(Normering::Een(Some(norm)));
    for (name, taxonomie, norm) in [
        ("h1-gewoon", Taxonomie::Rtti, None),
        ("h2-obit", Taxonomie::Obit, None),
        (
            "h3-bloom-met-een-cesuur",
            Taxonomie::Bloom,
            Some(Normering::Een(cesuur(60.0))),
        ),
        (
            "h4-geen-met-goed-per-punt",
            Taxonomie::Geen,
            one(Norm::Goed { punten: 4.0 }),
        ),
        (
            "h5-fout-per-punt",
            Taxonomie::Rtti,
            one(Norm::Fout { punten: 4.0 }),
        ),
        (
            "h6-twee-cijfers",
            Taxonomie::Rtti,
            Some(Normering::Apart([
                (Niveau::Havo, cesuur(50.0)),
                (Niveau::Vwo, cesuur(60.0)),
            ])),
        ),
        (
            "h7-twee-cijfers-met-de-n-term",
            Taxonomie::Obit,
            Some(Normering::Apart([
                (Niveau::Havo, Some(Norm::Nterm { n_term: 1.2 })),
                (Niveau::Vwo, Some(Norm::Nterm { n_term: 0.8 })),
            ])),
        ),
        (
            "h7-twee-cijfers-met-de-n-term-herkansing",
            Taxonomie::Obit,
            None,
        ),
        (
            "h8-alleen-totaal",
            Taxonomie::Rtti,
            one(Norm::Goed { punten: 4.0 }),
        ),
    ] {
        let exam = exam(name);
        assert_eq!((exam.taxonomie(), exam.norm), (taxonomie, norm), "{name}");
        // Every level is one of its taxonomie, and none stands in `rtti`.
        for q in exam
            .questions
            .iter()
            .filter(|_| taxonomie != Taxonomie::Rtti)
        {
            assert_eq!(q.rtti, "");
            let level = q.niveau.as_deref();
            assert!(level.is_none_or(|n| taxonomie.niveaus().contains(&n)));
        }
    }
    let scores = data.join("2025-2026/scores/wi/916002.json");
    let record: ScoreRecord = serde_json::from_slice(&fs::read(scores).unwrap()).unwrap();
    let k = record.overrides["wi-h6-twee-cijfers-2025-2026"];
    let vwo = k.apart.unwrap().get(Niveau::Vwo).unwrap();
    assert_eq!((k.cijfer, vwo.cijfer), (None, Some(5.5)));

    // The levels of every toets with a taxonomie are measured.
    for (name, letters) in [
        ("h2-obit", &["O", "B", "I", "T"][..]),
        (
            "h3-bloom-met-een-cesuur",
            &["O", "B", "T", "A", "E", "C"][..],
        ),
    ] {
        let results = maatwerk_grades::exam_results(&record, &exam(name)).unwrap();
        let measured: Vec<_> = results
            .niveaus
            .iter()
            .filter(|(_, points)| points.max > 0.0)
            .map(|(letter, _)| letter)
            .collect();
        assert_eq!(measured, letters, "{name}");
    }

    maatwerk_core::devtools::seal_in_place(&data, &maatwerk_core::vault::Kek::builtin()).unwrap();
    let report = maatwerk_core::validate::validate(&data).unwrap();
    assert!(report.files_checked >= 34);
    // The files are written by the generator, so none has a stamp.
    let found: Vec<_> = report
        .issues
        .iter()
        .filter(|i| i.kind != IssueKind::Stamp)
        .collect();
    assert!(found.is_empty(), "{found:#?}");
}
