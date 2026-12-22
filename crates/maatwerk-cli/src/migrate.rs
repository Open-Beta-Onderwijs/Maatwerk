// SPDX-License-Identifier: AGPL-3.0-or-later

//! `migrate --dry-run` (M3.1): what the migration to 1.3 will do with a data folder
//! (`maatwerk_core::migrate_13`), for the user to check. It writes nothing; the migration itself
//! runs in the app from 1.3 (M3.2).

use std::path::PathBuf;
use std::process::ExitCode;

use maatwerk_core::migrate_13::{Basis, Folder, Plan, plan};
use maatwerk_core::storage::Storage;

use crate::plain;

#[derive(Debug, PartialEq)]
pub struct MigrateArgs {
    data: PathBuf,
}

impl MigrateArgs {
    pub fn parse(args: &[&str]) -> Result<MigrateArgs, String> {
        match args {
            ["--dry-run", path] | [path, "--dry-run"] if !path.starts_with('-') => {
                Ok(MigrateArgs { data: path.into() })
            }
            _ => Err("migrate takes --dry-run <data-folder>".into()),
        }
    }

    /// Exit code 1 when the migration would not start (errors in the plan).
    pub fn run(self) -> ExitCode {
        if let Err(message) = crate::existing_dir(&self.data) {
            eprintln!("error: {message}");
            return ExitCode::FAILURE;
        }
        match Storage::open(&self.data).and_then(|storage| Folder::read(&storage)) {
            Ok(folder) => {
                let plan = plan(&folder);
                for line in report(&plan) {
                    println!("{}", plain(&line));
                }
                if plan.errors.is_empty() {
                    ExitCode::SUCCESS
                } else {
                    ExitCode::FAILURE
                }
            }
            Err(e) => {
                eprintln!("error ({}): {e}", e.code());
                ExitCode::FAILURE
            }
        }
    }
}

fn or_dash(text: String) -> String {
    if text.is_empty() { "-".into() } else { text }
}

fn report(plan: &Plan) -> Vec<String> {
    let mut out: Vec<String> = vec![
        "Proefdraai van het bijwerken naar 1.3: er wordt niets gewijzigd.".into(),
        format!(
            "{} groepen, {} toetsen, {} observaties, {} opdrachten, {} RTTI-bestanden; {} fouten, \
             {} meldingen",
            plan.groups.len(),
            plan.exams.len(),
            plan.observaties.len(),
            plan.opdrachten.len(),
            plan.rtti.len(),
            plan.errors.len(),
            plan.notices.len()
        ),
    ];
    let mut section = |title: &str, lines: Vec<String>| {
        out.push(String::new());
        out.push(title.to_owned());
        if lines.is_empty() {
            out.push("  geen".into());
        }
        out.extend(lines.into_iter().map(|l| format!("  {l}")));
    };
    let naam = |key: &str| {
        plan.school
            .vakken
            .get(key)
            .map_or_else(|| key.to_owned(), |v| v.naam.clone())
    };

    section(
        "FOUTEN (hiermee begint het bijwerken niet)",
        plan.errors.clone(),
    );

    let mut lines = Vec::new();
    for sectie in plan.school.secties.keys() {
        for (key, vak) in plan.school.vakken_of(sectie) {
            lines.push(format!(
                "{sectie}: {} ({key}), klas {}, {}",
                vak.naam,
                vak.jaarlagen.join(" "),
                vak.schoolsoorten.join(", ")
            ));
        }
    }
    section("VAKKEN PER SECTIE", lines);

    let mut lines = Vec::new();
    for (key, sectie) in &plan.school.secties {
        for set in &sectie.combinaties.schoolsoorten {
            lines.push(format!("{key}: {}", set.join(" & ")));
        }
        for set in &sectie.combinaties.vakken {
            let names: Vec<String> = set.iter().map(|k| naam(k)).collect();
            lines.push(format!("{key}: {}", names.join(" & ")));
        }
    }
    section("AFGELEIDE COMBINATIES", lines);

    let lines = plan
        .pairs
        .iter()
        .map(|p| {
            let (a, b, mixed) = match p.basis {
                Basis::Schoolsoort => (
                    p.a.clone(),
                    p.b.clone(),
                    format!(", {} gemengde groepen", p.mixed),
                ),
                Basis::Vak => (naam(&p.a), naam(&p.b), String::new()),
            };
            format!(
                "{}: {a} en {b}: {} ({} toetsen samen, {} apart{mixed})",
                p.sectie,
                if p.combined { "samen" } else { "niet samen" },
                p.shared,
                p.apart
            )
        })
        .collect();
    section("WAARUIT DE COMBINATIES VOLGEN", lines);

    let lines = plan
        .groups
        .iter()
        .filter(|g| g.vak.is_none())
        .map(|g| format!("{}: {} ({})", g.year, g.name, g.sectie))
        .collect();
    section("GROEPEN ZONDER VAK (later kiezen in Groep bewerken)", lines);

    section("MELDINGEN", plan.notices.clone());

    let lines = plan
        .rtti
        .iter()
        .map(|(old, new)| format!("{old} -> {new}"))
        .collect();
    section("RTTI-BESTANDEN", lines);

    let mut lines = Vec::new();
    let mut last = None;
    for e in &plan.exams {
        let head = (&e.year, &e.sectie, &e.heading);
        if last != Some(head) {
            lines.push(format!(
                "{} · {} · {}",
                e.year,
                e.sectie,
                if e.heading.is_empty() {
                    "zonder categorie (zie FOUTEN)"
                } else {
                    &e.heading
                }
            ));
            last = Some(head);
        }
        let groepen: Vec<&str> = e
            .groepen
            .iter()
            .filter_map(|id| {
                plan.groups
                    .iter()
                    .find(|g| g.year == e.year && g.id == *id)
                    .map(|g| g.name.as_str())
            })
            .collect();
        lines.push(format!(
            "  {:>8} -> {:<10} {} [{}]",
            or_dash(e.before.clone()),
            or_dash(e.after.clone()),
            e.title,
            or_dash(groepen.join(", "))
        ));
    }
    section("TOETSNUMMERS (oud -> nieuw, titel, groepen)", lines);
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_a_dry_run() {
        let ok = MigrateArgs {
            data: "data".into(),
        };
        assert_eq!(MigrateArgs::parse(&["--dry-run", "data"]).unwrap(), ok);
        assert_eq!(MigrateArgs::parse(&["data", "--dry-run"]).unwrap(), ok);
        for bad in [&["data"][..], &["--dry-run"], &["--dry-run", "a", "b"], &[]] {
            assert!(MigrateArgs::parse(bad).is_err(), "{bad:?}");
        }
    }
}
