// SPDX-License-Identifier: AGPL-3.0-or-later

//! Tauri commands for Typst and the PDFs it makes (`ipc-api.md` methods 28, 30-32; ADR-0002
//! section 9). PDFs go to the output folder; the UI gets an output ID, which the viewer loads
//! through the `maatwerk-out` URI scheme (`scheme.rs`) and which printing copies into
//! `rapporten/`.

use maatwerk_core::outputs::{self, PrintName};
use maatwerk_core::paths::RelPath;
use maatwerk_core::typst_svc::{
    self, BatchError, BatchJob, BatchOptions, BatchProgress, Diagnostic, JobWarning, Mode,
    OpdrachtHeader, OpdrachtInputs, PoRapportData, ProjectFileStatus, RapportData, RubricPrintData,
    TypstProject, local_now,
};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use specta::Type;
use tauri::{AppHandle, Runtime, State};
use tauri_plugin_opener::OpenerExt;
use tauri_specta::Event;

use crate::commands::{
    Res, blocking, check_opdracht_change, check_opdracht_read, require_admin, require_login,
};
use crate::error::CommandError;
use crate::state::{Core, Shared};

/// Progress of a batch: once with `done: 0`, then after every job (`assignment:progress`).
#[derive(Debug, Clone, Serialize, Type, Event)]
#[tauri_specta(event_name = "assignment:progress")]
pub struct AssignmentProgress {
    pub done: u32,
    pub total: u32,
}

/// A compiled PDF in the output folder.
#[derive(Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RenderedPdf {
    /// The output ID (not a path): for `pdfUrl`, `open_path` and `print_pdf`.
    pub pdf_path: String,
    /// Warnings as text, e.g. characters no font can draw (the reference dropped them; T14).
    pub warnings: Vec<String>,
}

/// A merged batch in the output folder.
#[derive(Serialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct RenderedBatch {
    pub pdf_path: String,
    /// Pages of the merged PDF, blank duplex pages included.
    pub pages: u32,
    pub warnings: Vec<String>,
}

#[derive(Serialize, Type)]
pub struct RenderedSvg {
    /// One SVG document per page.
    pub pages: Vec<String>,
    pub warnings: Vec<String>,
}

/// One `renderAssignmentBatch` job, as `modals/opdrachten-genereren.js` builds it.
#[derive(Debug, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BatchJobArg {
    pub key: String,
    /// The opdracht folder `opdrachten/<id>/` (C14).
    pub opdracht_id: String,
    pub label: Option<String>,
    /// `{ title, student, group, exam, observaties: [{ icon, name }] }`; fields may be missing.
    pub header: Option<Value>,
    /// `answers` for the answer key, `plain` for the opdracht without the student block (0.23.1);
    /// anything else is the student's opdracht.
    pub mode: Option<String>,
}

#[derive(Debug, Default, Deserialize, Type)]
#[serde(rename_all = "camelCase")]
pub struct BatchOptionsArg {
    /// Default true.
    pub include_answers: Option<bool>,
    /// Default false.
    pub duplex: Option<bool>,
    /// Default `opdrachten.pdf`.
    pub output_name: Option<String>,
}

/// What a printed copy is called (ADR-0002 section 9): `rapporten/<schooljaar>/<YYYY-MM-DD HHmm>
/// <soort> <vak> <groep> <toets>.pdf`. Empty parts are left out.
#[derive(Debug, Deserialize, Type)]
pub struct PrintNameArg {
    pub schooljaar: String,
    pub soort: String,
    pub vak: String,
    pub groep: String,
    pub toets: String,
}

fn warning_texts(warnings: &[Diagnostic]) -> Vec<String> {
    dedup(
        warnings
            .iter()
            .map(|w| typst_svc::to_text(std::slice::from_ref(w))),
    )
}

/// A batch's warnings with the opdracht they belong to (F-04: the dialog shows them), once per
/// opdracht: the same opdracht for 30 students warns 30 times.
fn job_warning_texts(warnings: &[JobWarning]) -> Vec<String> {
    dedup(warnings.iter().map(|w| {
        format!(
            "Opdracht \"{}\":\n{}",
            w.label,
            typst_svc::to_text(std::slice::from_ref(&w.diagnostic))
        )
    }))
}

fn dedup(texts: impl IntoIterator<Item = String>) -> Vec<String> {
    let mut out: Vec<String> = Vec::new();
    for text in texts {
        if !out.contains(&text) {
            out.push(text);
        }
    }
    out
}

fn invalid_file_name(name: &str) -> CommandError {
    CommandError::from(maatwerk_core::Error::InvalidArgument {
        message: format!("Ongeldige bestandsnaam: {name}"),
    })
}

/// The opdracht folder `opdrachten/<id>/` as a project (C14).
fn opdracht_project(core: &Core, opdracht_id: &str) -> Res<TypstProject> {
    check_opdracht_read(core, opdracht_id)?;
    Ok(TypstProject::opdracht(
        core.storage()?.data_dir(),
        opdracht_id,
    )?)
}

/// All students of one toets in one PDF. `examId` is unused, as in the reference. The UI passes
/// the payload through `normaliseForTypst` first.
#[tauri::command]
#[specta::specta]
pub async fn render_rapport_pdf(
    state: State<'_, Shared>,
    exam_id: String,
    students: Value,
    exam_info: Value,
) -> Res<RenderedPdf> {
    let _ = exam_id;
    blocking(state, move |c| {
        require_login(c)?;
        let data = RapportData {
            exam_info,
            students,
        };
        let compiled =
            typst_svc::render_rapport_pdf(c.fonts(), &data, c.storage()?.data_dir(), local_now())
                .map_err(|e| CommandError::typst(e.to_text()))?;
        let pdf_path = c.outputs()?.put("rapport_preview.pdf", &compiled.output)?;
        Ok(RenderedPdf {
            pdf_path,
            warnings: warning_texts(&compiled.warnings),
        })
    })
    .await
}

/// The PO rapport (step 24): all graded students of one PO in one PDF, from the data
/// `ui/src/domain/po-rapport.ts` builds (passed through `normaliseForTypst`). `examId` is unused,
/// as for the toets rapport.
#[tauri::command]
#[specta::specta]
pub async fn render_po_rapport_pdf(
    state: State<'_, Shared>,
    exam_id: String,
    students: Value,
    po_info: Value,
) -> Res<RenderedPdf> {
    let _ = exam_id;
    blocking(state, move |c| {
        require_login(c)?;
        let data = PoRapportData { po_info, students };
        let compiled = typst_svc::render_po_rapport_pdf(
            c.fonts(),
            &data,
            c.storage()?.data_dir(),
            local_now(),
        )
        .map_err(|e| CommandError::typst(e.to_text()))?;
        let pdf_path = c.outputs()?.put("rapport_preview.pdf", &compiled.output)?;
        Ok(RenderedPdf {
            pdf_path,
            warnings: warning_texts(&compiled.warnings),
        })
    })
    .await
}

/// The empty rubric (step 51): the rubric's categories and level boxes without scores, from the
/// data `ui/src/domain/rubric-print.ts` builds. "Afdrukken" saves it with `print_pdf`.
#[tauri::command]
#[specta::specta]
pub async fn render_rubric_pdf(state: State<'_, Shared>, rubric_info: Value) -> Res<RenderedPdf> {
    blocking(state, move |c| {
        require_login(c)?;
        let data = RubricPrintData { rubric_info };
        let compiled =
            typst_svc::render_rubric_pdf(c.fonts(), &data, c.storage()?.data_dir(), local_now())
                .map_err(|e| CommandError::typst(e.to_text()))?;
        let pdf_path = c.outputs()?.put("rubric_preview.pdf", &compiled.output)?;
        Ok(RenderedPdf {
            pdf_path,
            warnings: warning_texts(&compiled.warnings),
        })
    })
    .await
}

/// The rubric preview panel (step 51b): the empty rubric as one SVG per page.
#[tauri::command]
#[specta::specta]
pub async fn render_rubric_svg(state: State<'_, Shared>, rubric_info: Value) -> Res<RenderedSvg> {
    blocking(state, move |c| {
        require_login(c)?;
        let data = RubricPrintData { rubric_info };
        let compiled = typst_svc::render_rubric_svg_pages(
            c.fonts(),
            &data,
            c.storage()?.data_dir(),
            local_now(),
        )
        .map_err(|e| CommandError::typst(e.to_text()))?;
        Ok(RenderedSvg {
            pages: compiled.output,
            warnings: warning_texts(&compiled.warnings),
        })
    })
    .await
}

/// The editor preview: the buffer (`previewContent`) compiled as the opdracht, with the
/// placeholder header, one SVG per page. Without a buffer the saved `opdracht.typ` is compiled
/// (the Opdrachten tab's preview, step 34b). (The old cursor marker is gone since
/// `maatwerk-main 2`; the editor uses `editor_jump_from_cursor`.)
#[tauri::command]
#[specta::specta]
pub async fn render_assignment_svg(
    state: State<'_, Shared>,
    opdracht_id: String,
    title: String,
    preview_content: Option<String>,
) -> Res<RenderedSvg> {
    blocking(state, move |c| {
        let mut project = opdracht_project(c, &opdracht_id)?;
        if let Some(text) = preview_content {
            project = project.with_file(&RelPath::parse("opdracht.typ")?, text);
        }
        let compiled = typst_svc::render_assignment_svg_pages(
            c.fonts(),
            project,
            &OpdrachtInputs::preview(title),
            local_now(),
        )
        .map_err(|e| CommandError::typst(e.to_text()))?;
        Ok(RenderedSvg {
            pages: compiled.output,
            warnings: warning_texts(&compiled.warnings),
        })
    })
    .await
}

/// Compiles every job and merges them in job order; reports `assignment:progress`.
#[tauri::command]
#[specta::specta]
pub async fn render_assignment_batch(
    state: State<'_, Shared>,
    app: AppHandle,
    jobs: Vec<BatchJobArg>,
    opts: Option<BatchOptionsArg>,
) -> Res<RenderedBatch> {
    blocking(state, move |c| {
        let opts = opts.unwrap_or_default();
        if jobs.is_empty() {
            return Err(invalid_argument(BatchError::Empty.to_string()));
        }
        let output_name = opts
            .output_name
            .unwrap_or_else(|| "opdrachten.pdf".to_owned());
        let include_answers = opts.include_answers.unwrap_or(true);
        let mut batch = Vec::with_capacity(jobs.len());
        let mut notes = Vec::new();
        // Once per opdracht, not per job (review 1.0 n14: a class batch read the same files
        // 30 times).
        let mut checked = std::collections::HashSet::new();
        for job in &jobs {
            let mode = job_mode(job.mode.as_deref());
            if mode == Mode::Plain
                && checked.insert(job.opdracht_id.as_str())
                && let Some(note) = plain_mode_note(c, &job.opdracht_id)?
            {
                notes.push(note);
            }
            batch.push(BatchJob {
                key: job.key.clone(),
                label: job.label.clone().unwrap_or_else(|| job.opdracht_id.clone()),
                opdracht: job.opdracht_id.clone(),
                project: opdracht_project(c, &job.opdracht_id)?,
                inputs: OpdrachtInputs {
                    mode,
                    include_answers,
                    header: header(job.header.clone())?,
                },
            });
        }
        outputs::check_output_name(&output_name).map_err(|_| invalid_file_name(&output_name))?;
        let progress = |p: BatchProgress| {
            let event = AssignmentProgress {
                done: u32::try_from(p.done).unwrap_or(u32::MAX),
                total: u32::try_from(p.total).unwrap_or(u32::MAX),
            };
            if let Err(e) = event.emit(&app) {
                tracing::warn!("emitting assignment:progress failed: {e}");
            }
        };
        let options = BatchOptions {
            duplex: opts.duplex.unwrap_or(false),
            workers: None,
        };
        let out =
            typst_svc::render_assignment_batch(c.fonts(), batch, options, local_now(), &progress)
                .map_err(|e| match e {
                BatchError::Empty => invalid_argument(e.to_string()),
                e => CommandError::typst(e.to_string()),
            })?;
        notes.extend(job_warning_texts(&out.warnings));
        Ok(RenderedBatch {
            pdf_path: c.outputs()?.put(&output_name, &out.merged.pdf)?,
            pages: u32::try_from(out.merged.pages).unwrap_or(u32::MAX),
            warnings: notes,
        })
    })
    .await
}

/// A job's `mode`: `answers` (answer key), `plain` (no student block, 0.23.1), else student.
fn job_mode(mode: Option<&str>) -> Mode {
    match mode {
        Some("answers") => Mode::Answers,
        Some("plain") => Mode::Plain,
        _ => Mode::Student,
    }
}

/// Plain mode needs `maatwerk-main 3`: an unchanged older `main.typ` is updated first (as opening
/// the editor does). A copy the teacher changed is left alone; it may still draw the student
/// block, which the returned note says.
fn plain_mode_note(c: &Core, opdracht_id: &str) -> Res<Option<String>> {
    check_opdracht_read(c, opdracht_id)?;
    // Only an opdracht the session may change is updated (step 55a.3).
    let may_update = check_opdracht_change(c, opdracht_id).is_ok();
    let files = typst_svc::project_files(c.storage()?, opdracht_id, may_update)?;
    Ok(main_typ_note(&files))
}

/// The note when `main.typ` (after the silent update) predates the bundled version.
fn main_typ_note(files: &[ProjectFileStatus]) -> Option<String> {
    let main = files.iter().find(|f| f.file == "main.typ");
    let current = main.is_some_and(|f| f.version.unwrap_or(0) >= f.bundled_version);
    (!current).then(|| {
        "main.typ van deze opdracht is aangepast of verouderd. Het blok met leerling, klas en \
         observaties kan daardoor toch zichtbaar zijn. Open de opdracht in de editor en kies \
         bij main.typ \"Herstel standaardversie\" om dat op te lossen."
            .to_owned()
    })
}

fn invalid_argument(message: String) -> CommandError {
    CommandError::from(maatwerk_core::Error::InvalidArgument { message })
}

/// `job.header ?? {}`; missing and `null` fields are empty.
fn header(value: Option<Value>) -> Res<OpdrachtHeader> {
    match value {
        None | Some(Value::Null) => Ok(OpdrachtHeader::default()),
        Some(v) => serde_json::from_value(v)
            .map_err(|e| invalid_argument(format!("invalid opdracht header: {e}"))),
    }
}

/// Opens a render output (by ID) or a printed copy (`rapporten/<schooljaar>/<name>.pdf`) with
/// the OS. Unlike the reference, nothing else: not an absolute path and not other files in the
/// shared folder (ADR-0002 section 7, review 6a M1).
#[tauri::command]
#[specta::specta]
pub async fn open_path<R: Runtime>(
    state: State<'_, Shared>,
    app: AppHandle<R>,
    target: String,
) -> Res<()> {
    let path = blocking(state, move |c| {
        require_login(c)?;
        Ok(outputs::openable_path(c.storage()?, c.outputs()?, &target)?)
    })
    .await?;
    open_with_os(app, path).await
}

/// "Map openen" (step 28): shows a folder of the data folder in the file manager. Folders only,
/// path-checked in the core (`outputs::openable_folder`).
#[tauri::command]
#[specta::specta]
pub async fn open_data_folder<R: Runtime>(
    state: State<'_, Shared>,
    app: AppHandle<R>,
    rel_path: String,
) -> Res<()> {
    let path = blocking(state, move |c| {
        // The admin's "Map openen" (Instellingen, Gegevenscontrole; step 55a.3).
        require_admin(c)?;
        Ok(outputs::openable_folder(c.storage()?, &rel_path)?)
    })
    .await?;
    open_with_os(app, path).await
}

/// "Afdrukken": copies the output into `rapporten/<schooljaar>/` under a descriptive name, opens
/// the copy with the OS and returns its data-relative path. If only the opening fails, the error
/// says where the copy was saved.
#[tauri::command]
#[specta::specta]
pub async fn print_pdf<R: Runtime>(
    state: State<'_, Shared>,
    app: AppHandle<R>,
    pdf_path: String,
    name: PrintNameArg,
) -> Res<String> {
    let (rel, abs) = blocking(state, move |c| {
        require_login(c)?;
        let pdf = c.outputs()?.read(&pdf_path)?;
        let storage = c.storage()?;
        let name = PrintName {
            schooljaar: name.schooljaar,
            soort: name.soort,
            vak: name.vak,
            groep: name.groep,
            toets: name.toets,
        };
        let copy = outputs::print_copy(storage, &pdf, &name, local_now())?;
        Ok((copy.rel.as_str().to_owned(), copy.path))
    })
    .await?;
    open_with_os(app, abs).await.map_err(|e| {
        CommandError::internal(format!(
            "Opgeslagen als {rel}, maar openen lukte niet: {}",
            e.message
        ))
    })?;
    Ok(rel)
}

/// ShellExecute can block (file associations, a slow share): off the async runtime (m5).
/// ShellExecute does not take `\\?\` paths, so the prefix goes (0.4.1).
pub(crate) async fn open_with_os<R: Runtime>(
    app: AppHandle<R>,
    path: std::path::PathBuf,
) -> Res<()> {
    let path = maatwerk_core::paths::os_path(&path);
    tauri::async_runtime::spawn_blocking(move || {
        app.opener()
            .open_path(path.to_string_lossy(), None::<&str>)
            .map_err(|e| CommandError::internal(format!("opening the file failed: {e}")))
    })
    .await
    .map_err(|e| CommandError::internal(format!("open task failed: {e}")))?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn headers_may_be_missing_null_or_partial() {
        assert_eq!(header(None).unwrap(), OpdrachtHeader::default());
        assert_eq!(
            header(Some(Value::Null)).unwrap(),
            OpdrachtHeader::default()
        );
        let h = header(Some(
            serde_json::json!({ "title": "Remweg", "student": null }),
        ))
        .unwrap();
        assert_eq!((h.title.as_str(), h.student.as_str()), ("Remweg", ""));
    }

    #[test]
    fn warnings_are_deduplicated() {
        let w = Diagnostic::error("tofu");
        assert_eq!(warning_texts(&[w.clone(), w]).len(), 1);
    }

    #[test]
    fn batch_warnings_name_the_opdracht_once() {
        let w = |index, label: &str| JobWarning {
            index,
            label: label.to_owned(),
            diagnostic: Diagnostic::error("tofu"),
        };
        let texts = job_warning_texts(&[w(0, "Remweg"), w(1, "Remweg"), w(2, "Hefboom")]);
        assert_eq!(texts.len(), 2, "{texts:?}");
        assert!(texts[0].starts_with("Opdracht \"Remweg\":\n"), "{texts:?}");
        assert!(texts[0].contains("tofu"), "{texts:?}");
        assert!(texts[1].starts_with("Opdracht \"Hefboom\":"), "{texts:?}");
    }

    #[test]
    fn job_modes() {
        assert_eq!(job_mode(Some("plain")), Mode::Plain);
        assert_eq!(job_mode(Some("answers")), Mode::Answers);
        assert_eq!(job_mode(Some("student")), Mode::Student);
        assert_eq!(job_mode(None), Mode::Student);
    }

    /// 0.23.1: plain mode warns when `main.typ` is still older than `maatwerk-main 3`.
    #[test]
    fn plain_mode_notes_an_old_main_typ() {
        use maatwerk_core::typst_svc::ProjectFileState;
        let main = |state, version| ProjectFileStatus {
            file: "main.typ",
            state,
            version,
            bundled_version: 3,
            hash: None,
        };
        for ok in [
            main(ProjectFileState::Current, Some(3)),
            main(ProjectFileState::Updated, Some(3)),
            main(ProjectFileState::Modified, Some(3)),
        ] {
            assert_eq!(main_typ_note(&[ok]), None);
        }
        for old in [
            main(ProjectFileState::Outdated, Some(2)),
            main(ProjectFileState::Modified, None),
            main(ProjectFileState::Missing, None),
        ] {
            let note = main_typ_note(&[old]).expect("a note");
            assert!(note.contains("Herstel standaardversie"), "{note}");
        }
    }
}
