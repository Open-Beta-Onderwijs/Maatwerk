// SPDX-License-Identifier: AGPL-3.0-or-later

//! `maatwerk-cli numbers`: what the list screens show for one school year and vak
//! (`maatwerk_core::numbers`, step 38), as JSON. Reads the data folder and never writes. It
//! replaced `stats` (review 1.0 m42), which had its own loader and disagreed with the screens.

use std::path::PathBuf;
use std::process::ExitCode;

#[derive(Debug, PartialEq)]
pub struct NumbersArgs {
    data: PathBuf,
    year: String,
    vak: String,
}

impl NumbersArgs {
    pub fn parse(args: &[&str]) -> Result<NumbersArgs, String> {
        let (mut data, mut year, mut vak) = (None, None, None);
        let mut args = args.iter().copied();
        while let Some(arg) = args.next() {
            match arg {
                "--year" => year = Some(args.next().ok_or("--year needs a school year")?),
                "--vak" => vak = Some(args.next().ok_or("--vak needs a vak")?),
                flag if flag.starts_with('-') => return Err(format!("unknown option {flag}")),
                path if data.is_none() => data = Some(PathBuf::from(path)),
                extra => return Err(format!("unexpected argument {extra}")),
            }
        }
        Ok(NumbersArgs {
            data: data.ok_or("missing <data-folder>")?,
            year: year.ok_or("missing --year")?.to_owned(),
            vak: vak.ok_or("missing --vak")?.to_owned(),
        })
    }

    pub fn run(self) -> ExitCode {
        if let Err(message) = crate::existing_dir(&self.data) {
            eprintln!("error: {message}");
            return ExitCode::FAILURE;
        }
        let result = maatwerk_core::storage::Storage::open(&self.data).and_then(|storage| {
            maatwerk_core::numbers::vak_numbers(&storage, &self.year, &self.vak)
        });
        match result {
            Ok(numbers) => {
                println!(
                    "{}",
                    serde_json::to_string_pretty(&numbers).expect("plain data")
                );
                ExitCode::SUCCESS
            }
            Err(e) => {
                eprintln!("error: {e}");
                ExitCode::FAILURE
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_arguments() {
        let args = NumbersArgs::parse(&["data", "--year", "2025-2026", "--vak", "nat"]).unwrap();
        assert_eq!(args.data, PathBuf::from("data"));
        assert_eq!(
            (args.year.as_str(), args.vak.as_str()),
            ("2025-2026", "nat")
        );
    }

    #[test]
    fn refuses_incomplete_arguments() {
        assert!(NumbersArgs::parse(&["data", "--vak", "nat"]).is_err());
        assert!(NumbersArgs::parse(&["data", "--year", "2025-2026"]).is_err());
        assert!(NumbersArgs::parse(&["--year", "2025-2026", "--vak", "nat"]).is_err());
        assert!(NumbersArgs::parse(&["data", "--year"]).is_err());
        assert!(NumbersArgs::parse(&["data", "--nope"]).is_err());
    }
}
