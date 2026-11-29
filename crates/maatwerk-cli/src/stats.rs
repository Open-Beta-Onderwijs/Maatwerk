// SPDX-License-Identifier: AGPL-3.0-or-later

//! `maatwerk-cli stats`: the numbers of one school year and vak, for checking them by hand against
//! the screens (step 19). Reads the data folder and never writes. Students appear by number only.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};
use std::process::ExitCode;

use maatwerk_core::grades::attempts::families;
use maatwerk_core::grades::rubric::Rubric;
use maatwerk_core::grades::{
    Exam, HistoryEntry, ScoreRecord, Stats, Trend, best_attempt, exam_results, round1, se_average,
    stats, trend, year_average,
};
use maatwerk_core::paths::RelPath;
use maatwerk_core::storage::{Codec, Entry};
use serde::Serialize;
use serde_json::Value;

#[derive(Debug, PartialEq)]
pub struct StatsArgs {
    data: PathBuf,
    year: String,
    vak: String,
    json: bool,
}

impl StatsArgs {
    pub fn parse(args: &[&str]) -> Result<StatsArgs, String> {
        let (mut data, mut year, mut vak, mut json) = (None, None, None, false);
        let mut args = args.iter().copied();
        while let Some(arg) = args.next() {
            match arg {
                "--json" => json = true,
                "--year" => year = Some(args.next().ok_or("--year needs a school year")?),
                "--vak" => vak = Some(args.next().ok_or("--vak needs a vak")?),
                flag if flag.starts_with('-') => return Err(format!("unknown option {flag}")),
                path if data.is_none() => data = Some(PathBuf::from(path)),
                extra => return Err(format!("unexpected argument {extra}")),
            }
        }
        Ok(StatsArgs {
            data: data.ok_or("missing <data-folder>")?,
            year: year.ok_or("missing --year")?.to_owned(),
            vak: vak.ok_or("missing --vak")?.to_owned(),
            json,
        })
    }

    /// `maatwerk-cli numbers`: what the list screens show (`maatwerk_core::numbers`, step 38),
    /// as JSON. Reads the data folder and never writes.
    pub fn run_numbers(self) -> ExitCode {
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

    pub fn run(self) -> ExitCode {
        match report(&self.data, &self.year, &self.vak) {
            Ok(report) => {
                if self.json {
                    let text = serde_json::to_string_pretty(&report).expect("plain data");
                    println!("{text}");
                } else {
                    print_report(&report);
                }
                ExitCode::SUCCESS
            }
            Err(message) => {
                eprintln!("error: {message}");
                ExitCode::FAILURE
            }
        }
    }
}

#[derive(Debug, Serialize)]
struct ExamLine {
    id: String,
    /// All students of the year with a grade for this attempt.
    attempt: Option<Stats>,
}

#[derive(Debug, Serialize)]
struct FamilyLine {
    id: String,
    attempts: Vec<ExamLine>,
    /// The best attempt per student; present when the test has resits.
    best: Option<Stats>,
}

#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
struct StudentLine {
    id: String,
    year_average: Option<f64>,
    se_average: Option<f64>,
    trend: Option<Trend>,
}

#[derive(Debug, Serialize)]
struct Report {
    tests: Vec<FamilyLine>,
    students: Vec<StudentLine>,
}

/// The data folder read by logical path (step 41b: an encrypted folder is decrypted here; the
/// tool still never writes).
struct Folder<'a> {
    root: &'a Path,
    codec: Codec,
}

impl Folder<'_> {
    /// The JSON file at the logical path `rel`.
    fn read_json(&self, rel: &str) -> Result<Value, String> {
        let logical = RelPath::parse(rel).map_err(|e| e.to_string())?;
        let physical = self.codec.physical(&logical).map_err(|e| e.to_string())?;
        let mut path = self.root.to_path_buf();
        path.extend(physical.as_str().split('/'));
        let bytes = std::fs::read(&path).map_err(|e| format!("{rel}: {e}"))?;
        let plain = self
            .codec
            .open(&logical, bytes)
            .map_err(|e| e.to_string())?;
        serde_json::from_slice(&plain).map_err(|e| format!("{rel}: {e}"))
    }

    /// The logical paths of the `.json` files in the folder `dir`, by name; none when it does
    /// not exist. Conflict copies and foreign files are left out.
    fn json_files(&self, dir: &str) -> Result<Vec<String>, String> {
        let mut path = self.root.to_path_buf();
        path.extend(dir.split('/'));
        let Ok(entries) = std::fs::read_dir(path) else {
            return Ok(Vec::new());
        };
        let mut files = Vec::new();
        for entry in entries {
            let entry = entry.map_err(|e| e.to_string())?;
            let Some(physical) = entry.file_name().to_str().map(str::to_owned) else {
                continue;
            };
            if let Entry::File(name) = self.codec.entry(dir, &physical)
                && name.ends_with(".json")
            {
                files.push(format!("{dir}/{name}"));
            }
        }
        files.sort();
        Ok(files)
    }
}

/// The rubric `rubrics/<id>.json`, for grading a PO; `None` when missing or unreadable (the PO then
/// has no grade; `validate-data` names it).
fn read_rubric(data: &Folder, id: &str) -> Option<Rubric> {
    if id.is_empty() || id.contains(['/', '\\', '.']) {
        return None;
    }
    serde_json::from_value(data.read_json(&format!("rubrics/{id}.json")).ok()?).ok()
}

fn read_exams(data: &Folder, year: &str, vak: &str) -> Result<Vec<Exam>, String> {
    let mut exams = Vec::new();
    for file in data.json_files(&format!("{year}/exams"))? {
        let value = data.read_json(&file)?;
        let mut exam: Exam =
            serde_json::from_value(value.clone()).map_err(|e| format!("{file}: {e}"))?;
        // A PO is graded with its rubric (step 22); an exam file never holds one itself.
        exam.rubric = maatwerk_core::rubrics::exam_rubric_id(&value)
            .filter(|_| exam.is_po())
            .and_then(|id| read_rubric(data, id));
        if exam.subject.as_deref() == Some(vak) {
            exam.academic_year = Some(year.to_owned());
            exams.push(exam);
        }
    }
    Ok(exams)
}

fn read_records(
    data: &Folder,
    year: &str,
    vak: &str,
) -> Result<BTreeMap<String, ScoreRecord>, String> {
    let mut records = BTreeMap::new();
    for file in data.json_files(&format!("{year}/scores/{vak}"))? {
        let student = file
            .rsplit('/')
            .next()
            .and_then(|n| n.strip_suffix(".json"))
            .unwrap_or_default()
            .to_owned();
        let record =
            serde_json::from_value(data.read_json(&file)?).map_err(|e| format!("{file}: {e}"))?;
        records.insert(student, record);
    }
    Ok(records)
}

/// The school years in the data folder: `2025-2026`-like folders, oldest first.
fn school_years(data: &Path) -> Result<Vec<String>, String> {
    let entries = std::fs::read_dir(data).map_err(|e| format!("{}: {e}", data.display()))?;
    let mut years: Vec<String> = entries
        .filter_map(Result::ok)
        .filter(|e| e.path().is_dir())
        .map(|e| e.file_name().to_string_lossy().into_owned())
        .filter(|name| {
            let (a, b) = name.split_once('-').unwrap_or(("", ""));
            a.len() == 4 && b.len() == 4 && a.chars().chain(b.chars()).all(|c| c.is_ascii_digit())
        })
        .collect();
    years.sort();
    Ok(years)
}

fn report(root: &Path, year: &str, vak: &str) -> Result<Report, String> {
    let years = school_years(root)?;
    if !years.iter().any(|y| y == year) {
        return Err(format!("no school year {year} in {}", root.display()));
    }
    let data = &Folder {
        root,
        codec: Codec::for_folder(root).map_err(|e| e.to_string())?,
    };
    let exams = read_exams(data, year, vak)?;
    let records = read_records(data, year, vak)?;

    let tests = families(&exams)
        .iter()
        .map(|family| {
            let grades_of = |exam: &Exam| -> Vec<f64> {
                records
                    .values()
                    .filter_map(|r| exam_results(r, exam)?.grade)
                    .collect()
            };
            let best: Vec<f64> = records
                .values()
                .filter_map(|r| Some(best_attempt(r, &family.attempts)?.grade))
                .collect();
            FamilyLine {
                id: family.head.id.clone(),
                attempts: family
                    .attempts
                    .iter()
                    .map(|e| ExamLine {
                        id: e.id.clone(),
                        attempt: stats(&grades_of(e)),
                    })
                    .collect(),
                best: (family.attempts.len() > 1).then(|| stats(&best)).flatten(),
            }
        })
        .collect();

    // Every year's tests and records, for the SE average.
    let mut all_exams = Vec::new();
    let mut all_records = Vec::new();
    for y in &years {
        all_exams.extend(read_exams(data, y, vak)?);
        all_records.push((y.clone(), read_records(data, y, vak)?));
    }
    let students = records
        .iter()
        .map(|(id, rec)| StudentLine {
            id: id.clone(),
            year_average: year_average(&exams, rec),
            se_average: se_average(&history(id, &all_exams, &all_records), &all_exams),
            trend: trend(&exams, rec),
        })
        .collect();
    Ok(Report { tests, students })
}

/// A student's attempts over all years.
fn history(
    student: &str,
    exams: &[Exam],
    records: &[(String, BTreeMap<String, ScoreRecord>)],
) -> Vec<HistoryEntry> {
    let mut out = Vec::new();
    for (year, year_records) in records {
        let Some(rec) = year_records.get(student) else {
            continue;
        };
        for exam in exams
            .iter()
            .filter(|e| e.academic_year.as_deref() == Some(year))
        {
            let scores = rec.scores.get(&exam.id);
            let over = rec.overrides.get(&exam.id).copied();
            if scores.is_some() || over.is_some() {
                out.push(HistoryEntry {
                    exam: exam.clone(),
                    question_scores: scores.cloned().unwrap_or_default(),
                    r#override: over,
                    po: rec.po.get(&exam.id).cloned(),
                });
            }
        }
    }
    out
}

fn comma(x: f64) -> String {
    format!("{:.1}", round1(x)).replace('.', ",")
}

fn stats_text(s: Option<Stats>) -> String {
    s.map_or("no grades".to_owned(), |s| {
        format!(
            "n={} mean {} sd {} fail {}%",
            s.n,
            comma(s.mean),
            comma(s.sd),
            s.fails
        )
    })
}

fn print_report(report: &Report) {
    println!("Tests");
    for test in &report.tests {
        println!("  {}", test.id);
        for attempt in &test.attempts {
            println!("    {}: {}", attempt.id, stats_text(attempt.attempt));
        }
        if test.best.is_some() {
            println!("    best attempt: {}", stats_text(test.best));
        }
    }
    println!("Students");
    for s in &report.students {
        let shown = |v: Option<f64>| v.map_or("-".to_owned(), comma);
        let arrow = s.trend.map_or("-".to_owned(), |t| {
            format!("{:?} ({})", t.level, comma(t.d))
        });
        println!(
            "  {}: year {} se {} trend {}",
            s.id,
            shown(s.year_average),
            shown(s.se_average),
            arrow
        );
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_arguments() {
        let args =
            StatsArgs::parse(&["data", "--year", "2025-2026", "--vak", "nat", "--json"]).unwrap();
        assert_eq!(args.data, PathBuf::from("data"));
        assert_eq!(
            (args.year.as_str(), args.vak.as_str(), args.json),
            ("2025-2026", "nat", true)
        );
    }

    #[test]
    fn refuses_incomplete_arguments() {
        assert!(StatsArgs::parse(&["data", "--vak", "nat"]).is_err());
        assert!(StatsArgs::parse(&["data", "--year", "2025-2026"]).is_err());
        assert!(StatsArgs::parse(&["--year", "2025-2026", "--vak", "nat"]).is_err());
        assert!(StatsArgs::parse(&["data", "--year"]).is_err());
        assert!(StatsArgs::parse(&["data", "--nope"]).is_err());
    }

    #[test]
    fn comma_shows_one_decimal() {
        assert_eq!(comma(6.75), "6,8");
        assert_eq!(comma(7.0), "7,0");
    }
}
