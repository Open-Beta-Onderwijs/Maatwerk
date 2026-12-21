// SPDX-License-Identifier: AGPL-3.0-or-later

//! `validate-data` (PLAN Step 7a), `admin reset-pin` (Step 7b) and `admin list` (M2.1).

use std::path::PathBuf;
use std::process::ExitCode;

use maatwerk_core::auth;
use maatwerk_core::auth::admins::{self, PinState};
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

/// `admin reset-pin <data-folder> [--user <id>]`: the last resort when the admins lost both the
/// PIN and the recovery codes (docs/admin-procedures.md section 3). With `--user` only that
/// admin, who is also made active again: the way back in when no admin can log in (M2.1,
/// M2 decision 36).
#[derive(Debug, PartialEq)]
pub struct ResetPinArgs {
    data: PathBuf,
    user: Option<String>,
}

impl ResetPinArgs {
    pub fn parse(args: &[&str]) -> Result<ResetPinArgs, String> {
        let (path, user) = match args {
            [path] => (path, None),
            [path, "--user", id] | ["--user", id, path] if !id.starts_with('-') => {
                (path, Some((*id).to_owned()))
            }
            [] => return Err("missing <data-folder>".into()),
            _ => return Err("admin reset-pin takes <data-folder> [--user <id>]".into()),
        };
        if path.starts_with('-') {
            return Err("admin reset-pin takes <data-folder> [--user <id>]".into());
        }
        Ok(ResetPinArgs {
            data: path.into(),
            user,
        })
    }

    pub fn run(self) -> ExitCode {
        if let Err(message) = crate::existing_dir(&self.data) {
            eprintln!("error: {message}");
            return ExitCode::FAILURE;
        }
        let result = Storage::open(&self.data).and_then(|storage| {
            auth::reset_admin_pins(&storage, self.user.as_deref(), std::time::SystemTime::now())
        });
        match result {
            Ok(ids) if ids.is_empty() => {
                eprintln!("Geen beheerder gevonden in {}.", self.data.display());
                ExitCode::FAILURE
            }
            Ok(ids) => {
                println!("Pincode en herstelcodes gewist voor: {}.", ids.join(", "));
                if self.user.is_some() {
                    println!("Deze beheerder is weer actief.");
                }
                println!("De beheerder stelt bij de volgende aanmelding een nieuwe pincode in.");
                ExitCode::SUCCESS
            }
            Err(e) => fail(&e),
        }
    }
}

/// `admin list <data-folder>`: every admin with the id that `admin reset-pin --user` takes, the
/// name, active or not, and the PIN state (M2.1). Reads only.
#[derive(Debug, PartialEq)]
pub struct AdminListArgs {
    data: PathBuf,
}

impl AdminListArgs {
    pub fn parse(args: &[&str]) -> Result<AdminListArgs, String> {
        match args {
            [path] if !path.starts_with('-') => Ok(AdminListArgs { data: path.into() }),
            [] => Err("missing <data-folder>".into()),
            _ => Err("admin list takes <data-folder>".into()),
        }
    }

    pub fn run(self) -> ExitCode {
        if let Err(message) = crate::existing_dir(&self.data) {
            eprintln!("error: {message}");
            return ExitCode::FAILURE;
        }
        let (admins, skipped) =
            match Storage::open(&self.data).and_then(|storage| admins::list_admins(&storage)) {
                Ok(found) => found,
                Err(e) => return fail(&e),
            };
        if skipped > 0 {
            eprintln!(
                "Let op: {skipped} gebruikersbestand(en) konden niet worden gelezen; daar kan een \
                 beheerder bij zitten."
            );
        }
        if admins.is_empty() {
            eprintln!("Geen beheerder gevonden in {}.", self.data.display());
            return ExitCode::FAILURE;
        }
        let id_width = admins
            .iter()
            .map(|a| a.id.chars().count())
            .max()
            .unwrap_or(0);
        let name_width = admins
            .iter()
            .map(|a| a.name.chars().count())
            .max()
            .unwrap_or(0);
        println!("Beheerders in {}:", self.data.display());
        for admin in &admins {
            let state = if admin.active { "actief" } else { "inactief" };
            let pin = match admin.pin {
                PinState::None => "geen pincode",
                PinState::Own => "eigen pincode",
                PinState::Temporary => "tijdelijke pincode",
            };
            println!(
                "  {:id_width$}  {:name_width$}  {state:8}  {pin}",
                plain(&admin.id),
                plain(&admin.name)
            );
        }
        println!(
            "Een beheerder weer binnenlaten: maatwerk-cli admin reset-pin {} --user <id>",
            self.data.display()
        );
        ExitCode::SUCCESS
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
                data: "data".into(),
                user: None
            }
        );
        let one = ResetPinArgs {
            data: "data".into(),
            user: Some("gebr-1".into()),
        };
        assert_eq!(
            ResetPinArgs::parse(&["data", "--user", "gebr-1"]).unwrap(),
            one
        );
        assert_eq!(
            ResetPinArgs::parse(&["--user", "gebr-1", "data"]).unwrap(),
            one
        );
        assert!(ResetPinArgs::parse(&[]).is_err());
        assert!(ResetPinArgs::parse(&["data", "x"]).is_err());
        assert!(ResetPinArgs::parse(&["--all"]).is_err());
        assert!(ResetPinArgs::parse(&["data", "--user"]).is_err());
        assert!(ResetPinArgs::parse(&["data", "--user", "--x"]).is_err());
    }

    #[test]
    fn parses_admin_list_arguments() {
        assert_eq!(
            AdminListArgs::parse(&["data"]).unwrap(),
            AdminListArgs {
                data: "data".into()
            }
        );
        assert!(AdminListArgs::parse(&[]).is_err());
        assert!(AdminListArgs::parse(&["data", "x"]).is_err());
        assert!(AdminListArgs::parse(&["--json"]).is_err());
    }
}
