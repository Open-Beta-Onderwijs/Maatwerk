// SPDX-License-Identifier: AGPL-3.0-or-later

//! The numbers of the own domeinen (M5 decisions 47 and 110): X1, X2 in the order of the list,
//! X1.1, X1.2 for their subdomeinen. They are not stored; an archived one has none and is not
//! counted, so there are no gaps.

use std::collections::BTreeMap;

use super::bestand::{EigenDomein, Lijst};

/// The number of every own domein and subdomein, by its id.
pub fn nummers(lijst: &Lijst) -> BTreeMap<String, String> {
    fn live(list: &[EigenDomein]) -> impl Iterator<Item = (usize, &EigenDomein)> {
        (1..).zip(list.iter().filter(|d| !d.archief))
    }
    let mut out = BTreeMap::new();
    for (i, domein) in live(&lijst.domeinen) {
        out.insert(domein.id.clone(), format!("X{i}"));
        for (j, sub) in live(domein.subs()) {
            out.insert(sub.id.clone(), format!("X{i}.{j}"));
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;

    #[test]
    fn numbers_follow_the_order_and_skip_the_archive() {
        let of = |v| Lijst::read(&v).unwrap();
        let mut value = json!({ "id": "x-wisob_vwo", "vak": "x-wisob",
            "schoolsoorten": ["Vwo", "Gymnasium"], "domeinen": [
                { "id": "dom-a", "naam": "A" },
                { "id": "dom-b", "naam": "B", "archief": true,
                  "subdomeinen": [{ "id": "sub-b1", "naam": "B1" }] },
                { "id": "dom-c", "naam": "C", "subdomeinen": [
                    { "id": "sub-c1", "naam": "C1", "archief": true },
                    { "id": "sub-c2", "naam": "C2" }, { "id": "sub-c3", "naam": "C3" }] }] });
        let expected = |list: &[(&str, &str)]| {
            list.iter()
                .map(|(a, b)| ((*a).to_owned(), (*b).to_owned()))
                .collect::<BTreeMap<_, _>>()
        };
        assert_eq!(
            nummers(&of(value.clone())),
            expected(&[
                ("dom-a", "X1"),
                ("dom-c", "X2"),
                ("sub-c2", "X2.1"),
                ("sub-c3", "X2.2")
            ])
        );
        // Moved to the front: the others move up.
        value["domeinen"].as_array_mut().unwrap().rotate_left(2);
        assert_eq!(nummers(&of(value))["dom-c"], "X1");
    }
}
