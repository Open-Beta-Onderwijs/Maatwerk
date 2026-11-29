// SPDX-License-Identifier: AGPL-3.0-or-later

//! `rename_legacy_ids` on the golden v3 folder (`tests/fixtures/migrate/v3`): three exams and a
//! group with v1 ids. Synthetic data only.

use std::path::PathBuf;

use super::*;
use crate::validate::IssueKind;

fn fixture() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/migrate/v3/data")
}

fn now() -> OffsetDateTime {
    OffsetDateTime::from_unix_timestamp(1_795_772_000).unwrap()
}

fn copy_of_fixture(to: &Path) -> PathBuf {
    for rel in walk_all(&fixture()).unwrap() {
        let bytes = fs::read(path_of(&fixture(), &rel)).unwrap();
        write_atomic(&path_of(to, &rel), &bytes).unwrap();
    }
    to.to_path_buf()
}

fn json(root: &Path, rel: &str) -> Value {
    serde_json::from_slice(&fs::read(path_of(root, rel)).unwrap()).unwrap()
}

fn new_id(r: &RenameReport, old: &str) -> String {
    r.renamed.iter().find(|x| x.old == old).unwrap().new.clone()
}

const OLD: [&str; 4] = [
    "nat-toets-1-2025-2026",
    "toets-herkansing-1",
    "toets-inhaal-1",
    "3a-nat-2025-2026",
];

#[test]
fn opaque_ids_are_the_ones_the_app_makes_now() {
    assert!(is_opaque("toets-mhd2k1x0-a8f3k2", "toets"));
    assert!(is_opaque("groep-mhd2k1x0-000000", "groep"));
    for legacy in [
        "nat-toets-1-2025-2026",
        "toets-herkansing-1",
        "toets-h1-2025-2026",
        "toets-mhd2k1x0-A8F3K2",
        "toets-mhd2k1x0-a8f3k",
        "groep-mhd2k1x0-a8f3k2",
        "3a-nat-2025-2026",
    ] {
        assert!(!is_opaque(legacy, "toets"), "{legacy}");
    }
    assert!(!is_opaque("toets-mhd2k1x0-a8f3k2", "groep"));
}

#[test]
fn the_copy_has_new_ids_everywhere_and_the_same_numbers() {
    let tmp = tempfile::tempdir().unwrap();
    let out = tmp.path().join("out");
    let r = rename_legacy_ids(&fixture(), Some(&out), now()).unwrap();

    let mut olds: Vec<&str> = r.renamed.iter().map(|x| x.old.as_str()).collect();
    olds.sort_unstable();
    let mut want = OLD.to_vec();
    want.sort_unstable();
    assert_eq!(olds, want, "{r:?}");
    for x in &r.renamed {
        assert!(is_opaque(&x.new, x.kind), "{x:?}");
        assert_eq!(x.year, "2025-2026");
    }
    assert_eq!(
        r.renamed.iter().find(|x| x.kind == "groep").unwrap().label,
        "3a nat"
    );
    assert!(r.notes.is_empty(), "{r:?}");
    assert!(
        r.checked.contains(&("2025-2026".into(), "nat".into())),
        "{r:?}"
    );
    // 3 exams + 1 group + 2 score files.
    assert_eq!(r.rewritten, 6, "{r:?}");
    assert_eq!(r.files, walk_all(&fixture()).unwrap().len());

    // No old id is left in any file of the copy.
    for rel in walk_all(&out).unwrap() {
        let text = String::from_utf8_lossy(&fs::read(path_of(&out, &rel)).unwrap()).into_owned();
        for old in OLD {
            assert!(
                !text.contains(&format!("\"{old}\"")),
                "{rel} still names {old}"
            );
            assert!(!rel.contains(old), "{rel}");
        }
    }

    // The resits point at the new original; ids match the file names.
    let orig = new_id(&r, "nat-toets-1-2025-2026");
    for old in ["toets-herkansing-1", "toets-inhaal-1"] {
        let rel = format!("2025-2026/exams/{}.json", new_id(&r, old));
        let exam = json(&out, &rel);
        assert_eq!(exam["parent_id"], orig.as_str(), "{rel}");
        assert_eq!(exam["id"], new_id(&r, old).as_str());
        assert_eq!(integrity::check(&exam), StampState::Ok, "{rel}");
    }
    let group = json(
        &out,
        &format!("2025-2026/groups/{}.json", new_id(&r, "3a-nat-2025-2026")),
    );
    assert_eq!(group["name"], "3a nat");
    // `_meta` other than the hash is kept.
    assert_eq!(group["_meta"]["rev"], 4);

    // Score keys renamed in place, the rest of the record the same.
    let before = json(&fixture(), "2025-2026/scores/nat/1001.json");
    let after = json(&out, "2025-2026/scores/nat/1001.json");
    for field in ["scores", "observations", "overrides"] {
        let keys =
            |v: &Value| -> Vec<String> { v[field].as_object().unwrap().keys().cloned().collect() };
        let mapped: Vec<String> = keys(&before)
            .into_iter()
            .map(|k| {
                r.renamed
                    .iter()
                    .find(|x| x.old == k)
                    .map_or(k, |x| x.new.clone())
            })
            .collect();
        assert_eq!(keys(&after), mapped, "{field}");
        assert_eq!(after[field][&orig], before[field]["nat-toets-1-2025-2026"]);
    }
    assert_eq!(integrity::check(&after), StampState::Ok);

    // Files without an id are copied byte for byte.
    for rel in [
        "school.json",
        "notities.txt",
        "observaties/obs-1756713600100.json",
    ] {
        assert_eq!(
            fs::read(path_of(&out, rel)).unwrap(),
            fs::read(path_of(&fixture(), rel)).unwrap(),
            "{rel}"
        );
    }

    // A second run has nothing left to do.
    let again = rename_legacy_ids(&out, None, now()).unwrap();
    assert!(again.renamed.is_empty(), "{again:?}");
}

#[test]
fn a_dry_run_lists_the_renames_and_writes_nothing() {
    let tmp = tempfile::tempdir().unwrap();
    let r = rename_legacy_ids(&fixture(), None, now()).unwrap();
    assert_eq!(r.renamed.len(), 4);
    assert_eq!((r.files, r.rewritten), (0, 0));
    assert!(r.checked.is_empty());
    assert!(fs::read_dir(tmp.path()).unwrap().next().is_none());
}

#[test]
fn a_wrong_stamp_stays_wrong_and_a_misplaced_exam_is_left_alone() {
    let tmp = tempfile::tempdir().unwrap();
    let src = copy_of_fixture(&tmp.path().join("src"));
    // Edited outside Maatwerk: the title changed, the hash did not.
    let rel = "2025-2026/exams/toets-inhaal-1.json";
    let text = fs::read_to_string(path_of(&src, rel)).unwrap();
    fs::write(
        path_of(&src, rel),
        text.replace("Toets 1 — INHAAL", "Toets 1 — inhaal"),
    )
    .unwrap();
    // OneDrive conflict copies of a renamed exam and group, and a misplaced exam.
    let copy = "2025-2026/exams/toets-herkansing-1-PC-2.json";
    fs::copy(
        path_of(&src, "2025-2026/exams/toets-herkansing-1.json"),
        path_of(&src, copy),
    )
    .unwrap();
    fs::copy(
        path_of(&src, "2025-2026/groups/3a-nat-2025-2026.json"),
        path_of(&src, "2025-2026/groups/3a-nat-2025-2026 (2).json"),
    )
    .unwrap();
    let misplaced = "2025-2026/exams/los.json";
    fs::copy(
        path_of(&src, "2025-2026/exams/toets-inhaal-1.json"),
        path_of(&src, misplaced),
    )
    .unwrap();
    let stamps = |root: &Path| {
        crate::validate::validate(root)
            .unwrap()
            .issues
            .iter()
            .filter(|i| i.kind == IssueKind::Stamp)
            .count()
    };
    assert!(stamps(&src) >= 1);

    let out = tmp.path().join("out");
    let r = rename_legacy_ids(&src, Some(&out), now()).unwrap();
    assert_eq!(stamps(&out), stamps(&src));
    let inhaal = json(
        &out,
        &format!("2025-2026/exams/{}.json", new_id(&r, "toets-inhaal-1")),
    );
    assert_eq!(integrity::check(&inhaal), StampState::Mismatch);
    assert_eq!(r.notes.len(), 1, "{r:?}");
    assert!(r.notes[0].starts_with(misplaced), "{r:?}");
    // The conflict copies follow their original, so they stay its conflict copies.
    let herk = new_id(&r, "toets-herkansing-1");
    let moved = json(&out, &format!("2025-2026/exams/{herk}-PC-2.json"));
    assert_eq!(moved["id"], herk.as_str());
    assert_eq!(
        moved["parent_id"],
        new_id(&r, "nat-toets-1-2025-2026").as_str()
    );
    assert!(!path_of(&out, copy).exists());
    let group = new_id(&r, "3a-nat-2025-2026");
    let moved = json(&out, &format!("2025-2026/groups/{group} (2).json"));
    assert_eq!(moved["id"], group.as_str());
    // The misplaced exam keeps its name and its id; its parent_id follows the rename.
    let kept = json(&out, misplaced);
    assert_eq!(kept["id"], "toets-inhaal-1");
    assert_eq!(
        kept["parent_id"],
        new_id(&r, "nat-toets-1-2025-2026").as_str()
    );
}

#[test]
fn refuses_a_v4_folder_a_half_converted_one_and_a_full_output() {
    let tmp = tempfile::tempdir().unwrap();
    let src = copy_of_fixture(&tmp.path().join("src"));
    let full = tmp.path().join("full");
    fs::create_dir_all(&full).unwrap();
    fs::write(full.join("x"), b"x").unwrap();
    let err = rename_legacy_ids(&src, Some(&full), now())
        .unwrap_err()
        .to_string();
    assert!(err.contains("is not empty"), "{err}");

    fs::write(src.join(KEY_FILE), b"{}").unwrap();
    let err = rename_legacy_ids(&src, None, now())
        .unwrap_err()
        .to_string();
    assert!(err.contains("half-converted"), "{err}");
    fs::remove_file(src.join(KEY_FILE)).unwrap();

    let config = fs::read_to_string(src.join("config.json")).unwrap();
    fs::write(
        src.join("config.json"),
        config.replace("\"schema_version\": 3", "\"schema_version\": 4"),
    )
    .unwrap();
    let err = rename_legacy_ids(&src, None, now()).unwrap_err();
    assert!(err.to_string().contains("not a plain v3 folder"), "{err}");
}
