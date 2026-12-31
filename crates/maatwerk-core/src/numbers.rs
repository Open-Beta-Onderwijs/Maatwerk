// SPDX-License-Identifier: AGPL-3.0-or-later

//! The grade numbers of the list screens (step 38, decisions 83, 90-93), computed with
//! `maatwerk-grades` only: no formula of its own.

pub mod compute;
pub mod format;
pub mod load;
pub mod niveaus;

pub use compute::VakNumbers;
pub(crate) use compute::compute;
pub use format::Formats;
pub(crate) use format::school_formats_in;

use crate::error::{Error, Result};
use crate::paths::is_year_name;
use crate::storage::Storage;

/// Everything the list screens show for one year and vak, under the school's formats. The SE
/// needs every year; those are read only when a student or group of the year is upper school, or
/// the year has a PTA test.
pub fn vak_numbers(storage: &Storage, year: &str, vak: &str) -> Result<VakNumbers> {
    check_args(year, vak)?;
    let rubrics = load::load_rubrics(storage)?;
    let group_files = load::load_group_files(storage, year, vak)?;
    let current = load::load_year(storage, year, vak, &rubrics, &group_files)?;
    let students = load::load_students(storage, year)?;
    let (groups, group_vakken) = load::read_groups(&group_files);
    let upper = students.iter().any(|s| s.upper)
        || current.exams.iter().any(crate::grades::Exam::is_pta)
        || groups.iter().any(load::group_is_upper);
    let mut all_years = vec![];
    if upper {
        for y in storage.list_years() {
            if y == year {
                all_years.push(current.clone());
            } else {
                let mut other = load::load_year(storage, &y, vak, &rubrics, &[])?;
                load::load_classes(storage, &mut other, vak)?;
                all_years.push(other);
            }
        }
    }
    Ok(compute(
        vak,
        &current,
        &all_years,
        &students,
        &groups,
        &group_vakken,
        school_formats_in(storage),
    ))
}

/// From the UI: a school year folder name and one plain vak name, never a path.
fn check_args(year: &str, vak: &str) -> Result<()> {
    let plain = !vak.is_empty()
        && vak.len() <= 64
        && vak
            .chars()
            .all(|c| c.is_alphanumeric() || c == '-' || c == '_');
    if is_year_name(year) && plain {
        Ok(())
    } else {
        Err(Error::InvalidArgument {
            message: format!("Geen geldig schooljaar of vak: {year:?}, {vak:?}."),
        })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// M5 decision 176. The only SE-toets is of last year, so also the reading of the other years.
    #[test]
    fn a_vmbo_student_in_klas_3_has_the_se_average() {
        use crate::storage::Expect;
        use serde_json::json;
        let numbers = |own: &[&str], class: &[&str]| {
            let tmp = tempfile::tempdir().unwrap();
            let storage =
                Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks"))
                    .unwrap();
            let write = |path: &str, v: &serde_json::Value| {
                let rel = crate::paths::RelPath::parse(path).unwrap();
                storage.write_json(&rel, v, Expect::Any).unwrap();
            };
            for (year, kind, points) in [("2024-2025", "pta", 7), ("2025-2026", "regular", 5)] {
                storage.ensure_year(year).unwrap();
                let id = format!("t-{year}");
                write(
                    &format!("{year}/exams/{id}.json"),
                    &json!({"id": id, "subject": "nat", "jaarlaag": "3", "volgnummer": 301, "type": kind,
                    "n_term": 1, "questions": [{"id": "q1", "max_points": 9, "rtti": "R"}]}),
                );
                write(
                    &format!("{year}/scores/nat/s1.json"),
                    &json!({"scores": {id: {"q1": points}}}),
                );
            }
            write(
                "2025-2026/students-2025-2026.json",
                &json!({"students": [{"id": "s1", "stamklas": "3a", "schoolsoort": own}]}),
            );
            write(
                "2025-2026/groups/g.json",
                &json!({"id": "g", "name": "3a", "subject": "nat", "jaarlaag": "3",
                    "schoolsoort": class, "student_ids": ["s1"]}),
            );
            let n = vak_numbers(&storage, "2025-2026", "nat").unwrap();
            let (s, g) = (n.students["s1"].clone(), n.groups["g"].clone());
            assert_eq!(s.average.unwrap().shown, 6.0);
            (
                s.upper,
                s.se.map(|x| x.shown),
                g.upper,
                g.se.map(|x| x.mean),
            )
        };
        let shown = (true, Some(8.0), true, Some(8.0));
        let hidden = (false, None, false, None);
        assert_eq!(numbers(&["Vmbo-tl"], &["Vmbo-tl"]), shown);
        assert_eq!(numbers(&["Havo"], &["Havo"]), hidden);
        let both = &["Vmbo-tl", "Havo"][..];
        assert_eq!(numbers(both, both), hidden);
        // Only the class is vmbo: then it is what makes the other years be read.
        let class_only = (false, Some(8.0), true, Some(8.0));
        assert_eq!(numbers(&[], &["Vmbo-tl"]), class_only);
    }

    #[test]
    fn year_and_vak_are_names_not_paths() {
        assert!(check_args("2025-2026", "nat").is_ok());
        assert!(check_args("2025-2026", "wi_a").is_ok());
        for (y, v) in [
            ("2025-2026", "../x"),
            ("2025-2026", "a/b"),
            ("2025-2026", ""),
            ("..", "nat"),
            ("2025-2026/scores", "nat"),
        ] {
            assert!(check_args(y, v).is_err(), "{y} {v}");
        }
    }
}
