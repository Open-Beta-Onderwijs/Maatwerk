// SPDX-License-Identifier: AGPL-3.0-or-later

//! The lists of eindtermen, the leerlijnen and the links of the synthetic fixture `school` (1.5,
//! M5 decision 117) pass Gegevenscontrole, and the app's own types read them without loss.

use std::fs;
use std::path::Path;
use std::process::Command;

use maatwerk_core::eindtermen::bestand::{Leerlijn, Lijst};
use serde_json::Value;

#[test]
fn the_school_fixture_has_sound_eindtermen() {
    let tmp = tempfile::tempdir().unwrap();
    let data = tmp.path().join("data");
    let script = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../tools/fixtures/generate.mjs");
    let node = Command::new("node")
        .args([script.as_path(), Path::new("school"), &data])
        .output()
        .expect("node runs");
    let error = String::from_utf8_lossy(&node.stderr);
    assert!(node.status.success(), "{error}");
    // Most of the files, and of no use here.
    for year in ["2024-2025", "2025-2026"] {
        fs::remove_dir_all(data.join(year).join("scores")).unwrap();
    }
    let files = |dir: &str| -> Vec<Value> {
        let read = |p| serde_json::from_slice(&fs::read(p).unwrap()).unwrap();
        let all = fs::read_dir(data.join(dir)).unwrap();
        all.map(|e| read(e.unwrap().path())).collect()
    };
    let (lijsten, leerlijnen) = (files("eindtermen"), files("leerlijn"));
    assert_eq!((lijsten.len(), leerlijnen.len()), (3, 2));
    for v in &lijsten {
        assert_eq!(&serde_json::to_value(Lijst::read(v).unwrap()).unwrap(), v);
    }
    for v in &leerlijnen {
        assert_eq!(
            &serde_json::to_value(Leerlijn::read(v).unwrap()).unwrap(),
            v
        );
    }

    maatwerk_core::devtools::seal_in_place(&data, &maatwerk_core::vault::Kek::builtin()).unwrap();
    let report = maatwerk_core::validate::validate(&data).unwrap();
    assert!(report.files_checked > 300);
    let linked = "2025-2026/exams/nat-4-toets-h1-2025-2026.json";
    let about = |p: &str| {
        let mine = ["eindtermen/", "leerlijn/", "school.json", linked];
        mine.iter().any(|m| p.starts_with(m))
    };
    // The files are written by the generator, so none has a stamp.
    let found: Vec<_> = report
        .issues
        .iter()
        .filter(|i| about(&i.path) || i.message.contains("onderwerp"))
        .filter(|i| i.kind != maatwerk_core::validate::IssueKind::Stamp)
        .collect();
    assert!(found.is_empty(), "{found:#?}");
}
