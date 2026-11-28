// SPDX-License-Identifier: AGPL-3.0-or-later

//! `decrypt` and `encrypt` (ADR-0012 item 8, step 41b sub-task 6): developer tools for encrypted
//! folders. The KEK comes from `MAATWERK_MASTER_KEY` (environment, else `.env` in the current
//! folder or `--env <file>`) at run time, or `--test-key` for folders made by a debug build.
//! Never shipped to schools (the release packages only hold the app).

use std::path::{Path, PathBuf};
use std::process::ExitCode;

use maatwerk_core::migrate::devtools::{self, ToolReport};
use maatwerk_core::vault::{Kek, master_key};

#[derive(Debug, PartialEq)]
enum KeySource {
    /// The environment, else this `.env` file.
    Env(PathBuf),
    Test,
}

#[derive(Debug, PartialEq)]
pub struct CryptArgs {
    src: PathBuf,
    out: PathBuf,
    key: KeySource,
}

impl CryptArgs {
    pub fn parse(args: &[&str]) -> Result<CryptArgs, String> {
        let mut paths = vec![];
        let mut env = None;
        let mut test = false;
        let mut it = args.iter();
        while let Some(&arg) = it.next() {
            match arg {
                "--env" => env = Some(PathBuf::from(it.next().ok_or("--env needs a file")?)),
                "--test-key" => test = true,
                flag if flag.starts_with('-') => return Err(format!("unknown option {flag}")),
                path if paths.len() < 2 => paths.push(PathBuf::from(path)),
                extra => return Err(format!("unexpected argument {extra}")),
            }
        }
        if test && env.is_some() {
            return Err("--test-key and --env exclude each other".into());
        }
        let [src, out]: [PathBuf; 2] = paths
            .try_into()
            .map_err(|_| "needs <data-folder> and <out-folder>")?;
        let key = if test {
            KeySource::Test
        } else {
            KeySource::Env(env.unwrap_or_else(|| PathBuf::from(".env")))
        };
        Ok(CryptArgs { src, out, key })
    }

    pub fn run_decrypt(self) -> ExitCode {
        let kek = match self.kek() {
            Ok(kek) => kek,
            Err(message) => return fail(&message),
        };
        finish(
            devtools::decrypt_folder(&self.src, &self.out, &kek),
            "decrypted",
        )
    }

    pub fn run_encrypt(self) -> ExitCode {
        let kek = match self.kek() {
            Ok(kek) => kek,
            Err(message) => return fail(&message),
        };
        let who = maatwerk_core::machine::machine_name_or_unknown();
        let now = maatwerk_core::typst_svc::local_now();
        finish(
            devtools::encrypt_folder(&self.src, &self.out, &kek, &who, now),
            "copied and encrypted",
        )
    }

    /// The KEK; no message ever shows the key's value.
    fn kek(&self) -> Result<Kek, String> {
        let env_file = match &self.key {
            KeySource::Test => return Ok(Kek::test()),
            KeySource::Env(file) => file,
        };
        let from_env = std::env::var(master_key::ENV_VAR)
            .ok()
            .filter(|v| !v.trim().is_empty());
        let value = match from_env {
            Some(v) => v,
            None => read_dotenv(env_file)?,
        };
        Ok(Kek::from_bytes(
            master_key::parse(&value).map_err(str::to_owned)?,
        ))
    }
}

fn read_dotenv(file: &Path) -> Result<String, String> {
    let contents = std::fs::read_to_string(file).map_err(|e| {
        format!(
            "{} is not set and {} cannot be read ({e})",
            master_key::ENV_VAR,
            file.display()
        )
    })?;
    master_key::from_dotenv(&contents)
        .map(str::to_owned)
        .ok_or_else(|| format!("{} has no {} line", file.display(), master_key::ENV_VAR))
}

fn finish(result: maatwerk_core::Result<ToolReport>, what: &str) -> ExitCode {
    match result {
        Ok(report) => {
            println!("{} files {what}", report.files);
            for note in &report.notes {
                println!("note: {note}");
            }
            ExitCode::SUCCESS
        }
        Err(e) => fail(&format!("({}) {e}", e.code())),
    }
}

fn fail(message: &str) -> ExitCode {
    eprintln!("error: {message}");
    ExitCode::FAILURE
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arguments() {
        assert_eq!(
            CryptArgs::parse(&["a", "b"]).unwrap(),
            CryptArgs {
                src: "a".into(),
                out: "b".into(),
                key: KeySource::Env(".env".into())
            }
        );
        assert_eq!(
            CryptArgs::parse(&["a", "--env", "x/.env", "b"])
                .unwrap()
                .key,
            KeySource::Env("x/.env".into())
        );
        assert_eq!(
            CryptArgs::parse(&["--test-key", "a", "b"]).unwrap().key,
            KeySource::Test
        );
        for bad in [
            &["a"][..],
            &["a", "b", "c"],
            &["a", "b", "--env"],
            &["a", "b", "--nope"],
            &["a", "b", "--test-key", "--env", "e"],
        ] {
            assert!(CryptArgs::parse(bad).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn a_dotenv_without_the_key_is_refused_without_echoing_anything() {
        let tmp = tempfile::tempdir().unwrap();
        let file = tmp.path().join(".env");
        std::fs::write(&file, "OTHER=1\n").unwrap();
        let err = read_dotenv(&file).unwrap_err();
        assert!(err.contains("has no MAATWERK_MASTER_KEY line"), "{err}");
        let key = "ab".repeat(32);
        std::fs::write(&file, format!("MAATWERK_MASTER_KEY={key}\n")).unwrap();
        assert_eq!(read_dotenv(&file).unwrap(), key);
        let short = "MAATWERK_MASTER_KEY=abc";
        std::fs::write(&file, short).unwrap();
        let err = master_key::parse(&read_dotenv(&file).unwrap()).unwrap_err();
        assert!(!err.contains("abc"));
    }
}
