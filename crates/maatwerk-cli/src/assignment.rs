// SPDX-License-Identifier: AGPL-3.0-or-later

//! `assignment check | render | export-lib` (PLAN Step 9): thin wrappers around
//! `maatwerk_core::assignment`, which works on one opdracht folder and sees nothing else.

use std::path::PathBuf;
use std::process::ExitCode;
use std::sync::Arc;
use std::time::Duration;

use maatwerk_core::assignment::{self, Assignment, CheckReport, RenderOptions, with_time_limit};
use maatwerk_core::paths::display_path;
use maatwerk_core::typst_svc::{DEFAULT_COMPILE_TIMEOUT, FontStore, Mode, local_now, to_text};

use crate::plain;

/// Options shared by `check` and `render`.
#[derive(Debug, PartialEq)]
struct Common {
    path: PathBuf,
    options: RenderOptions,
    system_fonts: bool,
    /// The compile time limit (Step 9 m3).
    timeout: Duration,
}

impl Common {
    /// Takes the shared flags out of `args`; the rest is returned for the subcommand.
    fn parse<'a>(args: &[&'a str]) -> Result<(Common, Vec<&'a str>), String> {
        let mut path = None;
        let mut options = RenderOptions::default();
        let mut system_fonts = true;
        let mut timeout = DEFAULT_COMPILE_TIMEOUT;
        let mut rest = Vec::new();
        let mut it = args.iter();
        while let Some(&arg) = it.next() {
            match arg {
                "--answers" => options.mode = Mode::Answers,
                "--no-answers" => options.include_answers = false,
                "--ignore-system-fonts" => system_fonts = false,
                "--timeout" => {
                    let secs = it.next().ok_or("--timeout needs seconds")?;
                    timeout = secs
                        .parse::<u64>()
                        .ok()
                        .filter(|s| (1..=3600).contains(s))
                        .map(Duration::from_secs)
                        .ok_or(format!("--timeout {secs}: whole seconds from 1 to 3600"))?;
                }
                "--pdf" | "--out" | "-o" => {
                    rest.push(arg);
                    rest.push(it.next().ok_or(format!("{arg} needs a file"))?);
                }
                flag if flag.starts_with('-') => rest.push(flag),
                p if path.is_none() => path = Some(PathBuf::from(p)),
                extra => return Err(format!("unexpected argument {extra}")),
            }
        }
        if options.mode == Mode::Answers && !options.include_answers {
            return Err("--answers and --no-answers do not go together".into());
        }
        let common = Common {
            path: path.ok_or("missing <opdracht folder or file.typ>")?,
            options,
            system_fonts,
            timeout,
        };
        Ok((common, rest))
    }

    fn fonts(&self) -> Arc<FontStore> {
        if self.system_fonts {
            FontStore::shared()
        } else {
            Arc::new(FontStore::new(false))
        }
    }

    /// Exit code 2 when the opdracht cannot be opened, so 1 always means "does not compile".
    fn open(&self) -> Result<Assignment, ExitCode> {
        Assignment::open(&self.path).map_err(|e| {
            eprintln!("error ({}): {e}", e.code());
            ExitCode::from(2)
        })
    }
}

/// `assignment check <path> [--json] [--answers] [--ignore-system-fonts]`.
#[derive(Debug, PartialEq)]
pub struct CheckArgs {
    common: Common,
    json: bool,
}

impl CheckArgs {
    pub fn parse(args: &[&str]) -> Result<CheckArgs, String> {
        let (common, rest) = Common::parse(args)?;
        let mut json = false;
        for arg in rest {
            match arg {
                "--json" => json = true,
                other => return Err(format!("unknown option {other}")),
            }
        }
        Ok(CheckArgs { common, json })
    }

    /// Exit code 1 when the opdracht does not compile (also with `--json`), 2 when it cannot be
    /// opened or the arguments are wrong.
    pub fn run(self) -> ExitCode {
        let assignment = match self.common.open() {
            Ok(a) => a,
            Err(code) => return code,
        };
        let (options, fonts) = (self.common.options, self.common.fonts());
        let Some(report) = with_time_limit(self.common.timeout, move || {
            assignment::check(&assignment, options, fonts, local_now())
        }) else {
            return timed_out(self.common.timeout);
        };
        if self.json {
            println!(
                "{}",
                serde_json::to_string_pretty(&report).expect("serialisable")
            );
        } else {
            print!("{}", check_text(&report));
        }
        if report.ok {
            ExitCode::SUCCESS
        } else {
            ExitCode::FAILURE
        }
    }
}

/// The text report. Messages, file names, labels and answers come from the opdracht, so they
/// go through [`plain`] (review 1.0 m44).
fn check_text(r: &CheckReport) -> String {
    let mut out = String::new();
    for d in &r.diagnostics {
        let sev = match d.severity {
            maatwerk_core::typst_svc::Severity::Error => "error",
            maatwerk_core::typst_svc::Severity::Warning => "warning",
        };
        match &d.location {
            Some(l) => out.push_str(&format!(
                "{sev}: {}:{}:{}: {}\n",
                plain(&l.file),
                l.line,
                l.column,
                plain(&d.message)
            )),
            None => out.push_str(&format!("{sev}: {}\n", plain(&d.message))),
        }
        for h in &d.hints {
            out.push_str(&format!("  hint: {}\n", plain(h)));
        }
    }
    let Some(pages) = r.page_count else {
        out.push_str(&format!("{}: does not compile\n", plain(&r.entry)));
        return out;
    };
    out.push_str(&format!(
        "{}: {pages} page(s), {} vraag/vragen, {} punten\n",
        plain(&r.entry),
        r.vragen.len(),
        r.total_punten.to_string().replace('.', ",")
    ));
    for v in &r.vragen {
        let punten = v
            .punten
            .map_or("-".to_owned(), |p| p.to_string().replace('.', ","));
        let page = v.page.map_or(String::new(), |p| format!("p.{p}"));
        out.push_str(&format!(
            "  {:<4} {punten:>4}p  {page:<4}  {}\n",
            plain(&v.label),
            plain(v.antwoord.as_deref().unwrap_or("(geen antwoord)"))
        ));
    }
    for c in &r.checks {
        out.push_str(&format!("check: {}\n", plain(c)));
    }
    out
}

/// `assignment render <path> --pdf <out.pdf> [--answers | --no-answers]`. `--pdf` is required
/// and must end in `.pdf`: no default inside the (synced) opdracht folder, and no way to
/// overwrite a source file by accident (review 9 m1).
#[derive(Debug, PartialEq)]
pub struct RenderArgs {
    common: Common,
    out: PathBuf,
}

impl RenderArgs {
    pub fn parse(args: &[&str]) -> Result<RenderArgs, String> {
        let (common, rest) = Common::parse(args)?;
        let mut out = None;
        let mut it = rest.into_iter();
        while let Some(arg) = it.next() {
            match arg {
                "--pdf" | "--out" | "-o" => out = it.next().map(PathBuf::from),
                other => return Err(format!("unknown option {other}")),
            }
        }
        let out = out.ok_or("render needs --pdf <file.pdf>")?;
        if !out
            .extension()
            .is_some_and(|e| e.eq_ignore_ascii_case("pdf"))
        {
            return Err(format!(
                "--pdf must name a .pdf file, not {}",
                out.display()
            ));
        }
        Ok(RenderArgs { common, out })
    }

    pub fn run(self) -> ExitCode {
        let assignment = match self.common.open() {
            Ok(a) => a,
            Err(code) => return code,
        };
        let out = self.out;
        let (options, fonts) = (self.common.options, self.common.fonts());
        let Some(result) = with_time_limit(self.common.timeout, move || {
            assignment::render_pdf(&assignment, options, fonts, local_now())
        }) else {
            return timed_out(self.common.timeout);
        };
        match result {
            Ok(compiled) => {
                if !compiled.warnings.is_empty() {
                    eprint!("{}", to_text(&compiled.warnings));
                }
                if let Err(e) = crate::write_file(&out, &compiled.output) {
                    eprintln!("error: cannot write {}: {e}", display_path(&out));
                    return ExitCode::FAILURE;
                }
                println!("{}", display_path(&out));
                ExitCode::SUCCESS
            }
            Err(e) => {
                eprint!("{}", e.to_text());
                ExitCode::FAILURE
            }
        }
    }
}

/// Exit code 3: the compile ran past the time limit (it cannot be cancelled; the process ends).
fn timed_out(limit: Duration) -> ExitCode {
    eprintln!(
        "error: compiling took longer than {} s (--timeout) and was stopped",
        limit.as_secs()
    );
    ExitCode::from(3)
}

/// `assignment export-lib <dir> [--overwrite]`.
#[derive(Debug, PartialEq)]
pub struct ExportLibArgs {
    dir: PathBuf,
    overwrite: bool,
}

impl ExportLibArgs {
    pub fn parse(args: &[&str]) -> Result<ExportLibArgs, String> {
        let mut dir = None;
        let mut overwrite = false;
        for &arg in args {
            match arg {
                "--overwrite" => overwrite = true,
                flag if flag.starts_with('-') => return Err(format!("unknown option {flag}")),
                d if dir.is_none() => dir = Some(PathBuf::from(d)),
                extra => return Err(format!("unexpected argument {extra}")),
            }
        }
        Ok(ExportLibArgs {
            dir: dir.ok_or("missing <dir>")?,
            overwrite,
        })
    }

    pub fn run(self) -> ExitCode {
        match assignment::export_lib(&self.dir, self.overwrite) {
            Ok(written) => {
                println!(
                    "{} file(s) written to {} (see {}).",
                    written.len(),
                    display_path(&self.dir),
                    assignment::EXPORT_README
                );
                ExitCode::SUCCESS
            }
            Err(e) => {
                eprintln!("error ({}): {e}", e.code());
                ExitCode::FAILURE
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_check_render_and_export_arguments() {
        let c = CheckArgs::parse(&["op", "--json", "--answers", "--ignore-system-fonts"]).unwrap();
        assert!(c.json);
        assert_eq!(c.common.path, PathBuf::from("op"));
        assert_eq!(c.common.options.mode, Mode::Answers);
        assert!(!c.common.system_fonts);
        assert!(CheckArgs::parse(&[]).is_err());
        assert!(CheckArgs::parse(&["op", "--pdf", "x.pdf"]).is_err());
        assert!(CheckArgs::parse(&["op", "--answers", "--no-answers"]).is_err());
        assert_eq!(c.common.timeout, DEFAULT_COMPILE_TIMEOUT);
        let t = CheckArgs::parse(&["op", "--timeout", "5"]).unwrap();
        assert_eq!(t.common.timeout, Duration::from_secs(5));
        assert!(CheckArgs::parse(&["op", "--timeout", "0"]).is_err());
        assert!(CheckArgs::parse(&["op", "--timeout"]).is_err());

        let r = RenderArgs::parse(&["op/main.typ", "--pdf", "o.pdf", "--no-answers"]).unwrap();
        assert_eq!(r.out, PathBuf::from("o.pdf"));
        assert!(!r.common.options.include_answers);
        assert!(RenderArgs::parse(&["op", "--pdf"]).is_err());
        assert!(RenderArgs::parse(&["op", "--json"]).is_err());
        assert!(RenderArgs::parse(&["op"]).is_err(), "--pdf is required");
        assert!(RenderArgs::parse(&["op", "--pdf", "opdracht.typ"]).is_err());

        let e = ExportLibArgs::parse(&["d", "--overwrite"]).unwrap();
        assert_eq!((e.dir, e.overwrite), (PathBuf::from("d"), true));
        assert!(ExportLibArgs::parse(&["a", "b"]).is_err());
    }

    #[test]
    fn check_text_escapes_control_characters_from_the_opdracht() {
        let esc = "\u{1b}[2J";
        let report = CheckReport {
            schema: "x",
            ok: true,
            entry: "main.typ".into(),
            mode: Mode::Student,
            page_count: Some(1),
            diagnostics: vec![assignment::CheckDiagnostic {
                severity: maatwerk_core::typst_svc::Severity::Warning,
                message: format!("w{esc}"),
                hints: vec![format!("h{esc}")],
                location: None,
                trace: vec![],
            }],
            vragen: vec![assignment::CheckVraag {
                opgave: 1,
                label: format!("1{esc}"),
                punten: Some(2.0),
                antwoord: Some(format!("a{esc}")),
                page: Some(1),
            }],
            total_punten: 2.0,
            checks: vec![format!("c{esc}")],
        };
        let text = check_text(&report);
        assert!(!text.contains('\u{1b}'), "{text}");
        assert_eq!(text.matches("\\u{1b}").count(), 5, "{text}");
    }
}
