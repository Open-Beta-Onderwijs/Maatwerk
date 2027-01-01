// SPDX-License-Identifier: AGPL-3.0-or-later

//! The rapport (path A of `typst-contract.md`): all students of one toets in one PDF, the
//! PO rapport (step 24): all graded students of one PO, and the empty rubric (step 51).
//!
//! The World holds `/__maatwerk/main.typ` (entry), `/__maatwerk/rapport.typ` (template; the PO
//! rapport also `rapport-po.typ`, which imports the shared parts of `rapport.typ`) and
//! `/__maatwerk/data.json` (this request), and mounts only `/data/afbeeldingen` (the watermark,
//! drawn only when it exists).

use std::collections::HashSet;
use std::sync::Arc;

use serde::{Deserialize, Serialize};
use serde_json::Value;
use time::OffsetDateTime;
use typst::foundations::Bytes;

use super::compile::{
    CompileError, Compiled, compile_document, compile_pdf, compile_svg_pages, evicting_once,
    is_timed_out, limited, render_time_limit, run_limited,
};
use super::fonts::FontStore;
use super::world::{INTERNAL_DIR, MaatwerkWorld, Mount, WorldSpec};
use crate::assets;
use crate::paths::DataDir;
use crate::storage::IMAGES_DIR;

/// The data the UI builds for the rapport (`ui/src/domain/rapport.ts`, `typst-contract.md` 2.1).
/// Passed to the template unchanged as JSON; the template is the consumer of the field contract.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RapportData {
    pub exam_info: serde_json::Value,
    pub students: serde_json::Value,
}

/// The data the UI builds for the PO rapport (`ui/src/domain/po-rapport.ts`; the field contract
/// is at the top of `rapport-po.typ`). Passed to the template unchanged as JSON.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct PoRapportData {
    pub po_info: serde_json::Value,
    pub students: serde_json::Value,
}

/// The data the UI builds for the empty rubric (step 51, `ui/src/domain/rubric-print.ts`; the
/// field contract is at the top of `rapport-po.typ`). Passed to the template unchanged as JSON.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct RubricPrintData {
    pub rubric_info: serde_json::Value,
}

/// The school's watermark, relative to the data folder (`/data/afbeeldingen/...` in the
/// template; `fotos/` before format v3).
const WATERMARK: &str = "afbeeldingen/school-watermerk.svg";

/// A larger watermark file is left out of the rapport.
const WATERMARK_MAX: u64 = 5 * 1024 * 1024;

/// What the entry point reads from `data.json`.
#[derive(Serialize)]
struct Payload<'a, D> {
    #[serde(flatten)]
    data: &'a D,
    watermark: bool,
}

/// The sandboxed World for one rapport.
pub fn rapport_world(
    fonts: Arc<FontStore>,
    data: &RapportData,
    data_dir: &DataDir,
    now: OffsetDateTime,
) -> MaatwerkWorld {
    world(fonts, assets::RAPPORT_MAIN_TYP, &[], data, data_dir, now)
}

/// The sandboxed World for one PO rapport.
pub fn po_rapport_world(
    fonts: Arc<FontStore>,
    data: &PoRapportData,
    data_dir: &DataDir,
    now: OffsetDateTime,
) -> MaatwerkWorld {
    world(
        fonts,
        assets::RAPPORT_PO_MAIN_TYP,
        &[("rapport-po.typ", assets::RAPPORT_PO_TYP)],
        data,
        data_dir,
        now,
    )
}

/// The sandboxed World for one empty rubric (step 51).
pub fn rubric_print_world(
    fonts: Arc<FontStore>,
    data: &RubricPrintData,
    data_dir: &DataDir,
    now: OffsetDateTime,
) -> MaatwerkWorld {
    world(
        fonts,
        assets::RAPPORT_RUBRIC_MAIN_TYP,
        &[("rapport-po.typ", assets::RAPPORT_PO_TYP)],
        data,
        data_dir,
        now,
    )
}

/// A rapport World: `main` as the entry, `rapport.typ` and `extra` templates beside it.
fn world<D: Serialize>(
    fonts: Arc<FontStore>,
    main: &'static str,
    extra: &[(&str, &'static str)],
    data: &D,
    data_dir: &DataDir,
    now: OffsetDateTime,
) -> MaatwerkWorld {
    // T4: the template draws the watermark only when the school has one (the reference failed
    // without it). Looked up as the World does, so `Fotos/` from a Windows folder counts (T32).
    let watermark = super::world::find_ignoring_case(data_dir.root(), WATERMARK.split('/'))
        // Not through a link: the World refuses one, and the rapport would fail as before T4.
        // Nor a huge file, which only a broken or hostile upload makes (security review m4).
        .is_some_and(|p| {
            std::fs::symlink_metadata(p).is_ok_and(|m| m.is_file() && m.len() <= WATERMARK_MAX)
        });
    let json =
        serde_json::to_vec(&Payload { data, watermark }).expect("JSON values always serialise");
    let file = |name: &str| format!("/{INTERNAL_DIR}/{name}");
    let mut files = vec![
        (file("main.typ"), Bytes::from_string(main)),
        (file("rapport.typ"), Bytes::from_string(assets::RAPPORT_TYP)),
        (file("data.json"), Bytes::new(json)),
    ];
    files.extend(
        extra
            .iter()
            .map(|(name, text)| (file(name), Bytes::from_string(*text))),
    );
    MaatwerkWorld::new(
        fonts,
        WorldSpec {
            main: file("main.typ"),
            files,
            mounts: vec![images_mount(data_dir)],
            inputs: None,
            now,
        },
    )
}

/// Compiles the rapport to PDF.
pub fn render_rapport_pdf(
    fonts: Arc<FontStore>,
    data: &RapportData,
    data_dir: &DataDir,
    now: OffsetDateTime,
) -> Result<Compiled<Vec<u8>>, CompileError> {
    let world = rapport_world(fonts.clone(), data, data_dir, now);
    limited("Het rapport", move || compile_pdf(&world))
        .map_err(|e| name_eval_field_limited(e, &fonts, data_dir, now, rapport_eval_fields(data)))
}

/// Compiles the PO rapport to PDF.
pub fn render_po_rapport_pdf(
    fonts: Arc<FontStore>,
    data: &PoRapportData,
    data_dir: &DataDir,
    now: OffsetDateTime,
) -> Result<Compiled<Vec<u8>>, CompileError> {
    let world = po_rapport_world(fonts.clone(), data, data_dir, now);
    limited("Het PO-rapport", move || compile_pdf(&world))
        .map_err(|e| name_eval_field_limited(e, &fonts, data_dir, now, po_eval_fields(data)))
}

/// Compiles the empty rubric to PDF. It evaluates no teacher markup (the levels are plain text).
pub fn render_rubric_pdf(
    fonts: Arc<FontStore>,
    data: &RubricPrintData,
    data_dir: &DataDir,
    now: OffsetDateTime,
) -> Result<Compiled<Vec<u8>>, CompileError> {
    let world = rubric_print_world(fonts, data, data_dir, now);
    limited("De rubric", move || compile_pdf(&world))
}

/// The empty rubric as one SVG per page: the rubric preview panel (step 51b).
pub fn render_rubric_svg_pages(
    fonts: Arc<FontStore>,
    data: &RubricPrintData,
    data_dir: &DataDir,
    now: OffsetDateTime,
) -> Result<Compiled<Vec<String>>, CompileError> {
    let world = rubric_print_world(fonts, data, data_dir, now);
    limited("De rubric", move || compile_svg_pages(&world))
}

/// A teacher text the template evaluates as markup (`eval` in `rapport.typ`), and where the
/// teacher finds it, in the words of the hint.
struct EvalField {
    place: String,
    text: String,
}

fn str_of<'a>(v: &'a Value, key: &str) -> &'a str {
    v.get(key).and_then(Value::as_str).unwrap_or("")
}

fn items(v: &Value) -> &[Value] {
    v.as_array().map_or(&[], Vec::as_slice)
}

/// The toets rapport's markup texts: the explanations of the levels (`niveaus` of OBIT and Bloom, else
/// RTTI; not for an "alleen puntentotaal" exam, whose rapport does not show them), then each student's own explanations (decision 188)
/// and leeradvies rows.
fn rapport_eval_fields(data: &RapportData) -> Vec<EvalField> {
    let total = data.exam_info["total"].as_bool() == Some(true);
    let niveaus = data.exam_info["niveaus"].as_array();
    let cats: Vec<&str> = match niveaus {
        _ if total => vec![],
        Some(niveaus) => niveaus.iter().map(|n| str_of(n, "letter")).collect(),
        None => vec!["R", "T1", "T2", "I"],
    };
    let key = if niveaus.is_some() {
        "uitleg"
    } else {
        "uitleg_rtti"
    };
    let mut out: Vec<EvalField> = cats
        .iter()
        .map(|cat| EvalField {
            place: format!("de uitleg bij {cat}"),
            text: str_of(&data.exam_info[key], cat).to_owned(),
        })
        .collect();
    for s in items(&data.students) {
        if let Some(own) = s.get(key).filter(|v| v.is_object()) {
            out.extend(cats.iter().map(|cat| EvalField {
                place: format!("de uitleg bij {cat} voor {}", str_of(s, "name")),
                text: str_of(own, cat).to_owned(),
            }));
        }
        for row in items(&s["leeradvies_rows"]) {
            out.push(EvalField {
                place: format!(
                    "het leeradvies bij {} voor {}",
                    str_of(row, "cat"),
                    str_of(s, "name")
                ),
                text: str_of(row, "advies").to_owned(),
            });
        }
    }
    out
}

/// The PO rapport's markup texts: the leeradvies of each observatie, general or per category.
fn po_eval_fields(data: &PoRapportData) -> Vec<EvalField> {
    let mut out = Vec::new();
    for s in items(&data.students) {
        let general = items(&s["observaties"]).iter();
        let per_category = items(&s["categories"])
            .iter()
            .flat_map(|c| items(&c["observaties"]));
        for o in general.chain(per_category) {
            out.push(EvalField {
                place: format!(
                    "het leeradvies bij de observatie {} voor {}",
                    str_of(o, "naam"),
                    str_of(s, "name")
                ),
                text: str_of(o, "leeradvies").to_owned(),
            });
        }
    }
    out
}

/// `/data/afbeeldingen`: the folder as spelled on disk, so a Windows-made `Afbeeldingen/` works
/// on Linux (security review n2).
fn images_mount(data_dir: &DataDir) -> Mount {
    Mount::dir(
        "/data/afbeeldingen",
        super::world::find_ignoring_case(data_dir.root(), [IMAGES_DIR])
            .unwrap_or_else(|| data_dir.root().join(IMAGES_DIR)),
    )
    .within(data_dir.root())
}

/// Review 5a m3: an error in an eval'd text points into `rapport.typ`, not at the text. After a
/// failed rapport, each distinct text is compiled on its own; the first one that fails is named
/// in a hint on the first error. Costs nothing when the rapport compiles.
/// [`name_eval_field`] within the render time limit (it compiles every text again, one of which
/// may be the loop): past it, or after a time-out of the render itself, `err` as it is.
fn name_eval_field_limited(
    err: CompileError,
    fonts: &Arc<FontStore>,
    data_dir: &DataDir,
    now: OffsetDateTime,
    fields: Vec<EvalField>,
) -> CompileError {
    if is_timed_out(&err) {
        return err;
    }
    let (fonts, data_dir, plain) = (fonts.clone(), data_dir.clone(), err.clone());
    // One eviction for all texts, not one per text (review 1.0 n12: an open editor's cache).
    run_limited(
        render_time_limit(),
        || false,
        move || evicting_once(|| name_eval_field(err, &fonts, &data_dir, now, &fields)),
    )
    .unwrap_or(plain)
}

fn name_eval_field(
    mut err: CompileError,
    fonts: &Arc<FontStore>,
    data_dir: &DataDir,
    now: OffsetDateTime,
    fields: &[EvalField],
) -> CompileError {
    let mut seen = HashSet::new();
    let failing = fields
        .iter()
        .filter(|f| !f.text.is_empty() && seen.insert(f.text.as_str()))
        .find(|f| compile_document(&eval_world(fonts.clone(), &f.text, data_dir, now)).is_err());
    if let (Some(field), Some(first)) = (failing, err.diagnostics.first_mut()) {
        first
            .hints
            .insert(0, format!("de fout zit in {}", field.place));
    }
    err
}

/// A World that evaluates one text as the rapport template does, with the same image folder
/// (review 39 n4: a text drawing an image would otherwise be blamed).
fn eval_world(
    fonts: Arc<FontStore>,
    text: &str,
    data_dir: &DataDir,
    now: OffsetDateTime,
) -> MaatwerkWorld {
    const MAIN: &str = "#import \"rapport.typ\": _guard_markup, _eval_scope\n\
        #eval(_guard_markup(json(\"data.json\").text), mode: \"markup\", scope: _eval_scope)\n";
    let json = serde_json::to_vec(&serde_json::json!({ "text": text }))
        .expect("JSON values always serialise");
    let file = |name: &str| format!("/{INTERNAL_DIR}/{name}");
    MaatwerkWorld::new(
        fonts,
        WorldSpec {
            main: file("main.typ"),
            files: vec![
                (file("main.typ"), Bytes::from_string(MAIN)),
                (file("rapport.typ"), Bytes::from_string(assets::RAPPORT_TYP)),
                (file("data.json"), Bytes::new(json)),
            ],
            mounts: vec![images_mount(data_dir)],
            inputs: None,
            now,
        },
    )
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::*;
    use crate::typst_svc::compile::{timed_out, with_render_limit};
    use crate::typst_svc::diagnostics::Diagnostic;

    fn fixed_now() -> OffsetDateTime {
        OffsetDateTime::from_unix_timestamp(1_767_225_600).unwrap()
    }

    #[test]
    fn review_1_0_m61_a_looping_text_past_the_limit_leaves_the_error_as_it_is() {
        let tmp = tempfile::tempdir().unwrap();
        let data_dir = DataDir::open(tmp.path()).unwrap();
        let fonts = Arc::new(FontStore::new(false));
        let err = CompileError {
            diagnostics: vec![Diagnostic::error("unknown variable")],
        };
        let fields = || {
            vec![EvalField {
                place: "het leeradvies".to_owned(),
                text: "#for i in range(100000000) {}".to_owned(),
            }]
        };
        let named = with_render_limit(Duration::from_millis(200), || {
            name_eval_field_limited(err.clone(), &fonts, &data_dir, fixed_now(), fields())
        });
        assert_eq!(
            named.diagnostics, err.diagnostics,
            "no hint after the limit"
        );
        // A render that already timed out is not compiled again.
        let late = timed_out("Het rapport");
        let kept = name_eval_field_limited(late.clone(), &fonts, &data_dir, fixed_now(), fields());
        assert_eq!(kept.diagnostics, late.diagnostics);
    }
}
