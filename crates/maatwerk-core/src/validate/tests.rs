// SPDX-License-Identifier: AGPL-3.0-or-later

//! `validate-data` on the golden folder (`tests/fixtures/folder`, kept plain in git) and on
//! deliberately broken copies of it, each sealed before the check ([`check`]): validate only
//! reads an encrypted, normalised folder (step 54b).

use std::fs;
use std::path::{Path, PathBuf};

use tempfile::TempDir;

use super::*;

fn golden() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/folder")
}

/// A sealed copy of the plain folder `plain`, under this build's key (`seal_in_place`: the
/// golden folder is older data, which `seal_folder` refuses).
fn sealed(plain: &Path) -> (TempDir, PathBuf) {
    let tmp = TempDir::new().unwrap();
    let data = tmp.path().join("data");
    for rel in crate::storage::walk_all(plain).unwrap() {
        let to = data.join(&rel);
        fs::create_dir_all(to.parent().unwrap()).unwrap();
        fs::copy(plain.join(&rel), to).unwrap();
    }
    crate::devtools::seal_in_place(&data, &crate::vault::Kek::builtin()).unwrap();
    (tmp, data)
}

/// [`validate`] on a sealed copy of the plain folder `plain`.
fn check(plain: &Path) -> Result<ValidationReport> {
    let (_tmp, data) = sealed(plain);
    validate(&data)
}

fn copy_tree(from: &Path, to: &Path) {
    fs::create_dir_all(to).unwrap();
    for entry in fs::read_dir(from).unwrap() {
        let entry = entry.unwrap();
        let target = to.join(entry.file_name());
        if entry.file_type().unwrap().is_dir() {
            copy_tree(&entry.path(), &target);
        } else {
            fs::copy(entry.path(), target).unwrap();
        }
    }
}

fn copy() -> (TempDir, PathBuf) {
    let tmp = TempDir::new().unwrap();
    let data = tmp.path().join("data");
    copy_tree(&golden(), &data);
    (tmp, data)
}

fn issues_for<'a>(report: &'a ValidationReport, path: &str) -> Vec<&'a Issue> {
    report.issues.iter().filter(|i| i.path == path).collect()
}

fn has(report: &ValidationReport, kind: IssueKind, path: &str, text: &str) -> bool {
    issues_for(report, path)
        .iter()
        .any(|i| i.kind == kind && i.message.contains(text))
}

#[test]
fn the_golden_folder_has_no_errors_only_its_known_strays() {
    let report = check(&golden()).unwrap();
    assert_eq!(report.schema_version, crate::storage::ENCRYPTED_VERSION);
    assert_eq!(report.errors(), 0, "{:#?}", report.issues);
    let paths: Vec<(&str, IssueKind)> = report
        .issues
        .iter()
        .map(|i| (i.path.as_str(), i.kind))
        .collect();
    assert_eq!(
        paths,
        [
            // The inhaal keeps an older observatie of its own (wisb, jaarlaag 4) that does not
            // fit it (nat, jaarlaag 3): the step 41 lock check reports it.
            ("2025-2026/exams/toets-inhaal-1.json", IssueKind::Reference),
            ("notities.txt", IssueKind::Stray),
            ("opdrachten/images/weg/x.png", IssueKind::Stray),
            ("opdrachten/verweesd.typ", IssueKind::Stray),
        ],
        "{:#?}",
        report.issues
    );
    assert!(report.files_checked > 25);
}

/// M5 decisions 49 and 134: 1 to 5 periodes. What stands above the number is told, and is no error.
#[test]
fn the_folder_with_one_to_five_periodes() {
    let shape = |n: u64| {
        let (_t, data) = copy();
        let path = data.join("school.json");
        let mut school: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        school["periodes"] = n.into();
        fs::write(&path, school.to_string()).unwrap();
        // The folder's exams have no periode: they get 1 to 5 in turn.
        let exams = fs::read_dir(data.join("2025-2026/exams")).unwrap();
        for (i, exam) in exams.enumerate() {
            let path = exam.unwrap().path();
            let mut exam: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
            exam["periode"] = (i as u64 % 5 + 1).into();
            fs::write(&path, exam.to_string()).unwrap();
        }
        let report = check(&data).unwrap();
        assert_eq!(report.errors(), 0, "{n}: {:#?}", report.issues);
        let count = |text: &str| {
            report
                .issues
                .iter()
                .filter(|i| i.message.contains(text))
                .count()
        };
        (
            count("Het aantal periodes"),
            count("het aantal van de school"),
        )
    };
    for n in 1..=5 {
        assert_eq!(shape(n).0, 0, "{n}");
    }
    assert!(shape(1).1 > shape(2).1, "exams above the number");
    assert_eq!(shape(5).1, 0);
    // Not usable: told, and it counts as 5.
    for n in [0, 6] {
        assert_eq!(shape(n), (1, 0), "{n}");
    }
}

/// Step 54b (decision 201): a folder from before 0.47 is refused with the 0.47 advice, nothing
/// else is checked.
#[test]
fn an_older_folder_is_refused_with_the_047_advice() {
    let tmp = tempfile::TempDir::new().unwrap();
    let v1 = tmp.path().join("v1");
    fs::create_dir_all(&v1).unwrap();
    fs::write(v1.join("gebruikers.json"), "[]").unwrap();
    let (_t, unmarked) = encrypted_copy();
    let mut config: Value =
        serde_json::from_slice(&fs::read(unmarked.join("config.json")).unwrap()).unwrap();
    config
        .as_object_mut()
        .unwrap()
        .remove(crate::storage::NORMALISED_MARKER);
    fs::write(unmarked.join("config.json"), config.to_string()).unwrap();
    for (folder, version) in [(v1, 0), (golden(), 3), (unmarked, 4)] {
        let report = validate(&folder).unwrap();
        assert_eq!(report.schema_version, version);
        assert_eq!(report.errors(), 1, "{:#?}", report.issues);
        assert_eq!(report.issues[0].kind, IssueKind::Version);
        assert_eq!(report.issues[0].message, crate::storage::OLDER_FOLDER);
        assert_eq!(report.files_checked, 0);
    }
}

#[test]
fn an_edit_outside_maatwerk_breaks_the_stamp() {
    let (_tmp, data) = copy();
    let rel = "2025-2026/groups/3a-nat-2025-2026.json";
    let text = fs::read_to_string(data.join(rel)).unwrap();
    fs::write(data.join(rel), text.replace("3a nat", "3a nat (hand)")).unwrap();
    let report = check(&data).unwrap();
    assert!(has(&report, IssueKind::Stamp, rel, "stempel klopt niet"));
    // A hand-made file has no stamp at all.
    fs::write(
        data.join("observaties/obs-9.json"),
        r#"{"id":"obs-9","naam":"x"}"#,
    )
    .unwrap();
    let report = check(&data).unwrap();
    assert!(has(
        &report,
        IssueKind::Stamp,
        "observaties/obs-9.json",
        "geen stempel"
    ));
    assert_eq!(report.errors(), 0, "a stamp never blocks");
}

#[test]
fn conflict_copies_and_leftovers_are_strays() {
    let (_tmp, data) = copy();
    let group = "2025-2026/groups/3a-nat-2025-2026.json";
    for name in [
        "2025-2026/groups/3a-nat-2025-2026-LOKAAL12-PC.json",
        "2025-2026/groups/3a-nat-2025-2026 (1).json",
        // The Linux sync clients of docs/install.md (step 16b): OneDrive Client for Linux, rclone.
        "2025-2026/groups/3a-nat-2025-2026-lokaal12-safeBackup-0001.json",
        "2025-2026/groups/3a-nat-2025-2026.json.conflict1",
    ] {
        fs::copy(data.join(group), data.join(name)).unwrap();
    }
    // A temp file left by a crashed write (the sealing leaves temp files out).
    let (_sealed, data) = sealed(&data);
    fs::write(data.join("school.json.4242-1.tmp"), b"x").unwrap();
    let report = validate(&data).unwrap();
    assert!(
        has(
            &report,
            IssueKind::Stray,
            "2025-2026/groups/3a-nat-2025-2026.json.conflict1",
            ""
        ),
        "listed, not read"
    );
    for name in [
        "2025-2026/groups/3a-nat-2025-2026-LOKAAL12-PC.json",
        "2025-2026/groups/3a-nat-2025-2026 (1).json",
        "2025-2026/groups/3a-nat-2025-2026-lokaal12-safeBackup-0001.json",
    ] {
        assert!(
            has(
                &report,
                IssueKind::Stray,
                name,
                &format!("conflictkopie van {group}")
            ),
            "{name}: {:#?}",
            issues_for(&report, name)
        );
    }
    assert!(has(
        &report,
        IssueKind::Stray,
        "school.json.4242-1.tmp",
        "tijdelijk"
    ));
}

#[test]
fn ids_must_match_their_path() {
    let (_tmp, data) = copy();
    fs::rename(
        data.join("observaties/obs-1756713600101.json"),
        data.join("observaties/obs-2.json"),
    )
    .unwrap();
    let report = check(&data).unwrap();
    assert!(has(
        &report,
        IssueKind::Placement,
        "observaties/obs-2.json",
        "\"obs-1756713600101\""
    ));
}

#[test]
fn broken_references_are_listed() {
    let (_tmp, data) = copy();
    fs::remove_file(data.join("opdrachten/opdracht_1756713600200/images/figuur.png")).unwrap();
    fs::remove_file(data.join("opdrachten/opdracht_1756713600201/lib.typ")).unwrap();
    fs::remove_file(data.join("gebruikers/gebr-1756713600000.json")).unwrap();
    fs::remove_file(data.join("2025-2026/exams/nat-toets-1-2025-2026.json")).unwrap();
    let report = check(&data).unwrap();
    assert!(has(
        &report,
        IssueKind::Reference,
        "opdrachten/opdracht_1756713600200/opdracht.typ",
        "images/figuur.png ontbreekt"
    ));
    assert!(has(
        &report,
        IssueKind::Reference,
        "opdrachten/opdracht_1756713600201/opdracht.json",
        "lib.typ ontbreekt"
    ));
    assert!(has(
        &report,
        IssueKind::Reference,
        "2025-2026/groups/3a-nat-2025-2026.json",
        "Docent gebr-1756713600000 bestaat niet"
    ));
    assert!(has(
        &report,
        IssueKind::Reference,
        "2025-2026/scores/nat/1001.json",
        "toets nat-toets-1-2025-2026, die niet bestaat"
    ));
    assert_eq!(report.errors(), 1, "only the missing lib.typ is an error");
}

/// Renames in two steps, so a case-only rename also works on Windows.
fn rename_case(from: &Path, to: &Path) {
    let between = from.with_extension("rename-tmp");
    fs::rename(from, &between).unwrap();
    fs::rename(&between, to).unwrap();
}

#[test]
fn an_image_in_other_case_is_a_warning_with_the_real_name() {
    // A Windows-made folder: the opdracht says images/figuur.png, the file is Figuur.PNG.
    let (_tmp, data) = copy();
    let images = data.join("opdrachten/opdracht_1756713600200/images");
    rename_case(&images.join("figuur.png"), &images.join("Figuur.PNG"));
    let report = check(&data).unwrap();
    let typ = "opdrachten/opdracht_1756713600200/opdracht.typ";
    assert!(has(
        &report,
        IssueKind::Reference,
        typ,
        "Afbeelding images/figuur.png heet anders gespeld: images/Figuur.PNG"
    ));
    assert!(!has(&report, IssueKind::Reference, typ, "ontbreekt"));
    assert_eq!(report.errors(), 0);
}

#[test]
fn corrupt_and_v1_shaped_content_is_reported() {
    let (_tmp, data) = copy();
    fs::write(data.join("school.json"), "{ half").unwrap();
    fs::write(
        data.join("2025-2026/scores/nat/1002.json"),
        r#"{"student_id":1002,"scores":{"nat-toets-1-2025-2026":{"q1":null}}}"#,
    )
    .unwrap();
    let report = check(&data).unwrap();
    assert!(has(
        &report,
        IssueKind::Corrupt,
        "school.json",
        "Geen geldige JSON"
    ));
    let scores = "2025-2026/scores/nat/1002.json";
    assert!(has(
        &report,
        IssueKind::Shape,
        scores,
        "geen getal of tekst"
    ));
    assert!(has(&report, IssueKind::Placement, scores, "student_id"));
}

/// Review 1.0 M13 (05 m2): a file over the read cap is reported, not read into memory.
#[test]
fn a_file_over_the_read_cap_is_reported_unreadable() {
    let (_tmp, data) = sealed(&golden());
    let codec = Codec::for_folder(&data).unwrap();
    let physical = codec
        .physical(&RelPath::parse("school.json").unwrap())
        .unwrap();
    fs::File::create(data.join(physical.as_str()))
        .unwrap()
        .set_len(crate::storage::atomic::MAX_READ_BYTES + 1)
        .unwrap();
    let report = validate(&data).unwrap();
    assert!(has(
        &report,
        IssueKind::Corrupt,
        "school.json",
        "groter dan"
    ));
}

#[test]
fn image_refs_are_found_in_typst_text() {
    let typ = r#"#image("images/a.png", width: 1cm) #image( "images/b c.svg") #image("https://x/y.png") #let image(x) = x"#;
    assert_eq!(image_refs(typ), ["images/a.png", "images/b c.svg"]);
}

#[test]
fn step_7b_files_and_sectie_references_are_checked() {
    let (_tmp, data) = copy();
    let stamp = |v: serde_json::Value| {
        let mut v = v;
        crate::integrity::stamp(&mut v);
        format!("{}\n", serde_json::to_string_pretty(&v).unwrap())
    };
    fs::write(
        data.join("instellingen.json"),
        stamp(serde_json::json!({ "snapshots": { "intervalHours": 24 }, "_meta": { "rev": 1 } })),
    )
    .unwrap();
    fs::create_dir_all(data.join("snapshots")).unwrap();
    fs::write(data.join("snapshots/2026-10-31 0815.zip"), "zip").unwrap();
    let school_path = data.join("school.json");
    let mut school: serde_json::Value =
        serde_json::from_str(&fs::read_to_string(&school_path).unwrap()).unwrap();
    school["secties"] = serde_json::json!({
        "nat": { "voorzitter": "gebr-weg", "secretaris": "gebr-weg2" },
        "bio": { "voorzitter": "admin", "secretaris": "admin" }
    });
    fs::write(&school_path, stamp(school)).unwrap();

    let report = check(&data).unwrap();
    assert!(
        issues_for(&report, "instellingen.json").is_empty(),
        "{report:#?}"
    );
    assert!(issues_for(&report, "snapshots/2026-10-31 0815.zip").is_empty());
    assert!(has(
        &report,
        IssueKind::Reference,
        "school.json",
        "Sectievoorzitter nat: gebruiker gebr-weg bestaat niet"
    ));
    assert!(has(
        &report,
        IssueKind::Reference,
        "school.json",
        "Sectiesecretaris nat: gebruiker gebr-weg2 bestaat niet"
    ));
    assert!(has(
        &report,
        IssueKind::Shape,
        "school.json",
        "Sectiesecretaris bio: admin is ook de sectievoorzitter"
    ));
    assert!(has(
        &report,
        IssueKind::Reference,
        "school.json",
        "Sectiesecretaris bio: admin is geen actieve docent van dit vak"
    ));
}

/// Quirk B24: the reference could give two questions the same id after a deletion; their
/// scores then share one slot. The check reports it as a warning (review 10 M2); nothing is
/// repaired.
#[test]
fn b24_a_repeated_question_id_is_reported() {
    let (_tmp, data) = copy();
    let rel = "2025-2026/exams/nat-toets-1-2025-2026.json";
    let text = fs::read_to_string(data.join(rel)).unwrap();
    fs::write(
        data.join(rel),
        text.replacen(r#""id": "q3""#, r#""id": "q2""#, 1),
    )
    .unwrap();
    let report = check(&data).unwrap();
    assert!(
        has(
            &report,
            IssueKind::Shape,
            rel,
            "Vraag-id q2 komt 2 keer voor"
        ),
        "{:#?}",
        report.issues
    );
    assert_eq!(report.errors(), 0, "{:#?}", report.issues);
}

/// Edits the exam of the fixture as JSON (the stamp breaks, which is only a warning).
fn edit_exam(data: &Path, rel: &str, change: impl FnOnce(&mut serde_json::Map<String, Value>)) {
    let mut exam: Value = serde_json::from_slice(&fs::read(data.join(rel)).unwrap()).unwrap();
    change(exam.as_object_mut().unwrap());
    fs::write(data.join(rel), serde_json::to_vec_pretty(&exam).unwrap()).unwrap();
}

#[test]
fn a_diagnostic_test_may_keep_its_weging_se() {
    // The app keeps it: it applies only with PTA, and unticking D brings it back (review 20 M1).
    let (_tmp, data) = copy();
    let rel = "2025-2026/exams/nat-toets-1-2025-2026.json";
    edit_exam(&data, rel, |e| {
        e.insert("diagnostic".into(), true.into());
        e.insert("type".into(), "regular".into());
        e.insert("weging".into(), 0.into());
        e.insert("weging_se".into(), 1.into());
    });
    let report = check(&data).unwrap();
    assert!(
        !report
            .issues
            .iter()
            .any(|i| i.message.contains("heeft een weging")),
        "{:?}",
        report.issues
    );
}

#[test]
fn an_overwritten_grade_outside_1_to_10_is_reported() {
    // Review 1.0 m36 (decision 222): it counts as stored, so it must be found.
    let (_tmp, data) = copy();
    let dir = data.join("2025-2026/scores/nat");
    let file = fs::read_dir(&dir).unwrap().next().unwrap().unwrap().path();
    let mut rec: Value = serde_json::from_slice(&fs::read(&file).unwrap()).unwrap();
    rec["overrides"] = serde_json::json!({
        "nat-toets-1-2025-2026": {"cijfer": 65},
        "x1": {"cijfer": 0.9}, "x2": {"cijfer": 1}, "x3": {"cijfer": 10.0},
        "x4": {"cijfer": "65"}, "x5": {"cijfer": null}
    });
    fs::write(&file, rec.to_string()).unwrap();
    let report = check(&data).unwrap();
    let texts: Vec<&str> = report
        .issues
        .iter()
        .map(|i| i.message.as_str())
        .filter(|m| m.starts_with("Overschreven cijfer"))
        .collect();
    assert_eq!(
        texts,
        [
            "Overschreven cijfer 65 van toets nat-toets-1-2025-2026 ligt buiten 1,0 tot 10,0: \
             het telt wel mee",
            "Overschreven cijfer 0,9 van toets x1 ligt buiten 1,0 tot 10,0: het telt wel mee",
        ]
    );
    assert_eq!(
        report
            .issues
            .iter()
            .filter(|i| i.message.starts_with("Overschreven"))
            .map(|i| i.severity)
            .collect::<Vec<_>>(),
        [Severity::Warning; 2]
    );
}

#[test]
fn resits_of_resits_are_reported() {
    // Review 1.0 m37 (decision 223): the app writes only resits of an original.
    const DIR: &str = "2025-2026/exams";
    let report_with = |parents: &[(&str, &str)]| {
        let (_tmp, data) = copy();
        let original = fs::read(data.join(DIR).join("nat-toets-1-2025-2026.json")).unwrap();
        for (id, parent) in parents {
            let mut exam: Value = serde_json::from_slice(&original).unwrap();
            exam["id"] = (*id).into();
            exam["parent_id"] = (*parent).into();
            fs::write(data.join(DIR).join(format!("{id}.json")), exam.to_string()).unwrap();
        }
        check(&data).unwrap()
    };
    let chain = report_with(&[("r1", "nat-toets-1-2025-2026"), ("r2", "r1"), ("r3", "r2")]);
    let texts = |report: &ValidationReport, id: &str| -> Vec<String> {
        issues_for(report, &format!("{DIR}/{id}.json"))
            .iter()
            .filter(|i| i.message.contains("erkansing of inhaal"))
            .map(|i| i.message.clone())
            .collect()
    };
    assert!(texts(&chain, "r1").is_empty());
    for (id, parent) in [("r2", "r1"), ("r3", "r2")] {
        assert_eq!(
            texts(&chain, id),
            [format!(
                "Herkansing of inhaal van {parent}, die zelf een herkansing of inhaal is: telt mee \
                 bij de oorspronkelijke toets nat-toets-1-2025-2026"
            )]
        );
    }
    // Ultrareview 1.0 (3): the original is gone; weight and type come from the oldest test that
    // is there (`maatwerk_grades::attempts`), so that one is named too.
    let cut = report_with(&[("r1", "weg"), ("r2", "r1"), ("r3", "r2")]);
    assert!(texts(&cut, "r1").is_empty());
    for (id, parent) in [("r2", "r1"), ("r3", "r2")] {
        assert_eq!(
            texts(&cut, id),
            [format!(
                "Herkansing of inhaal van {parent}, die zelf een herkansing of inhaal is: de \
                 oorspronkelijke toets weg bestaat niet, dus weging en type komen van toets r1"
            )]
        );
    }
    let odd = report_with(&[("s", "s"), ("a", "b"), ("b", "a"), ("c", "a")]);
    assert_eq!(
        texts(&odd, "s"),
        ["Herkansing of inhaal van zichzelf: telt als een gewone toets"]
    );
    for (id, parent) in [("a", "b"), ("b", "a"), ("c", "a")] {
        assert_eq!(
            texts(&odd, id),
            [format!(
                "Herkansing of inhaal van {parent}, maar zonder oorspronkelijke toets (een kring): \
                 telt niet mee in het jaargemiddelde"
            )]
        );
    }
    assert!(
        chain
            .issues
            .iter()
            .all(|i| !i.message.contains("bestaat niet"))
    );
}

#[test]
fn step_46_the_opdrachten_filter_is_a_valid_exam_field() {
    // F-36 (review 46 m5): the additive `opdrachtenFilter` of Opdrachten genereren. Editing the
    // file here breaks its stamp; nothing else may be reported for it.
    let rel = "2025-2026/exams/nat-toets-1-2025-2026.json";
    let (_tmp, data) = copy();
    edit_exam(&data, rel, |e| {
        e.insert(
            "opdrachtenFilter".into(),
            serde_json::json!({ "negeerJaarlaag": true, "negeerObservatie": true }),
        );
    });
    let report = check(&data).unwrap();
    let issues = issues_for(&report, rel);
    assert!(
        issues.iter().all(|i| i.kind == IssueKind::Stamp),
        "{issues:#?}"
    );
}

#[test]
fn step_18_exam_fields_are_checked() {
    let (_tmp, data) = copy();
    let rel = "2025-2026/exams/nat-toets-1-2025-2026.json";
    edit_exam(&data, rel, |e| {
        e.insert("kind".into(), "PO".into());
        e.insert("diagnostic".into(), true.into());
        e.insert("type".into(), "pta".into());
        e.insert("weging".into(), 2.into());
        e.insert("obs_from_parent".into(), true.into());
        e.insert(
            "opdrachtenVraag".into(),
            serde_json::json!([
                { "id": "c1", "vraag": "q2", "onder": 1, "opdrachten": ["opdracht_1756713600200"] },
                { "id": "c2", "vraag": "q9", "onder": 2, "opdrachten": ["weg"] },
                { "vraag": "q1" }
            ]),
        );
    });
    let report = check(&data).unwrap();
    for (kind, text) in [
        (IssueKind::Shape, "Soort toets \"PO\" is niet"),
        (
            IssueKind::Shape,
            "diagnostische toets kan geen PTA-toets zijn",
        ),
        (IssueKind::Shape, "telt niet mee, maar heeft een weging"),
        (IssueKind::Shape, "dit is geen inhaal of herkansing"),
        (
            IssueKind::Reference,
            "opdrachtenVraag: vraag q9 bestaat niet",
        ),
        (
            IssueKind::Reference,
            "Opdracht weg (bij een vraag) bestaat niet",
        ),
        (IssueKind::Shape, "opdrachtenVraag: onvolledige koppeling"),
    ] {
        assert!(
            has(&report, kind, rel, text),
            "{text}: {:#?}",
            report.issues
        );
    }
    assert!(!has(&report, IssueKind::Reference, rel, "vraag q2"));

    let resit = "2025-2026/exams/toets-herkansing-1.json";
    let clean = check(&copy().1).unwrap();
    assert!(issues_for(&clean, resit).is_empty(), "{:#?}", clean.issues);
}

#[test]
fn review_18_m6_a_windows_made_images_folder_is_in_use() {
    let (_tmp, data) = copy();
    fs::rename(data.join("afbeeldingen"), data.join("tmp")).unwrap();
    fs::rename(data.join("tmp"), data.join("Afbeeldingen")).unwrap();
    let report = check(&data).unwrap();
    assert!(
        !report
            .issues
            .iter()
            .any(|i| i.path.starts_with("Afbeeldingen/")),
        "{:#?}",
        report.issues
    );
}

#[test]
fn step_19_values_the_grade_rules_read_past_are_warnings() {
    let (_tmp, data) = copy();
    let rel = "2025-2026/exams/nat-toets-1-2025-2026.json";
    edit_exam(&data, rel, |e| {
        e.insert("weging".into(), (-1).into());
        e.insert("weging_se".into(), "x".into());
        let questions = e.get_mut("questions").unwrap().as_array_mut().unwrap();
        questions[0]["rtti"] = "X".into();
        questions[1]["kind"] = "raar".into();
    });
    let report = check(&data).unwrap();
    for message in [
        "Negatieve weging -1: de toets telt niet mee",
        "weging_se \"x\" is geen getal: telt als 1",
        "Vraag q1: onbekende RTTI-categorie X: telt wel mee voor het cijfer, niet voor RTTI",
        "Vraag q2: onbekend soort vraag \"raar\": telt als gewone vraag",
    ] {
        assert!(
            has(&report, IssueKind::Shape, rel, message),
            "{message}: {:#?}",
            report.issues
        );
    }
    assert_eq!(report.errors(), 0, "{:#?}", report.issues);
}

/// Review 1.0 m32: the n-term and the question maxima as the grade rules read them.
#[test]
fn n_term_and_max_points_are_checked() {
    let (_tmp, data) = copy();
    let rel = "2025-2026/exams/nat-toets-1-2025-2026.json";
    let set = |n_term: Value, maxima: [Option<Value>; 3]| {
        edit_exam(&data, rel, |e| {
            e.insert("n_term".into(), n_term);
            let questions = e.get_mut("questions").unwrap().as_array_mut().unwrap();
            for (q, max) in questions.iter_mut().zip(maxima) {
                let q = q.as_object_mut().unwrap();
                match max {
                    Some(m) => q.insert("max_points".into(), m),
                    None => q.remove("max_points"),
                };
            }
        });
        check(&data).unwrap()
    };
    let report = set(
        serde_json::json!(7),
        [
            Some(serde_json::json!(-2)),
            None,
            Some(serde_json::json!("x")),
        ],
    );
    for message in [
        "n_term 7 ligt buiten 0 tot 3",
        "Vraag q1: negatieve max_points -2",
        "Vraag q2: geen max_points: telt als 0",
        "Vraag q3: max_points \"x\" is geen getal: telt als 0",
    ] {
        assert!(
            has(&report, IssueKind::Shape, rel, message),
            "{message}: {:#?}",
            report.issues
        );
    }
    assert_eq!(report.errors(), 0, "{:#?}", report.issues);
    let report = set(serde_json::json!("inf"), [None, None, None]);
    assert!(has(
        &report,
        IssueKind::Shape,
        rel,
        "n_term \"inf\" is geen getal: telt als 1"
    ));
    // A numeric string reads as its number (as the grade rules read it); 0 and 3 are in range.
    let numbers = || Some(serde_json::json!("2"));
    for n in [
        serde_json::json!("1.5"),
        serde_json::json!(0),
        serde_json::json!(3),
    ] {
        let report = set(n, [numbers(), numbers(), numbers()]);
        assert!(
            !issues_for(&report, rel)
                .iter()
                .any(|i| i.message.contains("n_term") || i.message.contains("max_points")),
            "{:#?}",
            report.issues
        );
    }
}

/// Review 1.0 n26: an unusable `gemiddelden` or `snapshots` value in `instellingen.json` is
/// named, not silently the default.
#[test]
fn instellingen_values_that_fall_back_are_warnings() {
    let (_tmp, data) = copy();
    let rel = "instellingen.json";
    fs::write(
        data.join(rel),
        serde_json::json!({
            "gemiddelden": { "r": { "methode": "afkappen", "decimalen": 0 }, "se": "x" },
            "snapshots": { "daily": 3, "monthly": -1 }
        })
        .to_string(),
    )
    .unwrap();
    let report = check(&data).unwrap();
    let messages: Vec<&str> = issues_for(&report, rel)
        .iter()
        .filter(|i| i.kind == IssueKind::Shape)
        .map(|i| i.message.as_str())
        .collect();
    assert_eq!(
        messages,
        [
            "gemiddelden.se is onbruikbaar: telt als afronden op 1 decimaal",
            "snapshots.monthly is geen geheel getal van 0 tot 1200: telt als 12"
        ]
    );
}

/// Review 1.0 n26: a name that is not valid Unicode is listed, not silently skipped. Skipped
/// where the file system refuses such a name (macOS).
#[test]
fn a_name_that_is_not_unicode_is_a_stray() {
    let (_tmp, data) = sealed(&golden());
    #[cfg(windows)]
    let name = {
        use std::os::windows::ffi::OsStringExt;
        std::ffi::OsString::from_wide(&[0x0062, 0xD800, 0x0061])
    };
    #[cfg(unix)]
    let name = {
        use std::os::unix::ffi::OsStrExt;
        std::ffi::OsStr::from_bytes(b"b\xffa").to_owned()
    };
    if fs::write(data.join("opdrachten").join(&name), b"x").is_err() {
        return;
    }
    let report = validate(&data).unwrap();
    assert!(
        has(
            &report,
            IssueKind::Stray,
            "opdrachten/b\u{FFFD}a",
            "niet kan lezen"
        ),
        "{:#?}",
        report.issues
    );
}

#[test]
fn po_grading_in_score_files_is_checked() {
    // Step 23: `po[examId]` names an exam, is an object, its lines are lists of valid lines.
    let (_tmp, data) = copy();
    let rel = "2025-2026/scores/nat/1001.json";
    let t = "nat-toets-1-2025-2026";
    fs::write(
        data.join(rel),
        serde_json::json!({"student_id": "1001", "scores": {}, "po": {
            "po-weg": {},
            t: {"groupLines": "x", "ownLines": [
                {"label": "Goed", "value": 0.5}, {"label": "Te veel", "value": 0.25},
                {"label": "Leeg"}, 3, ["x".repeat(100)]
            ]}
        }})
        .to_string(),
    )
    .unwrap();
    let report = check(&data).unwrap();
    for (kind, message) in [
        (
            IssueKind::Reference,
            "Scores voor toets po-weg, die niet bestaat",
        ),
        (
            IssueKind::Shape,
            "PO-beoordeling van nat-toets-1-2025-2026: groupLines is geen lijst",
        ),
        (
            IssueKind::Shape,
            "PO-beoordeling van nat-toets-1-2025-2026: bonus/malus \"Te veel\" telt niet mee (één decimaal, van −9,0 tot +9,0, niet 0)",
        ),
        (
            IssueKind::Shape,
            "PO-beoordeling van nat-toets-1-2025-2026: bonus/malus \"Leeg\" telt niet mee (één decimaal, van −9,0 tot +9,0, niet 0)",
        ),
        (
            IssueKind::Shape,
            "PO-beoordeling van nat-toets-1-2025-2026: bonus/malus 3 is geen regel",
        ),
    ] {
        assert!(
            has(&report, kind, rel, message),
            "{message}: {:#?}",
            report.issues
        );
    }
    assert!(!report.issues.iter().any(|i| i.message.contains("\"Goed\"")));
    // Review 1.0 m33: a long value is named briefly.
    assert!(
        has(&report, IssueKind::Shape, rel, "bonus/malus [\"xxx"),
        "{:#?}",
        report.issues
    );
    assert!(
        !report
            .issues
            .iter()
            .any(|i| i.message.contains(&"x".repeat(61)))
    );
    fs::write(
        data.join(rel),
        serde_json::json!({"student_id": "1001", "po": {t: 1}}).to_string(),
    )
    .unwrap();
    let report = check(&data).unwrap();
    assert!(has(
        &report,
        IssueKind::Shape,
        rel,
        "PO-beoordeling van nat-toets-1-2025-2026 is geen object"
    ));
}

#[test]
fn po_exams_and_their_projectgroepen_are_checked() {
    // Step 22: rubric, no questions, projectgroepen of existing students, each placed once.
    let (_tmp, data) = copy();
    let write = |rel: &str, v: serde_json::Value| {
        fs::write(data.join(rel), serde_json::to_string_pretty(&v).unwrap()).unwrap();
    };
    write(
        "2025-2026/exams/po-1.json",
        serde_json::json!({"id": "po-1", "kind": "po", "subject": "nat",
        "questions": [{"id": "q1", "max_points": 1, "rtti": "R"}],
        "projectgroepen": [
            {"id": "g1", "naam": "Valtoren", "student_ids": ["1001", "9999"]},
            {"id": "g1", "student_ids": ["1001", 1002]},
            {"naam": "zonder id", "student_ids": []},
            {"id": "g3", "student_ids": "1002"}
        ]}),
    );
    write(
        "2025-2026/exams/po-2.json",
        serde_json::json!({"id": "po-2", "kind": "po", "subject": "nat",
            "projectgroepen": {"g1": []}}),
    );
    write(
        "2025-2026/exams/t-9.json",
        serde_json::json!({"id": "t-9", "kind": "toets", "subject": "nat", "questions": [],
            "projectgroepen": []}),
    );
    let report = check(&data).unwrap();
    let p1 = "2025-2026/exams/po-1.json";
    for (kind, message) in [
        (
            IssueKind::Shape,
            "PO zonder rubric: er wordt geen cijfer berekend",
        ),
        (
            IssueKind::Shape,
            "PO met vragen: die tellen niet mee, het cijfer komt uit de rubric",
        ),
        (
            IssueKind::Reference,
            "Projectgroep g1: leerling 9999 bestaat niet",
        ),
        (IssueKind::Shape, "Projectgroep g1 staat er twee keer in"),
        (
            IssueKind::Shape,
            "Leerling 1001 zit in twee projectgroepen (g1 en g1)",
        ),
        (
            IssueKind::Shape,
            "Projectgroep g1: leerlingnummer 1002 is geen tekst",
        ),
        (
            IssueKind::Shape,
            "Projectgroep zonder id: {\"naam\":\"zonder id\",\"student_ids\":[]}",
        ),
        (
            IssueKind::Shape,
            "Projectgroep g3: student_ids is geen lijst",
        ),
    ] {
        assert!(
            has(&report, kind, p1, message),
            "{message}: {:#?}",
            report.issues
        );
    }
    assert!(has(
        &report,
        IssueKind::Shape,
        "2025-2026/exams/po-2.json",
        "projectgroepen is geen lijst"
    ));
    assert!(has(
        &report,
        IssueKind::Shape,
        "2025-2026/exams/t-9.json",
        "Projectgroepen bij een toets: ze tellen niet mee"
    ));
}

#[test]
fn rubrics_toetstypes_and_rubric_references_are_checked() {
    let (_tmp, data) = copy();
    let write = |rel: &str, v: serde_json::Value| {
        let path = data.join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, serde_json::to_string_pretty(&v).unwrap()).unwrap();
    };
    write(
        "observaties/obs-po.json",
        serde_json::json!({"id": "obs-po", "naam": "Bron", "toetstypes": ["po"]}),
    );
    write(
        "observaties/obs-x.json",
        serde_json::json!({"id": "obs-x", "naam": "X", "toetstypes": []}),
    );
    let levels = serde_json::json!([
        {"min": 0, "max": 1, "uitleg": "a"}, {"min": 2, "max": 4, "uitleg": "b"}
    ]);
    write(
        "rubrics/r1.json",
        serde_json::json!({
            "id": "r1", "naam": "Verslag", "subject": "nat", "schoolsoort": ["Havo"],
            "jaarlagen": ["4"], "obs_ids": ["obs-po", "obs-1756713600100", "obs-weg"],
            "categories": [{"id": "a", "naam": "Theorie", "max": 4, "soort": "normaal",
                            "obs_ids": ["obs-po"], "niveaus": levels}]
        }),
    );
    write(
        "rubrics/r2.json",
        serde_json::json!({
            "id": "r2", "naam": "Kapot", "subject": "nat", "schoolsoort": ["Havo"],
            "jaarlagen": ["4"],
            "categories": [{"id": "a", "naam": "Theorie", "max": 5, "niveaus": levels}]
        }),
    );
    write(
        "2025-2026/exams/po-1.json",
        serde_json::json!({"id": "po-1", "kind": "po", "subject": "nat", "rubric_id": "r9"}),
    );
    let report = check(&data).unwrap();
    let r1 = "rubrics/r1.json";
    assert!(has(
        &report,
        IssueKind::Reference,
        r1,
        "Observatie obs-weg bestaat niet"
    ));
    assert!(has(
        &report,
        IssueKind::Reference,
        r1,
        "Observatie obs-1756713600100 is geen PO-observatie"
    ));
    assert!(
        !issues_for(&report, r1)
            .iter()
            .any(|i| i.message.contains("obs-po")),
        "{:#?}",
        report.issues
    );
    assert!(has(
        &report,
        IssueKind::Shape,
        "rubrics/r2.json",
        "Theorie: Niet gedekt: 5"
    ));
    assert!(has(
        &report,
        IssueKind::Shape,
        "observaties/obs-x.json",
        "Toetstype [] onbekend"
    ));
    assert!(has(
        &report,
        IssueKind::Reference,
        "2025-2026/exams/po-1.json",
        "Rubric r9 bestaat niet"
    ));
    // A rubric file named after another id is misplaced.
    write("rubrics/r3.json", serde_json::json!({"id": "r1"}));
    let report = check(&data).unwrap();
    assert!(
        issues_for(&report, "rubrics/r3.json")
            .iter()
            .any(|i| i.kind == IssueKind::Placement)
    );
}

#[test]
fn po_leftovers_and_odd_references_are_warned_about() {
    // Review 22 n5 and 22, review 23 n4 (step 37).
    let (_tmp, data) = copy();
    let exam = |v: serde_json::Value| v.to_string();
    let exams = data.join("2025-2026/exams");
    fs::write(
        exams.join("po-x.json"),
        exam(
            serde_json::json!({"id": "po-x", "title": "PO X", "subject": "nat", "kind": "po",
            "rubric_id": "r-a", "rubric": {"id": "r-a"}, "questions": [],
            "projectgroepen": [{"id": "pg1", "student_ids": ["1001"]}]}),
        ),
    )
    .unwrap();
    fs::write(
        exams.join("po-x-h.json"),
        exam(
            serde_json::json!({"id": "po-x-h", "title": "PO X herkansing", "subject": "nat",
            "kind": "po", "parent_id": "po-x", "rubric_id": "r-b", "questions": [],
            "projectgroepen": []}),
        ),
    )
    .unwrap();
    let scores = data.join("2025-2026/scores/nat");
    // 1002: PO scores but in no projectgroep of po-x.
    fs::write(
        scores.join("1002.json"),
        serde_json::json!({"student_id": "1002", "scores": {"po-x": {"c1": 3}}}).to_string(),
    )
    .unwrap();
    // 1001: a PO grading under a test's id.
    let t = "nat-toets-1-2025-2026";
    fs::write(
        scores.join("1001.json"),
        serde_json::json!({"student_id": "1001", "scores": {"po-x": {"c1": 2}},
            "po": {"po-x": {"projectgroep": "pg1"}, t: {"projectgroep": "pg1"}}})
        .to_string(),
    )
    .unwrap();
    let report = check(&data).unwrap();
    for (path, message) in [
        (
            "2025-2026/exams/po-x.json",
            "Bevat een veld rubric, dat nooit gelezen wordt",
        ),
        (
            "2025-2026/exams/po-x-h.json",
            "Andere rubric (r-b) dan het origineel po-x (r-a)",
        ),
        (
            "2025-2026/scores/nat/1002.json",
            "Scores voor PO po-x, maar de leerling zit in geen projectgroep",
        ),
        (
            "2025-2026/scores/nat/1001.json",
            "PO-beoordeling bij toets nat-toets-1-2025-2026",
        ),
    ] {
        // A reference to another file is a Reference issue (review 37 n5); a stray field a Shape.
        let kind = if message.starts_with("Bevat een veld") {
            IssueKind::Shape
        } else {
            IssueKind::Reference
        };
        assert!(
            has(&report, kind, path, message),
            "{message}: {:#?}",
            report.issues
        );
    }
    // 1001 is in pg1: its PO scores are fine.
    assert!(
        !issues_for(&report, "2025-2026/scores/nat/1001.json")
            .iter()
            .any(|i| i.message.contains("geen projectgroep"))
    );
}

/// Review 18 n4: a message names a value briefly, not as the whole JSON object.
#[test]
fn messages_name_values_briefly() {
    assert_eq!(
        super::brief(&serde_json::json!({"id": "k1", "vraag": null, "x": [1, 2, 3]})),
        "(id k1)"
    );
    assert_eq!(super::brief(&serde_json::json!("x")), "\"x\"");
    let long = super::brief(&serde_json::json!({ "tekst": "a".repeat(200) }));
    assert!(long.ends_with('…') && long.chars().count() == 61, "{long}");
}

/// Review 7a n4: a file whose name starts like another file's is a conflict copy only when it
/// holds that file's id (OneDrive copies the content). Another id is a misplaced file.
#[test]
fn a_misplaced_file_is_not_called_a_conflict_copy() {
    let (_tmp, data) = copy();
    let group = "2025-2026/groups/3a-nat-2025-2026.json";
    let mut other: serde_json::Value =
        serde_json::from_slice(&fs::read(data.join(group)).unwrap()).unwrap();
    other["id"] = serde_json::json!("4b-bio-2025-2026");
    let name = "2025-2026/groups/3a-nat-2025-2026-b.json";
    fs::write(data.join(name), serde_json::to_vec_pretty(&other).unwrap()).unwrap();
    let report = check(&data).unwrap();
    assert!(
        !has(&report, IssueKind::Stray, name, "conflictkopie"),
        "{:#?}",
        issues_for(&report, name)
    );
    assert!(
        has(&report, IssueKind::Placement, name, "4b-bio-2025-2026"),
        "{:#?}",
        issues_for(&report, name)
    );
}

/// Edit locks (step 41, edit-locks.md section 5 "Other PCs"): what another PC wrote around a
/// lock is reported, never fixed.
#[test]
fn lock_violations_from_another_pc_are_reported() {
    let (_tmp, data) = copy();
    let write = |rel: &str, v: serde_json::Value| {
        let path = data.join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, serde_json::to_string_pretty(&v).unwrap()).unwrap();
    };
    let clean = check(&data).unwrap();
    let levels = serde_json::json!([
        {"min": 0, "max": 1, "uitleg": "a"}, {"min": 2, "max": 4, "uitleg": "b"}
    ]);
    write(
        "rubrics/r1.json",
        serde_json::json!({
            "id": "r1", "naam": "Verslag", "subject": "nat", "schoolsoort": ["Havo"],
            "jaarlagen": ["4"], "obs_ids": ["obs-1756713600100"],
            "categories": [{"id": "a", "naam": "Theorie", "max": 4, "soort": "normaal",
                            "niveaus": levels}]
        }),
    );
    write(
        "2025-2026/exams/po-1.json",
        serde_json::json!({"id": "po-1", "kind": "po", "diagnostic": false, "title": "PO", "subject": "nat",
                           "jaarlaag": "3", "schoolsoort": ["Vwo"], "rubric_id": "r1"}),
    );
    // A shared schoolsoort is enough, as the PO form offers rubrics (`matchingRubrics`).
    write(
        "2025-2026/exams/po-2.json",
        serde_json::json!({"id": "po-2", "kind": "po", "diagnostic": false, "title": "PO 2", "subject": "nat",
                           "jaarlaag": "4", "schoolsoort": ["Havo", "Vwo"], "rubric_id": "r1"}),
    );
    let toets = "2025-2026/exams/nat-toets-1-2025-2026.json";
    edit_exam(&data, toets, |e| {
        e.insert("jaarlaag".into(), "4".into());
    });
    let score = "2025-2026/scores/nat/1001.json";
    edit_exam(&data, score, |r| {
        let scores = r.entry("scores").or_insert(serde_json::json!({}));
        scores["nat-toets-1-2025-2026"]["q9"] = serde_json::json!(1);
    });
    let report = check(&data).unwrap();
    let po = "2025-2026/exams/po-1.json";
    assert!(
        has(&report, IssueKind::Reference, po, "jaarlaag 3, Vwo"),
        "{:#?}",
        issues_for(&report, po)
    );
    assert!(
        !issues_for(&report, "2025-2026/exams/po-2.json")
            .iter()
            .any(|i| i.message.contains("past niet")),
        "{:#?}",
        report.issues
    );
    assert!(has(
        &report,
        IssueKind::Reference,
        toets,
        "Observatie obs-1756713600100"
    ));
    assert!(has(&report, IssueKind::Reference, toets, "jaarlaag 4"));
    // A rubric may use any PO observatie (the rubric editor offers them all): no scope report.
    assert!(
        !issues_for(&report, "rubrics/r1.json")
            .iter()
            .any(|i| i.message.contains("past niet")),
        "{:#?}",
        report.issues
    );
    assert!(
        has(&report, IssueKind::Reference, score, "vraag q9"),
        "{:#?}",
        issues_for(&report, score)
    );
    // Warnings only: nothing becomes an error.
    assert_eq!(report.errors(), clean.errors());
}

/// The golden folder encrypted (step 41b): every file written through an encrypted `Storage`
/// with its exact bytes, `config.json` with the encrypted schema version.
fn encrypted_copy() -> (TempDir, PathBuf) {
    let tmp = TempDir::new().unwrap();
    let data = tmp.path().join("data");
    fs::create_dir_all(&data).unwrap();
    crate::storage::init_encrypted(&data).unwrap();
    let golden = golden();
    let storage =
        crate::storage::Storage::open_with_lock_dir(&data, &tmp.path().join("locks")).unwrap();
    // The golden config with the encrypted version, stamped as Maatwerk writes it.
    let mut config: Value =
        serde_json::from_slice(&fs::read(golden.join("config.json")).unwrap()).unwrap();
    config["schema_version"] = crate::storage::ENCRYPTED_VERSION.into();
    config[crate::storage::NORMALISED_MARKER] = true.into();
    storage
        .write_json(
            &RelPath::parse("config.json").unwrap(),
            &config,
            crate::storage::Expect::Any,
        )
        .unwrap();
    for rel in crate::storage::walk_all(&golden).unwrap() {
        if rel == "config.json" {
            continue;
        }
        let bytes = fs::read(golden.join(&rel)).unwrap();
        storage
            .write_bytes(
                &RelPath::parse(&rel).unwrap(),
                &bytes,
                crate::storage::Expect::Any,
            )
            .unwrap();
    }
    (tmp, data)
}

#[test]
fn an_encrypted_folder_is_checked_on_its_logical_files() {
    let plain = check(&golden()).unwrap();
    let (_t, data) = encrypted_copy();
    let report = validate(&data).unwrap();
    assert_eq!(report.schema_version, crate::storage::ENCRYPTED_VERSION);
    // The same findings as the sealed golden folder.
    assert_eq!(report.issues, plain.issues);
    // Written through Storage or sealed by the developer tool: the same files.
    assert_eq!(report.files_checked, plain.files_checked);

    // A conflict copy, a plain leftover and a swapped file.
    let codec = Codec::for_folder(&data).unwrap();
    let physical = |rel: &str| {
        let p = codec.physical(&RelPath::parse(rel).unwrap()).unwrap();
        data.join(p.as_str())
    };
    let user = "gebruikers/admin.json";
    let copy = physical(user).with_file_name(format!(
        "{}-LAPTOP.mwk",
        physical(user).file_stem().unwrap().to_str().unwrap()
    ));
    fs::copy(physical(user), &copy).unwrap();
    fs::write(data.join("gebruikers/oud.json"), b"{}").unwrap();
    fs::copy(physical(user), physical("school.json")).unwrap();
    let report = validate(&data).unwrap();
    let copy_rel = format!("gebruikers/{}", copy.file_name().unwrap().to_str().unwrap());
    assert!(has(
        &report,
        IssueKind::Stray,
        &copy_rel,
        "conflictkopie van gebruikers/admin.json"
    ));
    assert!(has(
        &report,
        IssueKind::Stray,
        "gebruikers/oud.json",
        "niet gebruikt"
    ));
    assert!(has(
        &report,
        IssueKind::Tampered,
        "school.json",
        "opent niet"
    ));
}

#[test]
fn a_total_exam_has_no_rtti_warning_and_its_shape_is_checked() {
    // Step 47 (decision 99): P, B, D without RTTI is fine; anything else is a warning.
    let (_tmp, data) = copy();
    let rel = "2025-2026/exams/nat-toets-1-2025-2026.json";
    let pbd = serde_json::json!([
        {"id": "P", "max_points": 28, "rtti": "", "kind": "normal"},
        {"id": "B", "max_points": 4, "rtti": "", "kind": "bonus"},
        {"id": "D", "max_points": 0, "rtti": "", "kind": "diag"}
    ]);
    edit_exam(&data, rel, |e| {
        e.insert("structureMode".into(), "total".into());
        e.insert("questions".into(), pbd.clone());
    });
    let report = check(&data).unwrap();
    assert!(
        !has(&report, IssueKind::Shape, rel, "RTTI-categorie"),
        "{:#?}",
        report.issues
    );
    assert!(
        !has(&report, IssueKind::Shape, rel, "puntentotaal"),
        "{:#?}",
        report.issues
    );
    edit_exam(&data, rel, |e| {
        e.get_mut("questions").unwrap()[1]["kind"] = "normal".into();
    });
    let report = check(&data).unwrap();
    assert!(
        has(&report, IssueKind::Shape, rel, "alleen een puntentotaal"),
        "{:#?}",
        report.issues
    );
}

/// Step 48: message files are placed by id, parse as messages, name existing authors and quotes;
/// a thread whose exam or opdracht is gone is reported once.
#[test]
fn berichten_are_checked() {
    let (_tmp, data) = copy();
    let put = |rel: &str, v: serde_json::Value| {
        let path = data.join(rel);
        fs::create_dir_all(path.parent().unwrap()).unwrap();
        fs::write(path, v.to_string()).unwrap();
    };
    let msg = |id: &str, author: &str| {
        serde_json::json!({ "id": id, "author": author, "createdAt": "2026-12-05T10:00:00.000Z",
                            "text": "Hoi", "tags": [] })
    };
    let toets = "berichten/toets_2025-2026_nat-toets-1-2025-2026";
    put(&format!("{toets}/m1.json"), msg("m1", "admin"));
    let mut quote = msg("m2", "weg");
    quote["quoteOf"] = "m9".into();
    put(&format!("{toets}/m2.json"), quote);
    put(&format!("{toets}/m3.json"), msg("m4", "admin"));
    // A sync client's conflict copy of m1 (step 48b): reported, not shown by the app.
    put(&format!("{toets}/m1-DESKTOP-PC2.json"), msg("m1", "admin"));
    put(
        &format!("{toets}/m5.json"),
        serde_json::json!({ "id": "m5" }),
    );
    let opdracht = "berichten/opdracht_opdracht_1756713600200";
    put(&format!("{opdracht}/m1.json"), msg("m1", "admin"));
    put("berichten/opdracht_weg/m1.json", msg("m1", "admin"));
    // Step 51: a rubric thread is placed; one whose rubric is gone is reported.
    put("berichten/rubric_weg/m1.json", msg("m1", "admin"));
    put("berichten/onzin/m1.json", msg("m1", "admin"));

    let report = check(&data).unwrap();
    assert!(
        issues_for(&report, &format!("{toets}/m1.json"))
            .iter()
            .all(|i| i.kind == IssueKind::Stamp)
    );
    let m2 = format!("{toets}/m2.json");
    assert!(has(
        &report,
        IssueKind::Reference,
        &m2,
        "Schrijver weg bestaat niet"
    ));
    assert!(has(&report, IssueKind::Reference, &m2, "(m9) ontbreekt"));
    assert!(has(
        &report,
        IssueKind::Placement,
        &format!("{toets}/m3.json"),
        "id in het bestand"
    ));
    assert!(has(
        &report,
        IssueKind::Stray,
        &format!("{toets}/m1-DESKTOP-PC2.json"),
        &format!("conflictkopie van {toets}/m1.json")
    ));
    assert!(has(
        &report,
        IssueKind::Shape,
        &format!("{toets}/m5.json"),
        "Geen geldig bericht"
    ));
    assert!(
        issues_for(&report, &format!("{opdracht}/m1.json"))
            .iter()
            .all(|i| i.kind == IssueKind::Stamp)
    );
    assert!(issues_for(&report, opdracht).is_empty());
    assert!(issues_for(&report, toets).is_empty());
    assert!(has(
        &report,
        IssueKind::Reference,
        "berichten/opdracht_weg",
        "bestaat niet meer"
    ));
    assert!(has(
        &report,
        IssueKind::Reference,
        "berichten/rubric_weg",
        "opdracht of rubric van deze berichten bestaat niet meer"
    ));
    assert!(
        issues_for(&report, "berichten/rubric_weg/m1.json")
            .iter()
            .all(|i| i.kind == IssueKind::Stamp),
        "not a stray"
    );
    assert!(has(
        &report,
        IssueKind::Stray,
        "berichten/onzin/m1.json",
        "niet gebruikt"
    ));
}

#[test]
fn step_50_an_opdracht_without_a_vak_is_listed() {
    // Decision 137: only the admin sees it on the Opdrachten tab, so Gegevenscontrole names it.
    let (_tmp, data) = copy();
    let rel = "opdrachten/opdracht_1756713600200/opdracht.json";
    edit_exam(&data, rel, |o| {
        o.insert("vakken".into(), serde_json::json!([]));
    });
    let other = "opdrachten/opdracht_1756713600201/opdracht.json";
    edit_exam(&data, other, |o| {
        o.remove("vakken");
    });
    let report = check(&data).unwrap();
    for path in [rel, other] {
        assert!(
            has(&report, IssueKind::Shape, path, "Opdracht zonder vak"),
            "{:#?}",
            issues_for(&report, path)
        );
    }
    assert_eq!(report.errors(), 0, "a warning, not an error");
}

#[test]
fn step_52_versie_values_and_duplicate_letters_are_errors() {
    let (_tmp, data) = copy();
    let a = "opdrachten/opdracht_1756713600200/opdracht.json";
    let b = "opdrachten/opdracht_1756713600201/opdracht.json";
    let group = |letter: &'static str| {
        move |o: &mut serde_json::Map<String, Value>| {
            o.insert("versie".into(), serde_json::json!(letter));
            o.insert(
                "versieGroep".into(),
                serde_json::json!("opdracht_1756713600200"),
            );
        }
    };
    edit_exam(&data, a, group("A"));
    edit_exam(&data, b, group("B"));
    let shape = |report: &ValidationReport, path: &str| {
        issues_for(report, path)
            .into_iter()
            .filter(|i| i.kind == IssueKind::Shape)
            .count()
    };
    let report = check(&data).unwrap();
    assert_eq!(
        shape(&report, a) + shape(&report, b),
        0,
        "{:#?}",
        report.issues
    );

    edit_exam(&data, b, group("A"));
    let report = check(&data).unwrap();
    for path in [a, b] {
        assert!(
            has(
                &report,
                IssueKind::Shape,
                path,
                "Versie A staat 2 keer in versiegroep",
            ) && has(
                &report,
                IssueKind::Shape,
                path,
                "; geef elke versie een eigen letter bij Bewerken"
            ),
            "{:#?}",
            issues_for(&report, path)
        );
    }

    edit_exam(&data, b, |o| {
        o.insert("versie".into(), serde_json::json!("b"));
    });
    let report = check(&data).unwrap();
    assert!(
        has(&report, IssueKind::Shape, b, "één hoofdletter"),
        "{:#?}",
        issues_for(&report, b)
    );
    assert_eq!(shape(&report, a), 0);
}

/// User 2026-12-07: every active teacher has an afkorting; older data without one is reported.
#[test]
fn an_active_user_without_afkorting_is_reported() {
    let (_tmp, data) = copy();
    let rel = "gebruikers/gebr-1756713600000.json";
    let mut user: serde_json::Value =
        serde_json::from_slice(&fs::read(data.join(rel)).unwrap()).unwrap();
    user["afkorting"] = serde_json::json!("  ");
    user["actief"] = serde_json::json!(true);
    fs::write(data.join(rel), user.to_string()).unwrap();
    let report = check(&data).unwrap();
    assert!(has(&report, IssueKind::Shape, rel, "Geen afkorting"));
    // Deactivated: not reported.
    user["actief"] = serde_json::json!(false);
    fs::write(data.join(rel), user.to_string()).unwrap();
    let report = check(&data).unwrap();
    assert!(!has(&report, IssueKind::Shape, rel, "Geen afkorting"));
}

/// 0.47 (decision 199): a read-state file is a known file, not a stray.
#[test]
fn a_berichten_read_state_file_is_known() {
    let (_tmp, data) = copy();
    fs::create_dir_all(data.join("berichten-gelezen")).unwrap();
    fs::write(
        data.join("berichten-gelezen/admin.json"),
        r#"{"gelezen":{"toets_2025-2026_t1":"2026-12-01T10:00:00.000Z"}}"#,
    )
    .unwrap();
    let report = check(&data).unwrap();
    // Written by hand here, so only its missing stamp is reported.
    assert!(
        issues_for(&report, "berichten-gelezen/admin.json")
            .iter()
            .all(|i| i.kind == IssueKind::Stamp),
        "{:#?}",
        report.issues
    );
}

/// Note 54a n6: the read state of a gebruiker who was removed.
#[test]
fn a_read_state_without_its_gebruiker_is_told() {
    let (_tmp, data) = copy();
    fs::create_dir_all(data.join("berichten-gelezen")).unwrap();
    for id in ["admin", "gebr-weg"] {
        let path = data.join(format!("berichten-gelezen/{id}.json"));
        fs::write(path, r#"{"gelezen":{}}"#).unwrap();
    }
    let report = check(&data).unwrap();
    let told = |id: &str| -> Vec<String> {
        issues_for(&report, &format!("berichten-gelezen/{id}.json"))
            .iter()
            .filter(|i| i.kind != IssueKind::Stamp)
            .map(|i| i.message.clone())
            .collect()
    };
    assert_eq!(told("admin"), [] as [&str; 0]);
    assert_eq!(
        told("gebr-weg"),
        ["Gelezen berichten van gebruiker gebr-weg, die niet bestaat"]
    );
}

/// M2.1 (data format: `pinTemporary`, an additive field): the golden folder with a second admin
/// made through the core, with a temporary PIN, validates without an issue for that file.
#[test]
fn a_second_admin_with_a_temporary_pin_validates() {
    use std::time::SystemTime;

    use crate::auth::{Auth, NewAdmin};

    let (tmp, data) = sealed(&golden());
    let storage =
        crate::storage::Storage::open_with_lock_dir(&data, &tmp.path().join("locks")).unwrap();
    let auth = Auth::new();
    auth.set_first_pin(&storage, "admin", "11111", SystemTime::now())
        .unwrap();
    let new = NewAdmin {
        voornaam: "Tweede".into(),
        tussenvoegsel: String::new(),
        achternaam: "Beheerder".into(),
        afkorting: "TBH".into(),
        kleur: "#884422".into(),
    };
    let user = auth
        .create_admin(&storage, &new, "24680", SystemTime::now())
        .unwrap();
    assert_eq!(user["pinTemporary"], user["pinHash"]);
    drop(storage);
    let report = validate(&data).unwrap();
    let rel = format!("gebruikers/{}.json", user["id"].as_str().unwrap());
    assert!(issues_for(&report, &rel).is_empty(), "{:#?}", report.issues);
    assert_eq!(report.errors(), 0, "{:#?}", report.issues);
}

/// M3.1: a sectie `kt` of a 1.3 school has its score folder and RTTI files, one of no sectie
/// is a stray.
#[test]
fn a_new_sectie_has_its_own_files() {
    let (_tmp, data) = copy();
    let path = data.join("school.json");
    let mut school: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    school["vakken"] = serde_json::json!({
        "1110": { "naam": "Latijnse taal en cultuur", "codes": { "havoVwo": "1110" },
                  "jaarlagen": ["4", "5", "6"], "schoolsoorten": ["Gymnasium"] }
    });
    school["secties"] = serde_json::json!({
        "nat": { "naam": "Natuurkunde" },
        "kt": { "naam": "Klassieke talen", "vakken": ["1110"] }
    });
    fs::write(&path, serde_json::to_vec(&school).unwrap()).unwrap();
    let score = fs::read(data.join("2025-2026/scores/nat/1001.json")).unwrap();
    for sectie in ["kt", "xx"] {
        let dir = data.join("2025-2026/scores").join(sectie);
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("1001.json"), &score).unwrap();
    }
    for name in ["1110_4", "1111_4", "wisa_4"] {
        fs::write(data.join(format!("templates/rtti/{name}.json")), b"{}").unwrap();
    }
    let report = check(&data).unwrap();
    let stray = |rel: &str| {
        issues_for(&report, rel)
            .iter()
            .any(|i| i.kind == IssueKind::Stray)
    };
    assert!(!stray("2025-2026/scores/kt/1001.json"));
    assert!(stray("2025-2026/scores/xx/1001.json"));
    assert!(!stray("templates/rtti/1110_4.json"));
    assert!(stray("templates/rtti/1111_4.json"));
    // A name of 1.2 that the migration left: the app does not read it any more.
    assert!(stray("templates/rtti/wisa_4.json"));
}

/// M3.1: the vakken of 1.3 in `school.json`, `vak` of a group and `vakken`/`groepen` of an exam.
#[test]
fn the_vakken_of_1_3_are_checked() {
    let write = |data: &Path, rel: &str, change: &dyn Fn(&mut Value)| {
        let path = data.join(rel);
        let mut v: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
        change(&mut v);
        fs::write(&path, serde_json::to_vec(&v).unwrap()).unwrap();
    };
    const GROUP: &str = "2025-2026/groups/3a-nat-2025-2026.json";
    const EXAM: &str = "2025-2026/exams/nat-toets-1-2025-2026.json";
    let (_tmp, data) = copy();
    write(&data, "school.json", &|s| {
        s["vakken"] = serde_json::json!({
            "1023": { "naam": "Natuurkunde", "codes": { "havoVwo": "1023" },
                      "jaarlagen": ["2", "3", "4", "5"], "schoolsoorten": ["Havo", "Vwo"] },
            "1018": { "naam": "Biologie", "codes": { "havoVwo": "1018" },
                      "jaarlagen": ["3"], "schoolsoorten": ["Havo"] }
        });
        s["secties"] = serde_json::json!({
            "nat": { "naam": "Natuurkunde", "vakken": ["1023"] },
            "bio": { "naam": "Biologie", "vakken": ["1018"] }
        });
    });
    write(&data, GROUP, &|g| g["vak"] = "1023".into());
    write(&data, EXAM, &|e| {
        e["vakken"] = serde_json::json!(["1023"]);
        e["groepen"] = serde_json::json!(["3a-nat-2025-2026"]);
    });
    const RESITS: [&str; 2] = [
        "2025-2026/exams/toets-herkansing-1.json",
        "2025-2026/exams/toets-inhaal-1.json",
    ];
    let report = check(&data).unwrap();
    for rel in RESITS {
        assert!(has(&report, IssueKind::Shape, rel, "Toets zonder vak"));
        write(&data, rel, &|e| e["vakken"] = serde_json::json!(["1023"]));
    }
    let report = check(&data).unwrap();
    assert_eq!(report.errors(), 0, "{:#?}", report.issues);
    // M3 decision 63: a group may lack it, with a warning.
    write(&data, GROUP, &|g| g["vak"] = Value::Null);
    let report = check(&data).unwrap();
    assert_eq!(report.errors(), 0, "{:#?}", report.issues);
    assert!(has(&report, IssueKind::Shape, GROUP, "Groep zonder vak"));

    write(&data, GROUP, &|g| g["vak"] = "1018".into());
    write(&data, EXAM, &|e| {
        e["vakken"] = serde_json::json!(["1028"]);
        e["groepen"] = serde_json::json!(["weg"]);
    });
    write(&data, "school.json", &|s| {
        s["vakken"]["1018"]["jaarlagen"] = serde_json::json!(["6"]);
    });
    let report = check(&data).unwrap();
    for (kind, rel, text) in [
        (IssueKind::Shape, "school.json", "jaarlaag 6 bestaat niet"),
        (
            IssueKind::Reference,
            GROUP,
            "Vak 1018 hoort bij sectie bio, niet bij nat",
        ),
        (IssueKind::Reference, EXAM, "Vak 1028 hoort bij geen sectie"),
        (IssueKind::Reference, EXAM, "Groep weg bestaat niet"),
    ] {
        assert!(
            has(&report, kind, rel, text),
            "{text}: {:#?}",
            report.issues
        );
    }
}

/// M3 decision 61: a combined pair that a student of the current year takes both of.
#[test]
fn combined_vakken_that_a_student_takes_both_of_are_a_warning() {
    let (_tmp, data) = copy();
    let vak = |naam: &str, letter: &str| {
        serde_json::json!({ "naam": naam, "letter": letter, "jaarlagen": ["4"],
                            "schoolsoorten": ["Havo", "Vwo"] })
    };
    let path = data.join("school.json");
    let mut school: Value = serde_json::from_slice(&fs::read(&path).unwrap()).unwrap();
    school["vakken"] = serde_json::json!({ "x-a": vak("Vak A", "A"), "x-b": vak("Vak B", "B") });
    school["secties"] = serde_json::json!({ "wi": {
        "naam": "Wiskunde", "vakken": ["x-a", "x-b"],
        "combinaties": { "schoolsoorten": [], "vakken": [["x-a", "x-b"]] }
    } });
    fs::write(&path, serde_json::to_vec(&school).unwrap()).unwrap();
    let group = |year: &str, id: &str, vak: &str, students: &[&str]| {
        let dir = data.join(year).join("groups");
        fs::create_dir_all(&dir).unwrap();
        let g = serde_json::json!({ "id": id, "name": id, "subject": "wi", "vak": vak,
            "jaarlaag": "4", "schoolsoort": ["Vwo"], "student_ids": students });
        fs::write(
            dir.join(format!("{id}.json")),
            serde_json::to_vec(&g).unwrap(),
        )
        .unwrap();
    };
    const TEXT: &str = "1 leerling volgt in 2025-2026 beide vakken";
    // An earlier year does not count.
    group("2024-2025", "ga", "x-a", &["1"]);
    group("2024-2025", "gb", "x-b", &["1"]);
    group("2025-2026", "ga", "x-a", &["1", "2"]);
    group("2025-2026", "gb", "x-b", &["3"]);
    let report = check(&data).unwrap();
    assert!(!has(
        &report,
        IssueKind::Shape,
        "school.json",
        "gecombineerd"
    ));
    group("2025-2026", "gb", "x-b", &["2", "3"]);
    let report = check(&data).unwrap();
    assert!(
        has(&report, IssueKind::Shape, "school.json", TEXT),
        "{:#?}",
        report.issues
    );
}
