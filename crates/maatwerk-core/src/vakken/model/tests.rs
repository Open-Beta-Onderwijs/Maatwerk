// SPDX-License-Identifier: AGPL-3.0-or-later

use serde_json::json;

use super::*;

/// Wiskunde (an own onderbouw vak, A-D), biologie with its vmbo code, and Klassieke talen.
fn school() -> Value {
    let boven = |naam: &str, code: &str, letter: &str, soorten: &[&str]| {
        json!({ "naam": naam, "codes": { "havoVwo": code }, "jaarlagen": ["4", "5", "6"],
                "schoolsoorten": soorten, "letter": letter })
    };
    let all = ["Havo", "Vwo", "Gymnasium"];
    let vwo = ["Vwo", "Gymnasium"];
    json!({
        "naam": "Voorbeeldschool",
        "vakken": {
            "x-wisob": { "naam": "Wiskunde onderbouw", "jaarlagen": ["1", "2", "3"],
                         "schoolsoorten": all, "csv": ["wi"] },
            "1024": boven("Wiskunde A", "1024", "A", &all),
            "1025": boven("Wiskunde B", "1025", "B", &all),
            "1026": boven("Wiskunde C", "1026", "C", &vwo),
            "1027": boven("Wiskunde D", "1027", "D", &all),
            "1018": { "naam": "Biologie", "codes": { "havoVwo": "1018", "vmbo": "0191" },
                      "jaarlagen": ["1", "2", "3", "4", "5", "6"],
                      "schoolsoorten": ["Vmbo-tl", "Havo", "Vwo"] },
            "1110": boven("Latijnse taal en cultuur", "1110", "L", &["Gymnasium"]),
            "x-la": { "naam": "Latijn onderbouw", "jaarlagen": ["1", "2", "3"],
                      "schoolsoorten": ["Gymnasium"], "letter": "L" }
        },
        "secties": {
            "wi": { "naam": "Wiskunde", "emoji": "📐", "voorzitter": "gebr-1",
                    "vakken": ["x-wisob", "1024", "1025", "1026", "1027"],
                    "combinaties": { "schoolsoorten": [["Vwo", "Gymnasium"]],
                                     "vakken": [["1024", "1026"]] },
                    "combinatiesBevestigd": true },
            "bio": { "naam": "Biologie", "vakken": ["1018"] },
            "kt": { "naam": "Klassieke talen", "vakken": ["x-la", "1110"] }
        }
    })
}

/// `school()` with the value at `pointer` replaced.
fn with(pointer: &str, value: Value) -> Value {
    let mut s = school();
    *s.pointer_mut(pointer).expect(pointer) = value;
    s
}

#[track_caller]
fn refused(school: &Value, text: &str) {
    let found = problems(school);
    assert!(found.iter().any(|p| p.contains(text)), "{text}: {found:#?}");
}

#[test]
fn a_good_school_has_no_problems() {
    assert_eq!(problems(&school()), Vec::<String>::new());
}

#[test]
fn a_school_of_1_2_has_no_vakken_and_no_problems() {
    let old = json!({ "secties": { "wi": { "voorzitter": "gebr-1" } } });
    assert!(!has_vakken(&old));
    assert_eq!(SchoolVakken::read(&old), SchoolVakken::default());
    assert!(problems(&old).is_empty());
}

#[test]
fn the_model_answers_who_owns_what() {
    let m = SchoolVakken::read(&school());
    assert_eq!(m.sectie_of("1026"), Some("wi"));
    assert_eq!(m.sectie_of("1023"), None);
    let keys: Vec<&str> = m.vakken_of("wi").into_iter().map(|(k, _)| k).collect();
    assert_eq!(keys, ["x-wisob", "1024", "1025", "1026", "1027"]);
    // M3 decision 39: the schoolsoorten of a sectie are those of its vakken.
    assert_eq!(m.schoolsoorten_of("kt"), ["Gymnasium"]);
    assert_eq!(m.schoolsoorten_of("bio"), ["Vmbo-tl", "Havo", "Vwo"]);
    assert!(m.secties["wi"].combinaties_bevestigd);
    assert!(!m.secties["kt"].combinaties_bevestigd);
}

#[test]
fn a_written_vak_reads_back() {
    let m = SchoolVakken::read(&school());
    for (key, vak) in &m.vakken {
        let text = serde_json::to_value(vak).unwrap();
        assert_eq!(text, school()["vakken"][key], "{key}");
    }
}

#[test]
fn the_key_follows_the_codes() {
    // M3 decision 34: the havo/vwo code first, also when a vmbo code is there.
    let mut s = school();
    let bio = s["vakken"]["1018"].take();
    s["vakken"].as_object_mut().unwrap().remove("1018");
    s["vakken"]["0191"] = bio;
    s["secties"]["bio"]["vakken"] = json!(["0191"]);
    refused(&s, "Vak 0191: de sleutel hoort 1018 te zijn");
    refused(&with("/vakken/1018/codes", json!({})), "eigen code (x-…)");
    refused(
        &with("/vakken/1024/codes/havoVwo", json!("9999")),
        "vakcode 9999 staat niet",
    );
}

#[test]
fn schoolsoorten_and_jaarlagen_follow_the_table() {
    // M3 decision 38: no wiskunde C on havo.
    refused(
        &with("/vakken/1026/schoolsoorten", json!(["Havo", "Vwo"])),
        "wiskunde C bestaat niet op Havo",
    );
    refused(
        &with("/vakken/1018/schoolsoorten", json!(["Mavo"])),
        "onbekende schoolsoort Mavo",
    );
    refused(
        &with("/vakken/1018/schoolsoorten", json!(["Havo"])),
        "jaarlaag 6 bestaat niet op Havo",
    );
    refused(
        &with("/vakken/x-la/jaarlagen", json!(["7"])),
        "onbekende jaarlaag 7",
    );
    refused(&with("/vakken/x-la/jaarlagen", json!([])), "geen jaarlagen");
}

#[test]
fn a_vak_is_in_one_sectie() {
    refused(
        &with("/secties/bio/vakken", json!(["1018", "1110"])),
        "Vak 1110 hoort bij twee secties: bio en kt",
    );
    refused(
        &with("/secties/bio/vakken", json!(["1018", "1018"])),
        "dubbel",
    );
    refused(
        &with("/secties/bio/vakken", json!(["1018", "1023"])),
        "vak 1023 bestaat niet",
    );
}

#[test]
fn badge_letters_differ_within_a_jaarlaag() {
    // The L of Latijn onderbouw (1-3) and of ltc (4-6) go together: `school()` has both.
    refused(
        &with("/vakken/1025/letter", json!("A")),
        "Wiskunde A en Wiskunde B hebben dezelfde badgeletter A",
    );
    refused(&with("/vakken/1025/letter", json!("ab")), "geen letter A-Z");
    let mut s = with("/vakken/1025/letter", Value::Null);
    assert!(problems(&s).is_empty(), "one without a letter is clear");
    s["vakken"]["1024"]["letter"] = Value::Null;
    refused(&s, "Wiskunde A en Wiskunde B hebben geen badgeletter");
}

#[test]
fn combinations_are_checked() {
    let vakken = |sets: Value| with("/secties/wi/combinaties/vakken", sets);
    // M3 decisions 53 and 61.
    refused(
        &vakken(json!([["1025", "1027"]])),
        "Wiskunde B en Wiskunde D gaan niet samen: een leerling kan beide volgen",
    );
    refused(&vakken(json!([["x-wisob", "1024"]])), "andere jaarlagen");
    refused(&vakken(json!([["1024"]])), "minstens twee");
    refused(
        &vakken(json!([["1024", "1025"], ["1025", "1026"]])),
        "Wiskunde B zit in twee combinaties",
    );
    refused(
        &vakken(json!([["1024", "1018"]])),
        "vak Biologie hoort niet bij deze sectie",
    );
    refused(
        &with(
            "/secties/wi/combinaties/schoolsoorten",
            json!([["Vmbo-gl", "Vmbo-tl"]]),
        ),
        "schoolsoort Vmbo-gl hoort niet",
    );
}

#[test]
fn unreadable_entries_are_reported_and_left_out() {
    let s = with("/vakken/x-la", json!({ "naam": 3 }));
    refused(&s, "Vak x-la: onleesbare gegevens");
    assert!(!SchoolVakken::read(&s).vakken.contains_key("x-la"));
    refused(&with("/vakken", json!([])), "\"vakken\" is geen object");
}

#[test]
fn the_secties_come_from_a_1_3_school() {
    assert_eq!(sectie_keys(None), DEFAULT_SECTIES);
    // Before 1.3 `secties` holds only those with a bestuur.
    let old = json!({ "secties": { "wi": { "voorzitter": "gebr-1" } } });
    assert_eq!(sectie_keys(Some(&old)), DEFAULT_SECTIES);
    assert_eq!(sectie_keys(Some(&school())), ["wi", "bio", "kt"]);
    let empty = json!({ "vakken": {}, "secties": {} });
    assert_eq!(sectie_keys(Some(&empty)), DEFAULT_SECTIES);
    let odd = json!({ "vakken": {}, "secties": { "../x": {}, "kt": {} } });
    assert_eq!(sectie_keys(Some(&odd)), ["kt"]);
}

#[test]
fn keys() {
    assert!(is_own_key("x-wisob"));
    for bad in ["x-", "wisob", "x-Wis", "x--a", "x-a/b"] {
        assert!(!is_own_key(bad), "{bad}");
    }
    assert!(is_sectie_key("kt") && is_sectie_key("m-en-m"));
    for bad in ["", "KT", "con", "a b", "../x"] {
        assert!(!is_sectie_key(bad), "{bad}");
    }
}
