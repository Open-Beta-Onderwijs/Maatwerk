// SPDX-License-Identifier: AGPL-3.0-or-later

//! The empty rubric (step 51, `render_rubric` in `rapport-po.typ`): the golden
//! `tests/golden/typst/rubric-blank`, whose data is `buildRubricPrintData` on the rubric of
//! `ui/tests/domain/po-rapport.fixture.ts` (`rubric-print.test.ts` checks that).

#![allow(
    clippy::disallowed_methods,
    reason = "tests read their own temp folders (clippy.toml)"
)]

mod support;

use maatwerk_core::paths::DataDir;
use maatwerk_core::typst_svc::{
    RubricPrintData, compile_document, render_rubric_pdf, render_rubric_svg_pages,
    rubric_print_world,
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
    // No score ("— / 3") and no student.
    assert!(!text.contains("— /"), "{text}");
    assert!(!text.contains("Opmerking"), "{text}");
}

#[test]
fn the_footer_counts_the_real_pages_with_vak_and_name() {
    let d = doc(&case_data());
    let n = d.pages().len();
    for (i, p) in d.pages().iter().enumerate() {
        let mut text = String::new();
        frame_text(&p.frame, &mut text);
        let want = format!("{} / {n}", i + 1);
        assert!(text.contains(&want), "p{}: {want:?} missing: {text}", i + 1);
        assert!(text.contains("Natuurkunde Onderzoek valbeweging"), "{text}");
    }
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

/// `MAATWERK_RUBRIC_PDF=<file> cargo test -p maatwerk-core --test typst_rubric_print` writes the
/// golden's PDF (with the watermark) for a visual check.
#[test]
fn writes_the_pdf_on_request() {
    let Ok(out) = std::env::var("MAATWERK_RUBRIC_PDF") else {
        return;
    };
    let (_tmp, dir) = data_dir();
    let pdf = render_rubric_pdf(fonts(), &case_data(), &dir, fixed_now()).unwrap();
    std::fs::write(out, pdf.output).unwrap();
}

#[test]
fn the_preview_has_one_svg_per_page() {
    let (_tmp, dir) = data_dir();
    let svg = render_rubric_svg_pages(fonts(), &case_data(), &dir, fixed_now()).unwrap();
    assert_eq!(svg.output.len(), doc(&case_data()).pages().len());
    assert!(svg.output.iter().all(|p| p.starts_with("<svg")));
}

/// Review 51 m4: a rubric without categories, a category without levels, a level without bounds.
#[test]
fn edge_cases_compile() {
    let mut data = case_data();
    data.rubric_info["categories"] = serde_json::json!([]);
    assert!(all_text(&doc(&data)).contains("Beoordeling per categorie"));

    let mut data = case_data();
    let cats = data.rubric_info["categories"].as_array_mut().unwrap();
    cats[0]["levels"] = serde_json::json!([]);
    cats[1]["levels"] = serde_json::json!([
        { "min": null, "max": null, "title": "", "text": "Zonder grenzen" }
    ]);
    let text = all_text(&doc(&data));
    assert!(text.contains("Zonder grenzen"), "{text}");
}

/// Review 51 m4: names and level texts are plain strings, never Typst markup.
#[test]
fn typst_characters_come_out_literally() {
    let mut data = case_data();
    data.rubric_info["name"] = "Verslag #1 $x$ *vet*".into();
    let cats = data.rubric_info["categories"].as_array_mut().unwrap();
    cats[0]["name"] = "Intro [a] _b_".into();
    cats[0]["levels"][0]["text"] = r#"#panic("x") \ `code` <tag> @ref"#.into();
    let text = all_text(&doc(&data));
    for want in [
        "Verslag #1 $x$ *vet*",
        "Intro [a] _b_",
        r#"#panic("x")"#,
        "<tag> @ref",
    ] {
        assert!(text.contains(want), "{want:?} missing: {text}");
    }
}

#[test]
fn the_pdf_compiles_without_a_watermark() {
    let tmp = tempfile::tempdir().unwrap();
    let dir = DataDir::open(tmp.path()).unwrap();
    let pdf = render_rubric_pdf(fonts(), &case_data(), &dir, fixed_now()).unwrap();
    assert!(pdf.output.starts_with(b"%PDF"));
}
