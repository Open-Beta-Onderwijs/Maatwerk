// SPDX-License-Identifier: AGPL-3.0-or-later

//! Rapport parity with the Step 2b goldens (`docs/archive/phase-2/parity.md`, Typst rows) and the quirk fixes
//! of Step 5a (T26 template side, T11/T27 for `uitleg_rtti`).

#![allow(
    clippy::disallowed_methods,
    reason = "tests read their own temp folders (clippy.toml)"
)]

mod support;

use maatwerk_core::paths::DataDir;
use maatwerk_core::typst_svc::{
    CompileError, Compiled, RapportData, compile_document, rapport_world, render_rapport_pdf,
};
use serde_json::Value;
use support::{WATERMARK_SVG, assert_matches_golden, decode, fonts, frame_text, load_case, squash};
use time::OffsetDateTime;
use typst::layout::{Frame, FrameItem};
use typst_layout::PagedDocument;

/// 2026-01-01 00:00 UTC.
fn fixed_now() -> OffsetDateTime {
    OffsetDateTime::from_unix_timestamp(1_767_225_600).unwrap()
}

/// The rapport data of a golden call `app:renderRapportPdf(examId, students, examInfo)`, with
/// the reference's `?? []` / `?? {}` defaults.
fn case_data(case: &Value) -> RapportData {
    let args = decode(&case["call"]["args"]);
    let or = |v: &Value, default: Value| if v.is_null() { default } else { v.clone() };
    let mut students = or(&args[1], Value::Array(vec![]));
    let mut exam_info = or(&args[2], serde_json::json!({}));
    with_core_fields(&mut students, &mut exam_info);
    RapportData {
        students,
        exam_info,
    }
}

/// The reference's data with what the app now adds from the core (decisions 15, 16, 24): every
/// number the template used to calculate. Here a question without a score is 0 of its max.
fn with_core_fields(students: &mut Value, exam_info: &mut Value) {
    use maatwerk_core::grades::rapport::{ranking, rapport_bin, rapport_bins};
    use maatwerk_core::grades::round0;
    let Some(list) = students.as_array_mut() else {
        return;
    };
    let grades: Vec<f64> = list
        .iter()
        .filter_map(|s| s["grade_num"].as_f64())
        .collect();
    if let Some(info) = exam_info.as_object_mut() {
        info.insert(
            "grade_bins".to_owned(),
            serde_json::json!(rapport_bins(&grades)),
        );
    }
    for student in list {
        let Some(fields) = student.as_object_mut() else {
            continue;
        };
        let mut sums = [
            ("R", 0.0, 0.0),
            ("T1", 0.0, 0.0),
            ("T2", 0.0, 0.0),
            ("I", 0.0, 0.0),
        ];
        for q in fields["vragen"].as_array().into_iter().flatten() {
            if q["kind"] != "normal" {
                continue;
            }
            if let Some(cat) = sums.iter_mut().find(|c| q["rtti"] == c.0) {
                cat.1 += q["score"].as_f64().unwrap_or(0.0);
                cat.2 += q["max"].as_f64().unwrap_or(0.0);
            }
        }
        let total: f64 = sums.iter().map(|c| c.2).sum();
        let mut points = serde_json::Map::new();
        for (cat, scored, max) in sums {
            let (pct, share) = if max > 0.0 {
                (
                    Some(round0(100.0 * scored / max)),
                    Some(round0(100.0 * max / total)),
                )
            } else {
                (None, None)
            };
            points.insert(
                cat.to_owned(),
                serde_json::json!({"scored": scored, "max": max, "pct": pct, "share": share}),
            );
        }
        fields.insert("rtti_points".to_owned(), Value::Object(points));
        let (score, max) = (fields["score"].as_f64(), fields["max_score"].as_f64());
        let score_pct = score
            .zip(max)
            .filter(|(_, m)| *m > 0.0)
            .map(|(s, m)| round0(100.0 * s / m));
        fields.insert("score_pct".to_owned(), serde_json::json!(score_pct));
        let grade = fields["grade_num"].as_f64();
        fields.insert(
            "grade_bin".to_owned(),
            serde_json::json!(grade.map(rapport_bin)),
        );
        let line = grade.and_then(|g| ranking(g, &grades));
        fields.insert("ranking".to_owned(), serde_json::json!(line));
    }
}

fn data_dir(watermark: bool) -> (tempfile::TempDir, DataDir) {
    let tmp = tempfile::tempdir().unwrap();
    if watermark {
        std::fs::create_dir_all(tmp.path().join("afbeeldingen")).unwrap();
        std::fs::write(
            tmp.path().join("afbeeldingen/school-watermerk.svg"),
            WATERMARK_SVG,
        )
        .unwrap();
    }
    let dir = DataDir::open(tmp.path()).unwrap();
    (tmp, dir)
}

fn compile(data: &RapportData, watermark: bool) -> Result<Compiled<PagedDocument>, CompileError> {
    let (_tmp, dir) = data_dir(watermark);
    compile_document(&rapport_world(fonts(), data, &dir, fixed_now()))
}

fn page_text(doc: &PagedDocument, page: usize) -> String {
    let mut text = String::new();
    frame_text(&doc.pages()[page].frame, &mut text);
    text
}

fn golden(id: &str) {
    let case = load_case(id);
    assert!(case["result"]["success"].as_bool().unwrap());
    let doc = compile(&case_data(&case), true)
        .unwrap_or_else(|e| panic!("{id}: {}", e.to_text()))
        .output;
    assert_matches_golden(id, &case, &doc);
}

#[test]
fn rapport_one_student_matches_the_golden() {
    golden("rapport-one-student");
}

#[test]
fn rapport_valid_matches_the_golden() {
    golden("rapport-valid");
}

/// Decisions 166, 178: `show_histogram: false` leaves out "Verdeling toetscijfers" on every
/// student's last page but keeps the ranking lines; the page count does not change.
#[test]
fn the_histogram_can_be_left_out_and_the_ranking_lines_stay() {
    let case = load_case("rapport-valid");
    let data = case_data(&case);
    let all_text = |doc: &PagedDocument| {
        (0..doc.pages().len())
            .map(|p| page_text(doc, p))
            .collect::<String>()
    };
    let with = compile(&data, true).unwrap().output;
    let mut without_data = data.clone();
    without_data.exam_info["show_histogram"] = Value::Bool(false);
    let without = compile(&without_data, true).unwrap().output;
    let (a, b) = (squash(&all_text(&with)), squash(&all_text(&without)));
    assert!(a.contains("Verdelingtoetscijfers"), "the default shows it");
    assert!(!b.contains("Verdelingtoetscijfers"));
    let count = |t: &str| t.matches("Gefeliciteerd").count();
    assert!(count(&a) > 0, "the case ranks someone");
    assert_eq!(count(&a), count(&b));
    assert_eq!(with.pages().len(), without.pages().len());
}

/// The "alleen puntentotaal" rapport (step 47b, decision 99): its data is `buildRapportData`'s
/// output (`ui/tests/domain/rapport-total.test.ts` checks that), complete, so no core fields are
/// added here.
fn total_data() -> RapportData {
    let args = decode(&load_case("rapport-total")["call"]["args"]);
    RapportData {
        students: args[1].clone(),
        exam_info: args[2].clone(),
    }
}

#[test]
fn rapport_total_matches_the_golden() {
    let case = load_case("rapport-total");
    let doc = compile(&total_data(), true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    assert_matches_golden("rapport-total", &case, &doc);
}

/// The block Onderwerpen (M5.10): its data is `buildRapportData`'s output, checked in
/// `ui/tests/domain/rapport-onderwerpen-golden.test.ts`.
fn onderwerpen_data() -> RapportData {
    let args = decode(&load_case("rapport-onderwerpen")["call"]["args"]);
    RapportData {
        students: args[1].clone(),
        exam_info: args[2].clone(),
    }
}

#[test]
fn rapport_onderwerpen_matches_the_golden() {
    let case = load_case("rapport-onderwerpen");
    let doc = compile(&onderwerpen_data(), true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    assert_matches_golden("rapport-onderwerpen", &case, &doc);
}

/// The first student alone, with `change` on the rows of the block.
fn onderwerpen_with(change: impl FnOnce(&mut Vec<Value>)) -> PagedDocument {
    let mut data = onderwerpen_data();
    data.students.as_array_mut().unwrap().truncate(1);
    change(
        data.students[0]["onderwerpen"]["rijen"]
            .as_array_mut()
            .unwrap(),
    );
    compile(&data, true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output
}

/// The text of the block on page 1, squashed.
fn block_text(doc: &PagedDocument) -> String {
    let p1 = squash(&page_text(doc, 0));
    let start = p1.find("Gem.(\u{25c7})").expect("the block's header") + "Gem.(\u{25c7})".len();
    p1[start..p1.find("Observaties").unwrap()].to_string()
}

/// M5 decisions 158 and 161: only percentages in the columns, "—" and no diamond without a result
/// of the class.
#[test]
fn the_block_onderwerpen_shows_percentages_and_a_dash_without_class_result() {
    let row = |doc: &PagedDocument| {
        let mut n = 0;
        count_shapes(&doc.pages()[0].frame, &mut n);
        (n, block_text(doc))
    };
    let (with, text) = row(&onderwerpen_with(|_| {}));
    assert!(text.starts_with("Raaklijnen175%1,567%"), "{text}");
    let (without, text) = row(&onderwerpen_with(|r| {
        r[0]["class_avg"] = Value::Null;
        r[0]["class_pct"] = Value::Null;
    }));
    assert!(text.starts_with("Raaklijnen175%1,5\u{2014}Opt"), "{text}");
    assert_eq!(with - without, 1);
}

/// A teacher's text is text, not markup, and a word is only broken when it does not fit.
#[test]
fn a_name_in_the_block_onderwerpen_is_plain_text() {
    let doc = onderwerpen_with(|r| {
        r[0]["naam"] = "*Druk* $p$ #let en exponenten met gebroken machten".into();
        r[1]["naam"] = "Werkzaamheidspercentageberekeningen in toepassingssituaties".into();
    });
    let text = block_text(&doc);
    assert!(
        text.contains("*Druk*$p$#letenexponentenmetgebrokenmachten"),
        "{text}"
    );
    let mut items = Vec::new();
    text_items(&doc.pages()[0].frame, 0.0, &mut items);
    let whole = |word: &str| items.iter().any(|(t, ..)| t.contains(word));
    assert!(whole("exponenten") && whole("toepassingssituaties"));
    assert!(!whole("Werkzaamheidspercentageberekeningen"));
}

/// M5 decision 159: the score is readable when the average is on the same place; in the scoretabel
/// the diamond is on top, as before.
#[test]
fn the_score_is_drawn_over_the_diamond_only_in_the_block() {
    let doc = onderwerpen_with(|r| r[0]["class_avg"] = r[0]["score"].clone());
    // Per track with a filled diamond: is something drawn after it?
    fn walk(frame: &Frame, order: &mut Vec<&'static str>) {
        for (_, item) in frame.items() {
            match item {
                FrameItem::Group(g) => walk(&g.frame, order),
                FrameItem::Text(_) => order.push("text"),
                FrameItem::Shape(s, _) if s.fill.is_some() && s.stroke.is_some() => {
                    order.push("diamond");
                }
                _ => {}
            }
        }
    }
    let mut order = Vec::new();
    let cells = tracks(&doc.pages()[0].frame);
    for c in &cells {
        let mut o = Vec::new();
        walk(c, &mut o);
        if o.contains(&"diamond") {
            order.push(o);
        }
    }
    // Six questions, then the four onderwerpen.
    assert_eq!(order.len(), 10);
    for o in &order[..6] {
        assert_eq!(o, &["text", "diamond"]);
    }
    for o in &order[6..] {
        assert_eq!(o, &["diamond", "text"]);
    }
}

/// The innermost frames that hold a diamond: one per lollipop line.
fn tracks(frame: &Frame) -> Vec<&Frame> {
    let own = frame.items().any(
        |(_, i)| matches!(i, FrameItem::Shape(s, _) if s.fill.is_some() && s.stroke.is_some()),
    );
    if own {
        return vec![frame];
    }
    let mut out = Vec::new();
    for (_, item) in frame.items() {
        if let FrameItem::Group(g) = item {
            out.extend(tracks(&g.frame));
        }
    }
    out
}

/// The block over a page end: its header again, no row cut in two.
#[test]
fn the_header_of_the_block_onderwerpen_repeats_on_the_next_page() {
    let naam = |i: usize| format!("Onderwerp{i} met een naam van twee regels");
    let doc = onderwerpen_with(|r| {
        let row = r[0].clone();
        *r = (0..40)
            .map(|i| {
                let mut row = row.clone();
                row["naam"] = naam(i).into();
                row
            })
            .collect();
    });
    let pages: Vec<String> = (0..2).map(|p| squash(&page_text(&doc, p))).collect();
    for p in &pages {
        assert_eq!(p.matches("Gem.(\u{25c7})").count(), 1, "{p}");
    }
    for i in 0..40 {
        let whole = squash(&naam(i));
        assert!(pages.iter().any(|p| p.contains(&whole)), "{whole}");
    }
}

/// The score dots and scale markers of a page, a line per height: (centre x, diameter) in pt.
fn dot_lines(frame: &Frame) -> Vec<Vec<(f64, f64)>> {
    fn walk(frame: &Frame, x0: f64, y0: f64, out: &mut Vec<(f64, f64, f64)>) {
        for (pos, item) in frame.items() {
            let (x, y) = (x0 + pos.x.to_pt(), y0 + pos.y.to_pt());
            match item {
                FrameItem::Group(g) => walk(
                    &g.frame,
                    x + g.transform.tx.to_pt(),
                    y + g.transform.ty.to_pt(),
                    out,
                ),
                FrameItem::Shape(s, _) if s.fill.is_some() && s.stroke.is_none() => {
                    let b = s.bbox(false);
                    let (w, h) = (b.size().x.to_pt(), b.size().y.to_pt());
                    if (w - h).abs() < 0.1 && (5.0..15.0).contains(&w) {
                        out.push((
                            y + b.min.y.to_pt() + h / 2.0,
                            x + b.min.x.to_pt() + w / 2.0,
                            w,
                        ));
                    }
                }
                _ => {}
            }
        }
    }
    let mut all = Vec::new();
    walk(frame, 0.0, 0.0, &mut all);
    all.sort_by(|a, b| a.partial_cmp(b).unwrap());
    let mut lines: Vec<(f64, Vec<(f64, f64)>)> = Vec::new();
    for (y, x, w) in all {
        match lines.last_mut() {
            Some((last, line)) if y - *last < 1.0 => line.push((x, w)),
            _ => lines.push((y, vec![(x, w)])),
        }
    }
    lines
        .into_iter()
        .map(|(_, mut line)| {
            line.sort_by(|a, b| a.partial_cmp(b).unwrap());
            line
        })
        .collect()
}

/// M5 decision 167: the header of the block has the small markers of a Scoretabel with whole points
/// and thins out by the same rules; its scale stays that of the larger circles in the rows.
#[test]
fn the_header_of_the_block_onderwerpen_has_small_markers_on_the_scale_of_the_rows() {
    for (max, labels) in [
        (8, "012345678"),
        // 16 would touch 17.
        (17, "0246810121417"),
        (25, "0510152025"),
        (120, "0102030405060708090100110120"),
    ] {
        let doc = onderwerpen_with(|r| {
            r[0]["score"] = Value::from(max);
            r[0]["max"] = Value::from(max);
            r[1]["score"] = Value::from(0);
            r[2]["score"] = Value::from(f64::from(max) / 2.0 + 0.5);
            r[2]["max"] = Value::from(max);
        });
        let p1 = squash(&page_text(&doc, 0));
        let from = p1.rfind("Jij(●)").unwrap() + "Jij(●)".len();
        assert_eq!(&p1[from..p1.find("Gem.(\u{25c7})").unwrap()], labels);

        let lines = dot_lines(&doc.pages()[0].frame);
        let headers: Vec<usize> = (0..lines.len()).filter(|&i| lines[i].len() > 1).collect();
        let [scoretabel, block] = headers[..] else {
            panic!("two headers: {headers:?}")
        };
        let size = |line: usize| lines[line][0].1;
        assert!((size(block) - 8.0).abs() < 0.1, "{}", size(block));
        assert!((size(scoretabel) - 8.0).abs() < 0.1);
        for pair in lines[block].windows(2) {
            assert!(pair[1].0 - pair[0].0 > size(block), "{max}: {pair:?}");
        }
        let (first, last) = (lines[block][0].0, lines[block].last().unwrap().0);
        let rows: Vec<(f64, f64)> = lines[block + 1..block + 4].iter().map(|l| l[0]).collect();
        let half = first + (last - first) * (0.5 + 0.5 / f64::from(max));
        for ((x, size), want) in rows.into_iter().zip([last, first, half]) {
            assert!((size - 11.0).abs() < 0.1, "{size}");
            assert!((x - want).abs() < 0.05, "{max}: {x} is not {want}");
        }
    }
}

/// The Scoretabel header labels of a rapport whose scale goes to `max`, as one squashed string.
fn header_labels(max: u32) -> String {
    let mut data = total_data();
    data.exam_info["global_max_points"] = Value::from(max);
    let doc = compile(&data, true).unwrap().output;
    let p1 = squash(&page_text(&doc, 0));
    let start = p1.find("Jij(●)").expect("header") + "Jij(●)".len();
    let end = p1.find("Gemiddeld").expect("header end");
    p1[start..end].to_string()
}

#[test]
fn the_scoretabel_header_thins_out_and_keeps_both_ends() {
    // User, 2026-12-04: multiples of 5 above 20 and of 10 above 100, 0 and the max always; a
    // multiple whose circle would touch the max's is left out (review 47 M1).
    assert_eq!(header_labels(23), "0510152023");
    assert_eq!(header_labels(41), "0510152025303541");
    assert_eq!(header_labels(14), "02468101214");
    assert_eq!(header_labels(101), "0102030405060708090101");
}

#[test]
fn a_total_exam_has_no_rtti_column_uitleg_or_charts() {
    let doc = compile(&total_data(), true).unwrap().output;
    let all = all_text(&doc);
    for absent in ["RTTI", "Reproductie", "Inzicht", "Uitleg R"] {
        assert!(!all.contains(absent), "{absent} in {all}");
    }
    // Rows P and B (the 0-point D is left out), the observatie's advice, the histogram.
    let p1 = page_text(&doc, 0);
    assert!(p1.contains("Vraag") && p1.contains("Bonus"), "{p1}");
    assert!(all.contains("Schat eerst de uitkomst."), "{all}");
    // One page per student (padded to even), not two plus the RTTI page.
    assert_eq!(doc.pages().len(), 6, "{}", footer_numbers(&doc).join(" "));
}

#[test]
fn a_total_exam_does_not_check_the_rtti_uitleg_it_does_not_show() {
    let mut data = total_data();
    data.exam_info["uitleg_rtti"]["I"] = Value::from("#bestaatniet()");
    let (_tmp, dir) = data_dir(true);
    let pdf = render_rapport_pdf(fonts(), &data, &dir, fixed_now())
        .unwrap_or_else(|e| panic!("a total rapport ignores the uitleg: {}", e.to_text()));
    assert!(!pdf.output.is_empty());
    // For a look at full resolution (the golden PNGs are 50 ppi), only when asked (review 47 n6):
    // `MAATWERK_RAPPORT_TOTAL_PDF=<file> cargo test ... a_total_exam`.
    if let Ok(out) = std::env::var("MAATWERK_RAPPORT_TOTAL_PDF") {
        std::fs::write(out, &pdf.output).unwrap();
    }
}

/// M3 decision 102: nobody in the exam's groups has a score, but a student outside them has.
#[test]
fn a_rapport_without_class_results_shows_a_dash_and_no_diamond() {
    let mut data = total_data();
    let shapes = |data: &RapportData| {
        let doc = compile(data, true)
            .unwrap_or_else(|e| panic!("{}", e.to_text()))
            .output;
        let mut count = 0;
        count_shapes(&doc.pages()[0].frame, &mut count);
        (count, squash(&page_text(&doc, 0)))
    };
    let (with, _) = shapes(&data);
    let rows = data.students[0]["vragen"].as_array_mut().unwrap();
    let n = rows.len();
    for row in rows {
        row["class_avg"] = Value::Null;
        row["class_pct"] = Value::Null;
    }
    let (without, text) = shapes(&data);
    // The Jij column, the dot, then the empty average.
    assert!(text.contains("27/2827\u{2014}"), "{text}");
    assert!(!text.contains("%)"), "{text}");
    // Each row loses its diamond, and only that.
    assert_eq!(with - without, n);
}

fn count_shapes(frame: &Frame, n: &mut usize) {
    for (_, item) in frame.items() {
        match item {
            FrameItem::Group(g) => count_shapes(&g.frame, n),
            FrameItem::Shape(..) => *n += 1,
            _ => {}
        }
    }
}

#[test]
fn t4_a_rapport_without_watermark_compiles_without_one() {
    // The reference failed with "file not found (searched at …school-watermerk.svg)" (T4).
    let case = load_case("rapport-no-watermark");
    assert!(!case["result"]["success"].as_bool().unwrap());
    let data = case_data(&case);
    let students = data.students.as_array().unwrap().len();
    let doc = compile(&data, false)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    assert_eq!(doc.pages().len(), 2 * students);
    // No image on the page: the background is empty.
    let mut images = 0;
    count_images(&doc.pages()[0].frame, &mut images);
    assert_eq!(images, 0);
    let with = compile(&data, true).unwrap().output;
    let mut images = 0;
    count_images(&with.pages()[0].frame, &mut images);
    assert_eq!(images, 1);
}

#[test]
fn t4_the_watermark_is_found_in_other_case() {
    // A data folder made on Windows may say `Afbeeldingen/School-Watermerk.svg` (T32).
    let case = load_case("rapport-one-student");
    let tmp = tempfile::tempdir().unwrap();
    std::fs::create_dir_all(tmp.path().join("Afbeeldingen")).unwrap();
    std::fs::write(
        tmp.path().join("Afbeeldingen/School-Watermerk.svg"),
        WATERMARK_SVG,
    )
    .unwrap();
    let dir = DataDir::open(tmp.path()).unwrap();
    let doc = compile_document(&rapport_world(
        fonts(),
        &case_data(&case),
        &dir,
        fixed_now(),
    ))
    .unwrap_or_else(|e| panic!("{}", e.to_text()))
    .output;
    let mut images = 0;
    count_images(&doc.pages()[0].frame, &mut images);
    assert_eq!(images, 1);
}

fn count_images(frame: &Frame, n: &mut usize) {
    for (_, item) in frame.items() {
        match item {
            FrameItem::Group(g) => count_images(&g.frame, n),
            FrameItem::Image(..) => *n += 1,
            _ => {}
        }
    }
}

/// Every text item of a frame with its absolute baseline (pt).
fn text_items(frame: &Frame, y0: f64, out: &mut Vec<(String, f64, String)>) {
    for (pos, item) in frame.items() {
        let y = y0 + pos.y.to_pt();
        match item {
            FrameItem::Group(g) => text_items(&g.frame, y + g.transform.ty.to_pt(), out),
            FrameItem::Text(t) => out.push((t.text.to_string(), y, t.lang.as_str().to_owned())),
            _ => {}
        }
    }
}

/// Diameters (pt) of the round shapes of a page between 5 and 15 pt: the score dots.
fn dot_diameters(frame: &Frame, out: &mut Vec<f64>) {
    for (_, item) in frame.items() {
        match item {
            FrameItem::Group(g) => dot_diameters(&g.frame, out),
            FrameItem::Shape(shape, _) if shape.fill.is_some() => {
                let size = shape.bbox(false).size();
                let (w, h) = (size.x.to_pt(), size.y.to_pt());
                if (w - h).abs() < 0.1 && (5.0..15.0).contains(&w) {
                    out.push((w * 10.0).round() / 10.0);
                }
            }
            _ => {}
        }
    }
}

fn footer_numbers(doc: &PagedDocument) -> Vec<String> {
    (0..doc.pages().len())
        .map(|p| {
            let mut items = Vec::new();
            text_items(&doc.pages()[p].frame, 0.0, &mut items);
            let lowest = items.iter().map(|i| i.1).fold(f64::MIN, f64::max);
            items
                .iter()
                .filter(|i| i.1 == lowest && i.0.contains('/'))
                .map(|i| i.0.replace(' ', ""))
                .collect::<Vec<_>>()
                .join("")
        })
        .collect()
}

/// rapport-one-student with `n` observaties: about 25 push the first section onto a second page.
fn with_observaties(mut data: RapportData, student: usize, n: usize) -> RapportData {
    let obs: Vec<Value> = (0..n)
        .map(|i| {
            serde_json::json!({
                "icon": "🧮", "naam": format!("Observatie {i}"),
                "uitleg": "Een uitleg die een regel lang is.", "leeradvies": ""
            })
        })
        .collect();
    data.students[student]["observaties"] = Value::Array(obs);
    data
}

#[test]
fn t6_t7_half_points_show_with_a_decimal_comma() {
    // The reference showed "3 / 5" in the score column (int(3.5)), "3.5" in the dot and
    // "Je hebt 10.5 / 16 punten".
    let case = load_case("rapport-one-student");
    let doc = compile(&case_data(&case), true).unwrap().output;
    let text = page_text(&doc, 0).replace(' ', "");
    assert!(text.contains("Jehebt10,5/16punten"), "{text}");
    assert!(text.contains("I1R3,5/53,53,5/5(70%)"), "{text}");
    assert!(!text.contains("3.5"), "{text}");
}

#[test]
fn t8_f13_the_footer_counts_the_students_own_pages_and_pads_to_even() {
    let case = load_case("rapport-one-student");
    let mut data = case_data(&case);
    let second = data.students[0].clone();
    data.students.as_array_mut().unwrap().push(second);
    let data = with_observaties(data, 0, 30);
    let doc = compile(&data, true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    assert_eq!(
        footer_numbers(&doc),
        ["1/4", "2/4", "3/4", "4/4", "1/2", "2/2"],
        "the first student has three pages and an empty fourth"
    );
    // The empty page has the footer only.
    let blank = page_text(&doc, 3);
    assert!(!blank.contains("Uitleg"), "{blank}");
    assert!(page_text(&doc, 4).contains("Toetsanalyse"));
}

#[test]
fn f13_the_last_student_is_padded_too() {
    let case = load_case("rapport-one-student");
    let data = with_observaties(case_data(&case), 0, 30);
    let doc = compile(&data, true).unwrap().output;
    assert_eq!(footer_numbers(&doc), ["1/4", "2/4", "3/4", "4/4"]);
}

#[test]
fn t10_edge_case_maxima_do_not_break_the_rapport() {
    let case = load_case("rapport-one-student");
    // Only bonus/diag questions: max_score 0 (the reference divided by zero).
    let mut data = case_data(&case);
    data.students[0]["max_score"] = Value::from(0);
    let doc = compile(&data, true)
        .unwrap_or_else(|e| panic!("max_score 0: {}", e.to_text()))
        .output;
    assert!(page_text(&doc, 0).contains("punten behaald. De N-term"));
    // A fractional or zero largest maximum (the reference's `range` failed on a float).
    for max in [Value::from(1.5), Value::from(0)] {
        let mut data = case_data(&case);
        data.exam_info["global_max_points"] = max.clone();
        compile(&data, true).unwrap_or_else(|e| panic!("global max {max}: {}", e.to_text()));
    }
}

#[test]
fn t25_the_rapport_is_dutch() {
    let case = load_case("rapport-one-student");
    let doc = compile(&case_data(&case), true).unwrap().output;
    let mut items = Vec::new();
    text_items(&doc.pages()[0].frame, 0.0, &mut items);
    assert!(items.iter().all(|i| i.2 == "nl"), "{items:?}");
}

#[test]
fn b06_the_leeradvies_score_stays_on_one_line() {
    let case = load_case("rapport-one-student");
    let mut data = case_data(&case);
    data.students[0]["leeradvies_rows"][0]["score_str"] = Value::from("12,5 / 20 (63%)");
    let doc = compile(&data, true).unwrap().output;
    let mut items = Vec::new();
    text_items(&doc.pages()[0].frame, 0.0, &mut items);
    let y_of = |s: &str| {
        items
            .iter()
            .find(|i| i.0.contains(s))
            .unwrap_or_else(|| panic!("{s}: {items:?}"))
            .1
    };
    assert_eq!(y_of("12,5"), y_of("(63%)"));
}

#[test]
fn b07_score_dots_are_larger_only_when_the_exam_has_half_points() {
    let case = load_case("rapport-one-student");
    let diameters = |data: &RapportData| {
        let doc = compile(data, true).unwrap().output;
        let mut d = Vec::new();
        dot_diameters(&doc.pages()[0].frame, &mut d);
        d.into_iter().fold(0.0, f64::max)
    };
    let half = case_data(&case);
    let mut whole = case_data(&case);
    for s in whole.students.as_array_mut().unwrap() {
        for q in s["vragen"].as_array_mut().unwrap() {
            if let Some(x) = q["score"].as_f64() {
                q["score"] = Value::from(x.floor() as i64);
            }
        }
    }
    assert_eq!(diameters(&whole), 8.0, "4 pt radius as before");
    assert_eq!(diameters(&half), 11.0, "5.5 pt radius with half points");
}

#[test]
fn other_invalid_teacher_markup_still_fails_with_a_call_trace() {
    // As in the reference (T11): only the `$` count is guarded.
    let case = load_case("rapport-one-student");
    let mut data = case_data(&case);
    data.exam_info["uitleg_rtti"]["I"] = Value::from("#bestaatniet()");
    let err = compile(&data, true).unwrap_err();
    assert_eq!(err.diagnostics[0].message, "unknown variable: bestaatniet");
    let text = err.to_text();
    assert!(
        text.contains("help: while calling `niveau_uitleg_section`"),
        "{text}"
    );
    assert!(
        !text.contains("while calling while calling"),
        "review m1: {text}"
    );
}

#[test]
fn t27_rapport_markup_with_the_old_guard_output_now_compiles() {
    // The golden's data is what the reference UI sent: its `$` guard left one unescaped `$` in
    // its own warning, so the reference failed with "unclosed delimiter" (T27). The template
    // guard counts that `$` and escapes it, so the rapport compiles with the red warning.
    let case = load_case("rapport-markup");
    assert!(!case["result"]["success"].as_bool().unwrap());
    let data = case_data(&case);
    let students = data.students.as_array().unwrap().len();
    let doc = compile(&data, true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    assert_eq!(doc.pages().len(), 2 * students);
    let all: String = (0..doc.pages().len()).map(|p| page_text(&doc, p)).collect();
    assert!(all.contains("$-teken niet gesloten"), "{all}");
}

#[test]
fn t26_a_score_colour_that_is_not_a_colour_does_not_break_the_rapport() {
    // rapport-tiny: the reference failed with "color string contains non-hexadecimal letters"
    // on `dot_color: "#NaNNaNNaN"` (a typed score such as `abc`, quirk T26).
    let case = load_case("rapport-tiny");
    assert!(!case["result"]["success"].as_bool().unwrap());
    let data = case_data(&case);
    let students = data.students.as_array().unwrap().len();
    let doc = compile(&data, true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    assert_eq!(doc.pages().len(), 2 * students);
    // Review 5a n5: the two rows with the broken colour are drawn. Their score arrives as 0
    // (`toTypst(NaN)` in the old payload), so they read "0 / max", as the reference would have.
    let vragen = data.students[0]["vragen"].as_array().unwrap();
    let broken: Vec<&str> = vragen
        .iter()
        .filter(|v| v["dot_color"] == "#NaNNaNNaN")
        .map(|v| v["label"].as_str().unwrap())
        .collect();
    assert_eq!(broken, ["III12", "III16"]);
    let text = page_text(&doc, 0);
    assert!(text.contains("III12I0 / 3"), "{text}");
    assert!(text.contains("III16IDiag.0 / 1"), "{text}");
}

#[test]
fn t26_a_score_that_is_not_a_number_counts_as_not_entered() {
    let case = load_case("rapport-one-student");
    let mut data = case_data(&case);
    let vraag = &mut data.students[0]["vragen"][0];
    vraag["score"] = Value::from("abc");
    vraag["dot_color"] = Value::from("#NaNNaNNaN");
    let doc = compile(&data, true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    // The scoretabel row reads "N / 5", as for an empty score.
    assert!(
        page_text(&doc, 0).contains("I1RN / 5"),
        "{}",
        page_text(&doc, 0)
    );
}

#[test]
fn review_m1_optional_fields_sent_as_null_compile_as_in_the_reference() {
    // `normaliseForTypst` sends an `undefined` field as `null` (toTypst: `none`) and `NaN` as 0.
    let case = load_case("rapport-one-student");
    let mut data = case_data(&case);
    data.students[0]["observaties"] = serde_json::json!([
        { "icon": "🧮", "naam": "Rekenfout", "uitleg": null, "leeradvies": null }
    ]);
    data.students[0]["vragen"][0]["class_avg"] = Value::from(0);
    let doc = compile(&data, true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    assert!(page_text(&doc, 0).contains("Rekenfout"));
}

#[test]
fn t11_an_odd_dollar_in_uitleg_rtti_shows_the_warning_instead_of_failing() {
    let case = load_case("rapport-one-student");
    let mut data = case_data(&case);
    data.exam_info["uitleg_rtti"]["T1"] = Value::from("Kost $5 per stuk.");
    let doc = compile(&data, true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    let text = page_text(&doc, 1);
    assert!(text.contains("$-teken niet gesloten"), "{text}");
    assert!(text.contains("Kost $5 per stuk."), "{text}");
}

#[test]
fn review_m2_an_escaped_dollar_is_not_counted_by_the_guard() {
    // The reference rendered `\$` as a literal dollar (uitleg had no guard).
    let case = load_case("rapport-one-student");
    let mut data = case_data(&case);
    data.exam_info["uitleg_rtti"]["T1"] = Value::from("Kost \\$5.");
    data.exam_info["uitleg_rtti"]["T2"] = Value::from("Kost \\$5 of $x$ en $.");
    let doc = compile(&data, true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    let text = page_text(&doc, 1);
    assert!(text.contains("Kost $5."), "{text}");
    assert_eq!(text.matches("niet gesloten").count(), 1, "{text}");
}

#[test]
fn even_dollars_in_uitleg_rtti_stay_math() {
    let case = load_case("rapport-one-student");
    let mut data = case_data(&case);
    data.exam_info["uitleg_rtti"]["R"] = Value::from("Formule $v = s/t$.");
    let doc = compile(&data, true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    let text = page_text(&doc, 1);
    assert!(!text.contains("niet gesloten"), "{text}");
    assert!(!text.contains('$'), "{text}");
}

#[test]
fn the_pdf_is_deterministic_with_a_fixed_clock() {
    let case = load_case("rapport-one-student");
    let data = case_data(&case);
    let (_tmp, dir) = data_dir(true);
    let a = render_rapport_pdf(fonts(), &data, &dir, fixed_now()).unwrap();
    // Review 5a n4: without the memoisation cache the second compile does all the work again,
    // as a new process would.
    typst::comemo::evict(0);
    let b = render_rapport_pdf(fonts(), &data, &dir, fixed_now()).unwrap();
    assert!(a.output.starts_with(b"%PDF-"));
    assert_eq!(a.output, b.output);
    assert!(a.warnings.is_empty(), "{:?}", a.warnings);
}

/// A real rapport (embedded fonts, colour emoji as Type3 glyphs) for the Playwright check that
/// pdf.js shows it under the strict CSP (`ui/e2e/real-pdf.spec.ts`, backlog 3a m8). The mock's
/// canned PDF only uses Helvetica.
#[test]
fn writes_a_real_rapport_for_the_csp_check() {
    let case = load_case("rapport-valid");
    let (_tmp, dir) = data_dir(true);
    let pdf = render_rapport_pdf(fonts(), &case_data(&case), &dir, fixed_now()).unwrap();
    let out = std::path::Path::new(env!("CARGO_TARGET_TMPDIR")).join("e2e/rapport-valid.pdf");
    std::fs::create_dir_all(out.parent().unwrap()).unwrap();
    std::fs::write(&out, &pdf.output).unwrap();
}

/// One student of the one-student golden, changed by `change`.
fn one_student(change: impl FnOnce(&mut serde_json::Map<String, Value>)) -> RapportData {
    let mut data = case_data(&load_case("rapport-one-student"));
    change(data.students[0].as_object_mut().unwrap());
    data
}

fn all_text(doc: &PagedDocument) -> String {
    (0..doc.pages().len()).map(|p| page_text(doc, p)).collect()
}

#[test]
fn decision_6_an_override_without_scores_shows_only_the_grade() {
    let data = one_student(|s| {
        s.insert("grade_only".into(), true.into());
        s.insert("grade".into(), "7,5".into());
        s.insert("grade_overridden".into(), true.into());
        s.insert("vragen".into(), serde_json::json!([]));
        s.insert("leeradvies_rows".into(), serde_json::json!([]));
    });
    let doc = compile(&data, true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    let text = squash(&all_text(&doc));
    assert!(text.contains(&squash("Je cijfer is een 7,5.")), "{text}");
    assert!(text.contains(&squash("met de hand overschreven")), "{text}");
    assert!(!text.contains(&squash("punten behaald")), "{text}");
    assert!(!text.contains(&squash("Uitleg RTTI")), "{text}");
    assert_eq!(doc.pages().len() % 2, 0, "each student has whole sheets");
}

#[test]
fn review_m2_the_template_prints_the_core_percentage() {
    let data = one_student(|s| {
        s.insert("score".into(), 23.into());
        s.insert("max_score".into(), 40.into());
        s.insert("score_pct".into(), 58.into());
    });
    let doc = compile(&data, true).unwrap().output;
    assert!(squash(&all_text(&doc)).contains(&squash("had dus 58% goed")));
}

#[test]
fn decision_15_the_advice_table_has_an_i_row() {
    let data = one_student(|s| {
        s.insert(
            "leeradvies_rows".into(),
            serde_json::json!([{ "cat": "I", "score_str": "12 / 20 (60%)", "advies": "I midden." }]),
        );
    });
    let doc = compile(&data, true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    let text = squash(&all_text(&doc));
    assert!(text.contains(&squash("12 / 20 (60%)")), "{text}");
    assert!(text.contains(&squash("I midden.")), "{text}");
}

#[test]
fn decision_16_the_ranking_line_says_what_is_true() {
    // The histogram and its line need 10 grades in the class.
    let mut data = case_data(&load_case("rapport-valid"));
    let students = data.students.as_array_mut().unwrap();
    assert!(students.len() >= 10);
    students[0]["ranking"] = "top10".into();
    students[1]["ranking"] = "top20".into();
    for s in students.iter_mut().skip(2) {
        s["ranking"] = Value::Null;
    }
    let text = squash(&all_text(&compile(&data, true).unwrap().output));
    assert!(text.contains(&squash("de beste 10% van de toetsresultaten")));
    assert!(text.contains(&squash("de beste 20% van de toetsresultaten")));
    assert!(!text.contains(&squash("beste 33%")));
    assert!(!text.contains(&squash("beste 67%")));
}

#[test]
fn review_5a_m3_a_failing_teacher_text_is_named() {
    let case = load_case("rapport-one-student");
    let (_tmp, dir) = data_dir(true);
    let name = case_data(&case).students[0]["name"]
        .as_str()
        .unwrap()
        .to_owned();

    let mut data = case_data(&case);
    data.exam_info["uitleg_rtti"]["I"] = Value::from("#bestaatniet()");
    let err = render_rapport_pdf(fonts(), &data, &dir, fixed_now()).unwrap_err();
    assert_eq!(
        err.diagnostics[0].hints[0],
        "de fout zit in de uitleg bij I"
    );

    let mut data = case_data(&case);
    let row = &mut data.students[0]["leeradvies_rows"][1];
    let cat = row["cat"].as_str().unwrap().to_owned();
    row["advies"] = Value::from("Oefen met #ook_niet.");
    let err = render_rapport_pdf(fonts(), &data, &dir, fixed_now()).unwrap_err();
    assert_eq!(
        err.diagnostics[0].hints[0],
        format!("de fout zit in het leeradvies bij {cat} voor {name}")
    );
}

/// Decision 188 (user, 2026-12-10): a wiskunde test of several subcategories gives each student
/// the RTTI uitleg of their own subcategory (`student.uitleg_rtti`); without it, the exam's.
#[test]
fn a_student_has_their_own_rtti_uitleg_when_given() {
    let case = load_case("rapport-one-student");
    let mut data = case_data(&case);
    data.exam_info["uitleg_rtti"]["R"] = Value::from("Uitleg van de toets.");
    let doc = compile(&data, true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    assert!(squash(&page_text(&doc, 1)).contains("Uitlegvandetoets."));
    data.students[0]["uitleg_rtti"] = serde_json::json!({
        "R": "Uitleg van wiskunde C.", "T1": "", "T2": "", "I": ""
    });
    let doc = compile(&data, true)
        .unwrap_or_else(|e| panic!("{}", e.to_text()))
        .output;
    let text = squash(&page_text(&doc, 1));
    assert!(text.contains("UitlegvanwiskundeC."), "{text}");
    assert!(!text.contains("Uitlegvandetoets."), "{text}");
}

#[test]
fn a_failing_own_uitleg_is_named_with_the_student() {
    let case = load_case("rapport-one-student");
    let (_tmp, dir) = data_dir(true);
    let mut data = case_data(&case);
    let name = data.students[0]["name"].as_str().unwrap().to_owned();
    data.students[0]["uitleg_rtti"] = serde_json::json!({
        "R": "", "T1": "#bestaatniet()", "T2": "", "I": ""
    });
    let err = render_rapport_pdf(fonts(), &data, &dir, fixed_now()).unwrap_err();
    assert_eq!(
        err.diagnostics[0].hints[0],
        format!("de fout zit in de uitleg bij T1 voor {name}")
    );
}

/// A toets with the choices of 1.6 (M6.5, board 167): its data is `buildRapportData`'s output,
/// checked in `ui/tests/domain/rapport-niveaus.test.ts`.
fn niveaus_data(id: &str) -> RapportData {
    let args = decode(&load_case(id)["call"]["args"]);
    RapportData {
        students: args[1].clone(),
        exam_info: args[2].clone(),
    }
}

fn niveaus_golden(id: &str) {
    let doc = compile(&niveaus_data(id), true)
        .unwrap_or_else(|e| panic!("{id}: {}", e.to_text()))
        .output;
    assert_matches_golden(id, &load_case(id), &doc);
}

#[test]
fn rapport_obit_matches_the_golden() {
    niveaus_golden("rapport-obit");
}

#[test]
fn rapport_bloom_matches_the_golden() {
    niveaus_golden("rapport-bloom");
}

#[test]
fn rapport_geen_matches_the_golden() {
    niveaus_golden("rapport-geen");
}

#[test]
fn rapport_two_marks_matches_the_golden() {
    niveaus_golden("rapport-two-marks");
}

/// The text of the first student's first page after `change`, squashed.
fn first_page(id: &str, change: impl FnOnce(&mut RapportData)) -> String {
    let mut data = niveaus_data(id);
    change(&mut data);
    let doc = compile(&data, true).unwrap_or_else(|e| panic!("{}", e.to_text()));
    squash(&page_text(&doc.output, 0))
}

/// M6 decision 64: a sentence per cijferbepaling.
#[test]
fn the_sentence_says_how_the_cijfer_came_about() {
    for (norm, zin) in [
        (
            serde_json::json!({"methode": "nterm", "n_term": 1}),
            "De N-term is N=1,0.",
        ),
        (
            serde_json::json!({"methode": "cesuur", "percentage": 60, "cijfer": 5.5}),
            "Voor een 5,5 had je 60% van de punten nodig.",
        ),
        (
            serde_json::json!({"methode": "goed", "punten": 4}),
            "Elke 4 punten zijn één cijferpunt waard.",
        ),
        (
            serde_json::json!({"methode": "goed", "punten": 1}),
            "Elk punt is één cijferpunt waard.",
        ),
        (
            serde_json::json!({"methode": "fout", "punten": 2.5}),
            "Elke 2,5 punten die je miste, kosten één cijferpunt.",
        ),
        (
            serde_json::json!({"methode": "fout", "punten": 1}),
            "Elk punt dat je miste, kost één cijferpunt.",
        ),
        // A damaged norm.
        (serde_json::json!({"methode": "onbekend"}), "90% goed."),
    ] {
        let p1 = first_page("rapport-bloom", |d| d.exam_info["norm"] = norm);
        let want = squash(&format!("{zin} Je cijfer is een 8,9."));
        assert!(p1.contains(&want), "{want}: {p1}");
    }
}

#[test]
fn the_sentence_of_two_marks_names_both_levels() {
    let twee = |m: &str, havo: Value, vwo: Value| {
        let met = |mut v: Value| {
            v["methode"] = m.into();
            v
        };
        serde_json::json!({"havo": met(havo), "vwo": met(vwo)})
    };
    let n = |v: f64| serde_json::json!({ "n_term": v });
    let p = |v: f64| serde_json::json!({ "punten": v });
    let c = |pct: u8, v: f64| serde_json::json!({"percentage": pct, "cijfer": v});
    let begin = "Op havoniveau is je cijfer een 9,1";
    for (norms, zin) in [
        (
            twee("nterm", n(1.5), n(1.0)),
            " (N=1,5), op vwoniveau een 8,9 (N=1,0).",
        ),
        (
            twee("cesuur", c(50, 5.5), c(60, 6.0)),
            ", op vwoniveau een 8,9. Voor een 5,5 had je op havoniveau 50% van de punten nodig en \
             voor een 6,0 op vwoniveau 60%.",
        ),
        (
            twee("goed", p(1.0), p(4.5)),
            ", op vwoniveau een 8,9. Op havoniveau is elk punt één cijferpunt waard, op vwoniveau \
             elke 4,5 punten.",
        ),
        (
            twee("fout", p(4.5), p(1.0)),
            ", op vwoniveau een 8,9. Op havoniveau kosten elke 4,5 punten die je miste één \
             cijferpunt, op vwoniveau elk punt.",
        ),
    ] {
        let p1 = first_page("rapport-two-marks", |d| d.exam_info["norms"] = norms);
        let want = squash(&format!("{begin}{zin}"));
        assert!(p1.contains(&want), "{want}: {p1}");
    }
}

/// M6 decision 75: with one of two marks damaged there is a rapport, without the cijferbepaling.
#[test]
fn a_damaged_norm_of_one_mark_says_nothing_of_the_cijferbepaling() {
    let half = serde_json::json!({
        "havo": {"methode": "cesuur", "percentage": 50, "cijfer": 5.5},
        "vwo": {"methode": "onbekend"},
    });
    for norms in [half, serde_json::json!({})] {
        for marks in [2, 1] {
            let p1 = first_page("rapport-two-marks", |d| {
                d.exam_info["norms"] = norms.clone();
                let cijfers = d.students[0]["cijfers"].as_array_mut().unwrap();
                cijfers.drain(..2 - marks);
            });
            let want = if marks == 2 {
                "Op havoniveau is je cijfer een 9,1, op vwoniveau een 8,9."
            } else {
                "Je cijfer is een 8,9."
            };
            assert!(p1.contains(&squash(want)), "{want}: {p1}");
            assert!(!p1.contains("vandepuntennodig"), "{p1}");
        }
    }
}

/// M6 decision 83: the ranking is per mark; one line when both say the same.
#[test]
fn the_ranking_line_names_the_level_only_when_the_marks_differ() {
    let lines = |havo: Value, vwo: Value| {
        let mut data = niveaus_data("rapport-two-marks");
        data.students.as_array_mut().unwrap().truncate(1);
        data.students[0]["cijfers"][0]["ranking"] = havo;
        data.students[0]["cijfers"][1]["ranking"] = vwo;
        let text = squash(&all_text(&compile(&data, true).unwrap().output));
        let once = text.matches("Jeresultaathoort").count();
        (
            once,
            text.contains("opvwoniveauhoort"),
            text.contains("ophavoniveauhoort"),
        )
    };
    let (top10, top20) = (Value::from("top10"), Value::from("top20"));
    assert_eq!(lines(top10.clone(), top10.clone()), (1, false, false));
    assert_eq!(lines(Value::Null, Value::Null), (0, false, false));
    assert_eq!(lines(Value::Null, top10.clone()), (0, true, false));
    assert_eq!(lines(top20, top10.clone()), (0, true, true));

    // Only the havo mark has enough cijfers for a histogram: the line says which one it is about.
    let mut data = niveaus_data("rapport-two-marks");
    data.students.as_array_mut().unwrap().truncate(1);
    data.students[0]["cijfers"][0]["ranking"] = top10;
    data.exam_info["grade_bins_per"]["vwo"] = Value::Null;
    let text = squash(&all_text(&compile(&data, true).unwrap().output));
    assert!(text.contains("ophavoniveauhoort"), "{text}");
}

#[test]
fn a_failing_uitleg_of_a_bloom_level_is_named() {
    let mut data = niveaus_data("rapport-bloom");
    data.exam_info["uitleg"]["C"] = Value::from("#bestaatniet()");
    let (_tmp, dir) = data_dir(true);
    let err = render_rapport_pdf(fonts(), &data, &dir, fixed_now()).unwrap_err();
    assert!(
        err.to_text().contains("de uitleg bij C"),
        "{}",
        err.to_text()
    );
}
