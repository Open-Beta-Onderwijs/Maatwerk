// SPDX-License-Identifier: AGPL-3.0-or-later

//! The empty rubric (step 51, `render_rubric` in `rapport-po.typ`): the golden
//! `tests/golden/typst/rubric-blank`, whose data is `buildRubricPrintData` on the rubric of
//! `ui/tests/domain/po-rapport.fixture.ts` (`rubric-print.test.ts` checks that).

mod support;

use maatwerk_core::paths::DataDir;
use maatwerk_core::typst_svc::{
    RubricPrintData, compile_document, render_rubric_pdf, rubric_print_world,
};
use support::{WATERMARK_SVG, assert_matches_golden, decode, fonts, frame_text, load_case};
use time::OffsetDateTime;
use typst_layout::PagedDocument;

const CASE: &str = "rubric-blank";

/// 2026-01-01 00:00 UTC.
fn fixed_now() -> OffsetDateTime {
    OffsetDateTime::from_unix_timestamp(1_767_225_600).unwrap()
}

fn case_data() -> RubricPrintData {
    let args = decode(&load_case(CASE)["call"]["args"]);
    RubricPrintData {
        rubric_info: args[0].clone(),
    }
}

fn data_dir() -> (tempfile::TempDir, DataDir) {
    let tmp = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(tmp.path().join("afbeeldingen")).unwrap();
    std::fs::write(
        tmp.path().join("afbeeldingen/school-watermerk.svg"),
        WATERMARK_SVG,
    )
    .unwrap();
    let dir = DataDir::open(tmp.path()).unwrap();
    (tmp, dir)
}

fn doc(data: &RubricPrintData) -> PagedDocument {
    let (_tmp, dir) = data_dir();
    compile_document(&rubric_print_world(fonts(), data, &dir, fixed_now()))
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output
}

fn all_text(doc: &PagedDocument) -> String {
    let mut text = String::new();
    for p in doc.pages() {
        frame_text(&p.frame, &mut text);
    }
    text
}

#[test]
fn rubric_blank_matches_the_golden() {
    let case = load_case(CASE);
    assert_matches_golden(CASE, &case, &doc(&case_data()));
}

#[test]
fn the_empty_rubric_has_the_heading_categories_and_maxima_without_scores() {
    let text = all_text(&doc(&case_data()));
    for want in [
        "Beoordeling Natuurkunde Onderzoek valbeweging",
        "vwo · jaarlaag 5",
        "Beoordeling per categorie",
        "Introductie",
        "max. 3 punten",
        "bonus",
        "diagnostisch",
    ] {
        assert!(text.contains(want), "{want:?} missing: {text}");
    }
    // No score ("— / 3"), no student, no footer.
    assert!(!text.contains(" / "), "{text}");
    assert!(!text.contains("Opmerking"), "{text}");
}

#[test]
fn one_point_is_singular_and_a_missing_max_is_left_out() {
    let mut data = case_data();
    let cats = data.rubric_info["categories"].as_array_mut().unwrap();
    cats[0]["max"] = 1.into();
    cats[1]["max"] = serde_json::Value::Null;
    let text = all_text(&doc(&data));
    assert!(text.contains("max. 1 punt"), "{text}");
    assert!(!text.contains("max. 1 punten"), "{text}");
}

#[test]
fn the_pdf_compiles_without_a_watermark() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = DataDir::open(tmp.path()).unwrap();
    let pdf = render_rubric_pdf(fonts(), &case_data(), &dir, fixed_now()).unwrap();
    assert!(pdf.output.starts_with(b"%PDF"));
}
