// SPDX-License-Identifier: AGPL-3.0-or-later

//! `rename-ids`: the exams and groups with a v1 id (a title slug) get the opaque id the app makes
//! now, in a new copy of a plain v3 folder (`maatwerk_core::migrate::legacy_ids`). Run once on the
//! offline copy before the cutover to 0.33; the source is never changed.

use std::path::PathBuf;
use std::process::ExitCode;

use maatwerk_core::migrate::legacy_ids::{RenameReport, rename_legacy_ids};

#[derive(Debug, PartialEq)]
pub struct RenameArgs {
    src: PathBuf,
    /// `None`: `--dry-run`.
    out: Option<PathBuf>,
}

impl RenameArgs {
    pub fn parse(args: &[&str]) -> Result<RenameArgs, String> {
        let mut paths = vec![];
        let mut dry = false;
        for &arg in args {
            match arg {
                "--dry-run" => dry = true,
                flag if flag.starts_with('-') => return Err(format!("unknown option {flag}")),
                path if paths.len() < 2 => paths.push(PathBuf::from(path)),
                extra => return Err(format!("unexpected argument {extra}")),
            }
        }
        match (paths.len(), dry) {
            (1, true) => Ok(RenameArgs {
                src: paths.remove(0),
                out: None,
            }),
            (2, false) => Ok(RenameArgs {
                out: Some(paths.remove(1)),
                src: paths.remove(0),
            }),
            (2, true) => Err("--dry-run takes no <out-folder>".into()),
            _ => Err("needs <data-folder> <out-folder>, or <data-folder> --dry-run".into()),
        }
    }

    pub fn run(self) -> ExitCode {
        let now = maatwerk_core::typst_svc::local_now();
        match rename_legacy_ids(&self.src, self.out.as_deref(), now) {
            Ok(report) => {
                print!("{}", text(&report, self.out.is_none()));
                ExitCode::SUCCESS
            }
            Err(e) => {
                eprintln!("error: ({}) {e}", e.code());
                ExitCode::FAILURE
            }
        }
    }
}

/// The report: one tab-separated line per rename (year, kind, old, new, title), then the totals.
fn text(r: &RenameReport, dry: bool) -> String {
    let mut out = String::new();
    for x in &r.renamed {
        out.push_str(&format!(
            "{}\t{}\t{}\t{}\t{}\n",
            x.year, x.kind, x.old, x.new, x.label
        ));
    }
    let exams = r.renamed.iter().filter(|x| x.kind == "toets").count();
    let groups = r.renamed.len() - exams;
    if dry {
        out.push_str(&format!(
            "dry run: {exams} exams and {groups} groups would get a new id (the new ids above \
             are examples); nothing written\n"
        ));
    } else {
        out.push_str(&format!(
            "{exams} exams and {groups} groups renamed; {} files written, {} of them changed\n\
             checked: Gegevenscontrole gives the same findings, and the numbers are the same \
             for {} year/vak pairs\n",
            r.files,
            r.rewritten,
            r.checked.len()
        ));
    }
    for note in &r.notes {
        out.push_str(&format!("note: {note}\n"));
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn arguments() {
        assert_eq!(
            RenameArgs::parse(&["a", "b"]).unwrap(),
            RenameArgs {
                src: "a".into(),
                out: Some("b".into())
            }
        );
        assert_eq!(
            RenameArgs::parse(&["a", "--dry-run"]).unwrap(),
            RenameArgs {
                src: "a".into(),
                out: None
            }
        );
        for bad in [
            &[][..],
            &["a"],
            &["a", "b", "--dry-run"],
            &["a", "b", "c"],
            &["a", "b", "--apply"],
        ] {
            assert!(RenameArgs::parse(bad).is_err(), "{bad:?}");
        }
    }
}
