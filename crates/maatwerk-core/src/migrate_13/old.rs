// SPDX-License-Identifier: AGPL-3.0-or-later

//! The wiskunde subcategories of 1.2, which only the migration still reads.

use serde_json::Value;

use crate::ids::{text, text_or_number};

/// The wiskunde bovenbouw subcategories: an exam with one of these counts only the groups of it.
pub(super) const WIS_SUBS: [&str; 4] = ["wisa", "wisb", "wisc", "wisd"];

/// An exam's wiskunde bovenbouw subcategories, lower case, in A-D order (empty: any group
/// counts). Several are written as `subcategories: ["wisa", "wisc"]`, one as `subcategory:
/// "wisa"` (decision 188); the list wins when it names any.
pub(super) fn exam_wis_subs(exam: &Value) -> Vec<String> {
    let lower = |v: &Value| v.as_str().map(str::to_ascii_lowercase);
    let listed: Vec<String> = exam
        .get("subcategories")
        .and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(lower)
        .collect();
    let named: Vec<String> = if listed.iter().any(|s| WIS_SUBS.contains(&s.as_str())) {
        listed
    } else {
        exam.get("subcategory")
            .and_then(lower)
            .into_iter()
            .collect()
    };
    WIS_SUBS
        .iter()
        .filter(|w| named.iter().any(|s| s == *w))
        .map(|s| (*s).to_owned())
        .collect()
}

/// The wiskunde variant codes (`wisob`, `wisa`-`wisd`) an observatie or opdracht must name one of
/// to fit `exam` (decision 188): a bovenbouw exam's subcategories, `wisob` for an onderbouw exam.
/// Empty: any wiskunde variant fits (another vak).
pub(super) fn exam_wi_variants(exam: &Value) -> Vec<String> {
    let subs = exam_wis_subs(exam);
    if !subs.is_empty() {
        return subs;
    }
    let onderbouw = exam
        .get("subcategory")
        .and_then(Value::as_str)
        .is_some_and(|s| s.eq_ignore_ascii_case("onderbouw"));
    if onderbouw {
        vec!["wisob".to_owned()]
    } else {
        vec![]
    }
}

/// A group's wiskunde subcategory: the `subcategory` field, else read from the name as the UI's
/// `parseGroupName` does ("4wisB2" -> `wisb`). `None`: unknown.
pub(super) fn group_wis_sub(group: &Value) -> Option<String> {
    let field = group
        .get("subcategory")
        .and_then(Value::as_str)
        .map(str::to_ascii_lowercase)
        .filter(|s| !s.is_empty());
    if field.is_some() {
        return field;
    }
    let name = group
        .get("name")
        .and_then(Value::as_str)?
        .to_ascii_lowercase();
    ["wisd", "wisc", "wisb", "wisa"]
        .into_iter()
        .find(|s| name.contains(s))
        .map(str::to_owned)
}

/// A jaarlaag or volgnummer, which may be a number.
fn plain(v: &Value, key: &str) -> String {
    v.get(key).and_then(text_or_number).unwrap_or_default()
}

/// The exam's number as the cards show it (`examNumber` in the UI): `volgnummer`; a wiskunde
/// bovenbouw exam of a variant `4A01` (jaarlaag, variant letter, two digits; user, 2026-12-10),
/// of several variants their letters in A-D order, `5AC03` (decision 188).
fn exam_number(exam: &Value) -> String {
    let nr = plain(exam, "volgnummer");
    let letters: String = exam_wis_subs(exam)
        .iter()
        .filter_map(|s| s.chars().last())
        .map(|c| c.to_ascii_uppercase())
        .collect();
    if letters.is_empty() {
        return nr;
    }
    let (Ok(n), Ok(jl)) = (
        nr.parse::<i64>(),
        plain(exam, "jaarlaag").trim().parse::<i64>(),
    ) else {
        return nr;
    };
    let seq = n - jl * 100;
    if text(exam, "subject") != "wi" || jl < 4 || !(1..=99).contains(&seq) {
        return nr;
    }
    format!("{jl}{letters}{seq:02}")
}

/// The attempt's code as the cards show it (`attemptCode` in the UI): the exam's number, and for
/// a resit `-` and the first letter of its description (`3-H`, `3-I`).
pub(super) fn attempt_code(exam: &Value) -> String {
    let nr = exam_number(exam);
    match crate::berichten::attempt_letter(exam) {
        Some(letter) => format!("{nr}-{letter}"),
        None => nr,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn a_wiskunde_variant_exam_shows_its_letter() {
        let e = |sub: Value, jaarlaag: Value, nr: u32| {
            attempt_code(
                &json!({"subject": "wi", "subcategories": sub, "jaarlaag": jaarlaag,
                                 "volgnummer": nr}),
            )
        };
        assert_eq!(e(json!(["wisB"]), json!("5"), 503), "5B03");
        assert_eq!(e(json!(["wisc", "wisa"]), json!(5), 503), "5AC03");
        assert_eq!(e(json!(["onderbouw"]), json!("3"), 301), "301");
        assert_eq!(
            attempt_code(
                &json!({"subject": "wi", "subcategory": "wisa", "jaarlaag": 4,
                                 "volgnummer": 401, "parent_id": "p", "description": "INHAAL"})
            ),
            "4A01-I"
        );
    }
}
