// SPDX-License-Identifier: AGPL-3.0-or-later

//! `validate-data` (PLAN Step 7a) and `admin reset-pin` (Step 7b).

use std::path::PathBuf;
use std::process::ExitCode;

use maatwerk_core::auth;
use maatwerk_core::storage::Storage;
use maatwerk_core::validate::{self, Severity, ValidationReport};

use crate::plain;

#[derive(Debug, PartialEq)]
pub struct ValidateArgs {
    data: PathBuf,
    json: bool,
}

impl ValidateArgs {
    pub fn parse(args: &[&str]) -> Result<ValidateArgs, String> {
        let mut data = None;
        let mut json = false;
        for &arg in args {
            match arg {
                "--json" => json = true,
                flag if flag.starts_with('-') => return Err(format!("unknown option {flag}")),
                path if data.is_none() => data = Some(PathBuf::from(path)),
                extra => return Err(format!("unexpected argument {extra}")),
            }
        }
        Ok(ValidateArgs {
            data: data.ok_or("missing <data-folder>")?,
            json,
        })
    }

    /// Exit code 1 when the folder has errors (warnings alone are fine).
    pub fn run(self) -> ExitCode {
        match validate::validate(&self.data) {
            Ok(report) => {
                if self.json {
                    println!("{}", to_json(&report));
                } else {
                    print_validation(&report);
                }
                if report.errors() == 0 {
                    ExitCode::SUCCESS
                } else {
                    ExitCode::FAILURE
                }
            }
            Err(e) => fail(&e),
        }
    }
}

fn fail(e: &maatwerk_core::Error) -> ExitCode {
    eprintln!("error ({}): {e}", e.code());
    ExitCode::FAILURE
}

fn to_json<T: serde::Serialize>(value: &T) -> String {
    serde_json::to_string_pretty(value).expect("serialisable")
}

/// `admin reset-pin <data-folder>`: the last resort when the admin lost both the PIN and the
/// recovery codes (docs/archive/phase-2/cutover-runbook.md).
#[derive(Debug, PartialEq)]
pub struct ResetPinArgs {
    data: PathBuf,
}

impl ResetPinArgs {
    pub fn parse(args: &[&str]) -> Result<ResetPinArgs, String> {
        match args {
            [path] if !path.starts_with('-') => Ok(ResetPinArgs { data: path.into() }),
            [] => Err("missing <data-folder>".into()),
            _ => Err("admin reset-pin takes only <data-folder>".into()),
        }
    }

    pub fn run(self) -> ExitCode {
        if let Err(message) = crate::existing_dir(&self.data) {
            eprintln!("error: {message}");
            return ExitCode::FAILURE;
        }
        let result = Storage::open(&self.data)
            .and_then(|storage| auth::reset_admin_pins(&storage, std::time::SystemTime::now()));
        match result {
            Ok(ids) if ids.is_empty() => {
                eprintln!("Geen beheerder gevonden in {}.", self.data.display());
                ExitCode::FAILURE
            }
            Ok(ids) => {
                println!("Pincode en herstelcodes gewist voor: {}.", ids.join(", "));
                println!("De beheerder stelt bij de volgende aanmelding een nieuwe pincode in.");
                ExitCode::SUCCESS
            }
            Err(e) => fail(&e),
        }
    }
}

fn print_validation(report: &ValidationReport) {
    let errors = report.errors();
    let warnings = report.issues.len() - errors;
    println!(
        "Controle: {} bestanden, {errors} fouten, {warnings} waarschuwingen",
        report.files_checked
    );
    for issue in &report.issues {
        let tag = match issue.severity {
            Severity::Error => "FOUT",
            Severity::Warning => "let op",
        };
        println!(
            "  [{tag}] {}: {}",
            plain(&issue.path),
            plain(&issue.message)
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_validate_arguments() {
        assert_eq!(
            ValidateArgs::parse(&["data", "--json"]).unwrap(),
            ValidateArgs {
                data: "data".into(),
                json: true
            }
        );
        assert!(ValidateArgs::parse(&[]).is_err());
        assert!(ValidateArgs::parse(&["a", "b"]).is_err());
    }

    #[test]
    fn parses_reset_pin_arguments() {
        assert_eq!(
            ResetPinArgs::parse(&["data"]).unwrap(),
            ResetPinArgs {
                data: "data".into()
            }
        );
        assert!(ResetPinArgs::parse(&[]).is_err());
        assert!(ResetPinArgs::parse(&["data", "x"]).is_err());
        assert!(ResetPinArgs::parse(&["--all"]).is_err());
    }
}
