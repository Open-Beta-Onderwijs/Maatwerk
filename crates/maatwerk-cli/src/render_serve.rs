// SPDX-License-Identifier: AGPL-3.0-or-later

//! `render-serve` (step 53b): a developer tool for the screen catalogue
//! (`ui/e2e/catalogue.spec.ts`). It renders what the app's render commands render
//! (`src-tauri/src/render.rs`), for a plain synthetic data folder, so the mock build can show
//! real Typst pages. One JSON request per stdin line, one JSON answer per stdout line; PDFs are
//! written into <out-folder> and answered with their path. Never used by the app.

use std::io::{BufRead, Write};
use std::path::{Path, PathBuf};

use maatwerk_core::paths::{DataDir, RelPath};
use maatwerk_core::typst_svc::{
    self, BatchJob, BatchOptions, Diagnostic, FontStore, Mode, OpdrachtHeader, OpdrachtInputs,
    PoRapportData, RapportData, RubricPrintData, TypstProject, local_now,
};
use serde::Deserialize;
use serde_json::{Value, json};

pub struct ServeArgs {
    data: PathBuf,
    out: PathBuf,
}

impl ServeArgs {
    pub fn parse(rest: &[&str]) -> Result<ServeArgs, String> {
        match rest {
            [data, out] => Ok(ServeArgs {
                data: PathBuf::from(data),
                out: PathBuf::from(out),
            }),
            _ => Err("render-serve takes <data-folder> <out-folder>".to_owned()),
        }
    }

    pub fn run(self) -> std::process::ExitCode {
        if let Err(message) = crate::existing_dir(&self.data) {
            return crate::usage_error(&format!("data folder: {message}"));
        }
        let data = match DataDir::open(&self.data) {
            Ok(d) => d,
            Err(e) => return crate::usage_error(&format!("data folder: {e}")),
        };
        if let Err(e) = std::fs::create_dir_all(&self.out) {
            return crate::usage_error(&format!("out folder: {e}"));
        }
        let fonts = FontStore::shared();
        let stdin = std::io::stdin();
        let mut stdout = std::io::stdout().lock();
        let mut count = 0usize;
        for line in stdin.lock().lines() {
            let Ok(line) = line else { break };
            if line.trim().is_empty() {
                continue;
            }
            count += 1;
            let answer = match serde_json::from_str::<Request>(&line) {
                Ok(req) => {
                    let id = req.id;
                    match handle(&fonts, &data, &self.out, count, req.call) {
                        Ok(mut v) => {
                            v["id"] = json!(id);
                            v
                        }
                        Err(error) => json!({ "id": id, "error": error }),
                    }
                }
                Err(e) => json!({ "id": null, "error": format!("bad request: {e}") }),
            };
            if writeln!(stdout, "{answer}")
                .and_then(|()| stdout.flush())
                .is_err()
            {
                break;
            }
        }
        std::process::ExitCode::SUCCESS
    }
}

#[derive(Deserialize)]
struct Request {
    id: u64,
    #[serde(flatten)]
    call: Call,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
enum Call {
    Rapport {
        students: Value,
        info: Value,
    },
    PoRapport {
        students: Value,
        info: Value,
    },
    RubricPdf {
        info: Value,
    },
    RubricSvg {
        info: Value,
    },
    #[serde(rename_all = "camelCase")]
    AssignmentSvg {
        opdracht_id: String,
        title: String,
        preview_content: Option<String>,
    },
    Batch {
        jobs: Vec<Job>,
        #[serde(default)]
        opts: Opts,
    },
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
struct Job {
    key: String,
    opdracht_id: String,
    label: Option<String>,
    header: Option<Value>,
    mode: Option<String>,
}

#[derive(Default, Deserialize)]
#[serde(rename_all = "camelCase")]
struct Opts {
    include_answers: Option<bool>,
    duplex: Option<bool>,
}

fn texts(warnings: &[Diagnostic]) -> Vec<String> {
    warnings
        .iter()
        .map(|w| typst_svc::to_text(std::slice::from_ref(w)))
        .collect()
}

fn write_pdf(out: &Path, n: usize, bytes: &[u8]) -> Result<String, String> {
    let path = out.join(format!("render-{n}.pdf"));
    crate::write_file(&path, bytes).map_err(|e| e.to_string())?;
    Ok(path.to_string_lossy().into_owned())
}

fn project(data: &DataDir, id: &str) -> Result<TypstProject, String> {
    TypstProject::opdracht(data, id).map_err(|e| e.to_string())
}

fn handle(
    fonts: &std::sync::Arc<FontStore>,
    data: &DataDir,
    out: &Path,
    n: usize,
    call: Call,
) -> Result<Value, String> {
    let now = local_now();
    match call {
        Call::Rapport { students, info } => {
            let d = RapportData {
                exam_info: info,
                students,
            };
            let c = typst_svc::render_rapport_pdf(fonts.clone(), &d, data, now)
                .map_err(|e| e.to_text())?;
            Ok(json!({ "pdf": write_pdf(out, n, &c.output)?, "warnings": texts(&c.warnings) }))
        }
        Call::PoRapport { students, info } => {
            let d = PoRapportData {
                po_info: info,
                students,
            };
            let c = typst_svc::render_po_rapport_pdf(fonts.clone(), &d, data, now)
                .map_err(|e| e.to_text())?;
            Ok(json!({ "pdf": write_pdf(out, n, &c.output)?, "warnings": texts(&c.warnings) }))
        }
        Call::RubricPdf { info } => {
            let d = RubricPrintData { rubric_info: info };
            let c = typst_svc::render_rubric_pdf(fonts.clone(), &d, data, now)
                .map_err(|e| e.to_text())?;
            Ok(json!({ "pdf": write_pdf(out, n, &c.output)?, "warnings": texts(&c.warnings) }))
        }
        Call::RubricSvg { info } => {
            let d = RubricPrintData { rubric_info: info };
            let c = typst_svc::render_rubric_svg_pages(fonts.clone(), &d, data, now)
                .map_err(|e| e.to_text())?;
            Ok(json!({ "pages": c.output, "warnings": texts(&c.warnings) }))
        }
        Call::AssignmentSvg {
            opdracht_id,
            title,
            preview_content,
        } => {
            let mut p = project(data, &opdracht_id)?;
            if let Some(text) = preview_content {
                let rel = RelPath::parse("opdracht.typ").map_err(|e| e.to_string())?;
                p = p.with_file(&rel, text);
            }
            let c = typst_svc::render_assignment_svg_pages(
                fonts.clone(),
                p,
                &OpdrachtInputs::preview(title),
                now,
            )
            .map_err(|e| e.to_text())?;
            Ok(json!({ "pages": c.output, "warnings": texts(&c.warnings) }))
        }
        Call::Batch { jobs, opts } => {
            let include_answers = opts.include_answers.unwrap_or(true);
            let mut batch = Vec::with_capacity(jobs.len());
            for job in jobs {
                let header: OpdrachtHeader = match job.header {
                    None | Some(Value::Null) => OpdrachtHeader::default(),
                    Some(v) => serde_json::from_value(v).map_err(|e| e.to_string())?,
                };
                batch.push(BatchJob {
                    key: job.key,
                    label: job.label.unwrap_or_else(|| job.opdracht_id.clone()),
                    project: project(data, &job.opdracht_id)?,
                    opdracht: job.opdracht_id,
                    inputs: OpdrachtInputs {
                        mode: match job.mode.as_deref() {
                            Some("answers") => Mode::Answers,
                            Some("plain") => Mode::Plain,
                            _ => Mode::Student,
                        },
                        include_answers,
                        header,
                    },
                });
            }
            let options = BatchOptions {
                duplex: opts.duplex.unwrap_or(false),
                workers: None,
            };
            let o = typst_svc::render_assignment_batch(fonts.clone(), batch, options, now, &|_| {})
                .map_err(|e| e.to_string())?;
            Ok(json!({
                "pdf": write_pdf(out, n, &o.merged.pdf)?,
                "pages": o.merged.pages,
                "warnings": [],
            }))
        }
    }
}
