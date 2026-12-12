// SPDX-License-Identifier: AGPL-3.0-or-later

//! `maatwerk-cli normalise` (step 54a, decision 202): the app's start-up normalise run on a
//! folder, for the offline copy first (STOP gate 3). `--dry-run` lists what would change and
//! writes nothing; `--apply` runs the datafixes and the normalise run as the app does at start,
//! then Gegevenscontrole. Goes in 1.0 with the run itself (step 54b).

use std::path::PathBuf;
use std::process::ExitCode;

use maatwerk_core::migrate::{self, normalise};
use maatwerk_core::storage::Storage;
use maatwerk_core::typst_svc::local_now;
use maatwerk_core::validate;

#[derive(Debug, PartialEq)]
pub struct NormaliseArgs {
    data: PathBuf,
    /// `None` for a dry run.
    backup_dir: Option<PathBuf>,
    json: bool,
}

impl NormaliseArgs {
    pub fn parse(args: &[&str]) -> Result<NormaliseArgs, String> {
        let mut data = None;
        let mut mode = None;
        let mut backup_dir = None;
        let mut json = false;
        let mut it = args.iter();
        while let Some(arg) = it.next() {
            match *arg {
                "--dry-run" => mode = Some(false),
                "--apply" => mode = Some(true),
                "--json" => json = true,
                "--backup-dir" => {
                    backup_dir = Some(PathBuf::from(
                        it.next().ok_or("--backup-dir needs a folder")?,
                    ));
                }
                other if other.starts_with('-') => return Err(format!("unknown option {other}")),
                other if data.is_none() => data = Some(PathBuf::from(other)),
                other => return Err(format!("unexpected argument {other}")),
            }
        }
        let data = data.ok_or("give the data folder")?;
        match (mode, backup_dir) {
            (None, _) => Err("give --dry-run or --apply".into()),
            (Some(false), Some(_)) => Err("--backup-dir is only for --apply".into()),
            (Some(true), None) => {
                Err("--apply needs --backup-dir <folder outside OneDrive>".into())
            }
            (Some(_), backup_dir) => Ok(NormaliseArgs {
                data,
                backup_dir,
                json,
            }),
        }
    }

    /// Exit code 1 when a file could not be normalised or the result has errors.
    pub fn run(self) -> ExitCode {
        let storage = match Storage::open(&self.data) {
            Ok(s) => s,
            Err(e) => return fail(&e),
        };
        if !storage.codec().is_encrypted() {
            eprintln!("error: not an encrypted (v4) folder; open it with Maatwerk 0.47 first");
            return ExitCode::FAILURE;
        }
        let result = match &self.backup_dir {
            None => {
                if !datafixes_done(&storage) {
                    eprintln!(
                        "note: the start-up datafixes have not run on this folder; their changes \
                         are not listed (--apply runs them first)"
                    );
                }
                normalise::dry_run(&storage).map(Some)
            }
            Some(dir) => apply(&storage, dir),
        };
        let report = match result {
            Ok(Some(report)) => report,
            Ok(None) => {
                println!("Niets te doen: deze map is al bijgewerkt (of alleen-lezen).");
                return ExitCode::SUCCESS;
            }
            Err(e) => return fail(&e),
        };
        let validation = if self.backup_dir.is_some() {
            match validate::validate(&self.data) {
                Ok(v) => Some(v),
                Err(e) => return fail(&e),
            }
        } else {
            None
        };
        if self.json {
            println!(
                "{}",
                serde_json::json!({ "normalise": report, "validation": validation })
            );
        } else {
            print!("{}", normalise::report_text(&report));
            if let Some(v) = &validation {
                println!("\nGegevenscontrole: {} fouten", v.errors());
            }
        }
        let errors = validation.is_some_and(|v| v.errors() > 0);
        if report.failed.is_empty() && !errors {
            ExitCode::SUCCESS
        } else {
            ExitCode::FAILURE
        }
    }
}

fn datafixes_done(storage: &Storage) -> bool {
    migrate::stamklas_done(storage).unwrap_or(false)
        && migrate::wis_subs_done(storage).unwrap_or(false)
        && migrate::score_numbers_done(storage).unwrap_or(false)
}

/// As the app at start (`src-tauri` `state.rs`): the datafixes, then the normalise run.
fn apply(
    storage: &Storage,
    backup_dir: &std::path::Path,
) -> maatwerk_core::Result<Option<normalise::NormaliseReport>> {
    let now = local_now();
    let who = maatwerk_core::machine::machine_name_or_unknown();
    migrate::uppercase_stamklassen(storage, backup_dir, &who, now)?;
    migrate::fill_wis_subs(storage, backup_dir, &who, now)?;
    migrate::convert_score_numbers(storage, backup_dir, &who, now)?;
    normalise::normalise(storage, backup_dir, &who, now)
}

fn fail(e: &maatwerk_core::Error) -> ExitCode {
    eprintln!("error ({}): {e}", e.code());
    ExitCode::FAILURE
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_normalise_arguments() {
        let apply = NormaliseArgs::parse(&["data", "--apply", "--backup-dir", "C:/b"]).unwrap();
        assert_eq!(apply.backup_dir, Some(PathBuf::from("C:/b")));
        let dry = NormaliseArgs::parse(&["data", "--dry-run", "--json"]).unwrap();
        assert_eq!(dry.backup_dir, None);
        assert!(dry.json);
        assert!(NormaliseArgs::parse(&["data"]).is_err());
        assert!(NormaliseArgs::parse(&["data", "--apply"]).is_err());
        assert!(NormaliseArgs::parse(&["data", "--dry-run", "--backup-dir", "b"]).is_err());
    }
}
