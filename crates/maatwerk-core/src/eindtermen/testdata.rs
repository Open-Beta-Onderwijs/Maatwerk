// SPDX-License-Identifier: AGPL-3.0-or-later

//! A school with a list and a leerlijn of wiskunde B vwo, for the tests of this module and of the
//! rights, the locks and the storage.

use serde_json::{Value, json};
use tempfile::TempDir;

use super::bestand::{Leerlijn, Lijst};
use crate::paths::RelPath;
use crate::rights::{Role, Session};
use crate::storage::{Expect, Storage};

/// Domeinen and subdomeinen of `wiskunde-b-vwo`.
pub(crate) const B: &str = "3c13eb24-1776-4144-8400-63e298296db2";
pub(crate) const B1: &str = "2d3f4de2-6790-401f-96a2-58abef8bb3be";
pub(crate) const C: &str = "3d9e6694-5fc0-4c3f-97a5-1487c0f217ea";
pub(crate) const C1: &str = "39127359-db66-4404-bcd7-124048a8c0d1";
pub(crate) const C2: &str = "ad110dd1-e8b6-4f94-89e0-03a74df98ac6";

pub(crate) const LIJST: &str = "eindtermen/1025_vwo.json";
pub(crate) const LEERLIJN: &str = "leerlijn/1025_vwo_wiskunde-b-vwo.json";

pub(crate) fn rel(s: &str) -> RelPath {
    RelPath::parse(s).unwrap()
}

pub(crate) fn put(s: &Storage, path: &str, value: Value) {
    s.write_json(&rel(path), &value, Expect::Any).unwrap();
}

pub(crate) fn get(s: &Storage, path: &str) -> Value {
    s.read_json(&rel(path)).unwrap().unwrap()
}

pub(crate) fn min_version(s: &Storage) -> String {
    get(s, "school.json")["minAppVersion"]
        .as_str()
        .unwrap()
        .to_owned()
}

/// The school of the golden, as 1.3 left it: secties wi, kt and nat, `gebr-w` and `gebr-n` the
/// voorzitters of wi and nat, `gebr-d` a docent of wi. Wi has a gast.
pub(crate) fn setup() -> (TempDir, Storage) {
    let tmp = tempfile::tempdir().unwrap();
    let s =
        Storage::create_with_lock_dir(tmp.path().join("data"), &tmp.path().join("locks")).unwrap();
    for (id, admin, vakken) in [
        ("admin", true, vec![]),
        ("gebr-w", false, vec!["wi"]),
        ("gebr-d", false, vec!["wi"]),
        ("gebr-n", false, vec!["nat"]),
    ] {
        put(
            &s,
            &format!("gebruikers/{id}.json"),
            json!({ "id": id, "isAdmin": admin, "actief": true, "vakken": vakken,
                    "afkorting": id }),
        );
    }
    let mut school = crate::vakken::items::tests::school_json();
    school["naam"] = "Synthetisch College".into();
    school["minAppVersion"] = "1.3.0".into();
    school["secties"]["wi"]["voorzitter"] = "gebr-w".into();
    school["secties"]["wi"]["gast"] = true.into();
    school["secties"]["nat"]["voorzitter"] = "gebr-n".into();
    put(&s, "school.json", school);
    (tmp, s)
}

pub(crate) fn session(user: &str, role: &str) -> Session {
    Session {
        user_id: user.to_owned(),
        role: Role::parse(role).unwrap(),
    }
}

/// The voorzitter of wiskunde.
pub(crate) fn bestuur() -> Session {
    session("gebr-w", "bestuur:wi")
}

pub(crate) fn lijst_json() -> Value {
    json!({
        "id": "1025_vwo", "vak": "1025", "schoolsoorten": ["Vwo", "Gymnasium"],
        "domeinen": [{ "id": "dom-1", "naam": "Basisvaardigheden", "subdomeinen": [
            { "id": "sub-1", "naam": "Herhaling onderbouw" },
            { "id": "sub-2", "naam": "Studievaardigheden" }] }],
        "onderwerpen": [
            { "id": "ow-ketting", "onder": C2, "naam": "Kettingregel", "bron": "wiskunde-b-vwo-044" },
            { "id": "ow-raak", "onder": C1, "naam": "Raaklijnen" },
            { "id": "ow-merk", "onder": "sub-1", "naam": "Merkwaardige producten",
              "herkomst": "ow-elders", "bereidtVoorOp": [B1] }]
    })
}

pub(crate) fn leerlijn_json() -> Value {
    json!({
        "id": "1025_vwo_wiskunde-b-vwo", "vak": "1025", "schoolsoorten": ["Vwo", "Gymnasium"],
        "programma": "wiskunde-b-vwo",
        "hoofdstukken": [
            { "id": "hs-3", "naam": "Examentraining", "jaarlaag": "6", "periodes": [3],
              "items": [C, "ow-raak"] },
            { "id": "hs-1", "naam": "H6 Differentiëren", "jaarlaag": "4", "periodes": [2, 3],
              "items": ["ow-ketting"] },
            { "id": "hs-2", "jaarlaag": "5", "periodes": [2], "items": ["ow-merk"] }]
    })
}

pub(crate) fn lijst() -> Lijst {
    Lijst::read(&lijst_json()).unwrap()
}

pub(crate) fn leerlijn() -> Leerlijn {
    Leerlijn::read(&leerlijn_json()).unwrap()
}

/// An ordinary exam of wiskunde B, as every version since 1.3 writes it.
pub(crate) fn exam(id: &str, question: Value) -> Value {
    let mut q = json!({ "id": "q1", "section": "I", "number": 1, "max_points": 2, "rtti": "R",
                        "kind": "normal" });
    for (key, value) in question.as_object().unwrap() {
        q[key] = value.clone();
    }
    json!({ "id": id, "title": id, "subject": "wi", "vakken": ["1025"], "jaarlaag": "4",
            "schoolsoort": ["Vwo"], "kind": "toets", "diagnostic": false, "n_term": 1,
            "structureMode": "roman", "volgnummer": 401, "obs_ids": [], "questions": [q] })
}

pub(crate) fn opdracht(id: &str, vak: &str, onderwerpen: Value) -> Value {
    json!({ "id": id, "naam": id, "vakken": [vak], "jaarlagen": ["4"], "schoolsoort": ["Vwo"],
            "observaties": [], "onderwerpen": onderwerpen })
}
