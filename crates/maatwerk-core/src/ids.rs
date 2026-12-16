// SPDX-License-Identifier: AGPL-3.0-or-later

//! Reading ids and short texts from stored JSON, in one place (review 1.0 m14). An id is a
//! **text**: the 0.47 normalise run turned the numeric student and question ids of older files
//! into text and the app writes only text, so a number is no id anywhere. A jaarlaag, stamklas
//! or volgnummer may still be a number ([`text_or_number`]).

use serde_json::Value;

/// An id, or any other text. `None` for a number and the rest.
pub(crate) fn id_text(v: &Value) -> Option<&str> {
    v.as_str()
}

/// The id (or text) in `v[key]`; an empty one counts as missing.
pub(crate) fn text_of<'a>(v: &'a Value, key: &str) -> Option<&'a str> {
    v.get(key).and_then(id_text).filter(|s| !s.is_empty())
}

/// The text in `v[key]`, else empty.
pub(crate) fn text(v: &Value, key: &str) -> String {
    text_of(v, key).unwrap_or_default().to_owned()
}

/// The ids (or texts) in a list; anything else in it is left out.
pub(crate) fn text_list(v: Option<&Value>) -> Vec<String> {
    v.and_then(Value::as_array)
        .into_iter()
        .flatten()
        .filter_map(id_text)
        .map(str::to_owned)
        .collect()
}

/// Not for ids: a jaarlaag, stamklas or volgnummer as text (`4` and `"4"` are the same).
pub(crate) fn text_or_number(v: &Value) -> Option<String> {
    match v {
        Value::String(s) => Some(s.clone()),
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    }
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn an_id_is_a_text() {
        assert_eq!(id_text(&json!("900001")), Some("900001"));
        for other in [json!(900001), json!(null), json!(["1"]), json!(true)] {
            assert_eq!(id_text(&other), None, "{other}");
        }
        let v = json!({ "id": "s1", "leeg": "", "nr": 7, "ids": ["a", 7, null, "b"] });
        assert_eq!(text_of(&v, "id"), Some("s1"));
        assert_eq!(text_of(&v, "leeg"), None);
        assert_eq!(text_of(&v, "nr"), None);
        assert_eq!(text(&v, "nr"), "");
        assert_eq!(text_list(v.get("ids")), ["a", "b"]);
        assert!(text_list(v.get("id")).is_empty());
        assert!(text_list(None).is_empty());
    }

    #[test]
    fn a_jaarlaag_may_be_a_number() {
        assert_eq!(text_or_number(&json!(4)).as_deref(), Some("4"));
        assert_eq!(text_or_number(&json!("4")).as_deref(), Some("4"));
        assert_eq!(text_or_number(&json!(null)), None);
    }
}
