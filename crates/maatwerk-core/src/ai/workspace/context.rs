// SPDX-License-Identifier: AGPL-3.0-or-later

//! The context files of a turn (the chips of decision 51) and the teacher's attachments, written
//! into the run's meta folder. Split from `workspace.rs` (review 40 n6).

use super::*;

/// One line of the request's context list: path and description.
pub(super) type Listed = (String, &'static str);

/// The fields of Opdrachtgegevens (decision 51) and their shapes: text, or a list of texts.
const METADATA_FIELDS: [(&str, bool); 5] = [
    ("titel", false),
    ("vakken", true),
    ("schoolsoort", true),
    ("jaarlagen", true),
    ("observaties", true),
];

/// Only the listed opdracht fields, whatever else `metadata` carries: decision 54 (never
/// student, toets or score data) holds in the core, not only in the UI (review 1.0 n22).
fn opdracht_metadata(metadata: &serde_json::Value) -> serde_json::Value {
    use serde_json::Value;
    let mut out = serde_json::Map::new();
    for (field, list) in METADATA_FIELDS {
        let Some(v) = metadata.get(field) else {
            continue;
        };
        let fits = if list {
            v.as_array().is_some_and(|a| a.iter().all(Value::is_string))
        } else {
            v.is_string()
        };
        if fits {
            out.insert(field.to_owned(), v.clone());
        }
    }
    Value::Object(out)
}

pub(super) fn write_context(
    input: &TurnInput,
    workdir: &Path,
    meta: &Path,
    listed: &mut Vec<Listed>,
    guard: &Guard,
) -> Result<()> {
    let ctx = meta.join("context");
    fs::create_dir_all(&ctx).map_err(io(&ctx))?;
    let write = |rel: &str, bytes: &[u8]| -> Result<()> {
        let path = ctx.join(rel);
        if let Some(parent) = path.parent() {
            fs::create_dir_all(parent).map_err(io(parent))?;
        }
        fs::write(&path, bytes).map_err(io(&path))
    };
    let c = &input.context;
    if c.guide {
        write("assignment-authoring.md", GUIDE.as_bytes())?;
        listed.push((
            ".maatwerk/context/assignment-authoring.md".into(),
            "how to write an opdracht: the lib.typ API, the rules and the checks. Read it first.",
        ));
        for (name, text) in EXAMPLES {
            write(&format!("examples/{name}"), text.as_bytes())?;
        }
        listed.push((
            ".maatwerk/context/examples/".into(),
            "example opdracht.typ files that compile cleanly",
        ));
    }
    if let Some(m) = &c.metadata {
        let json = serde_json::to_string_pretty(&opdracht_metadata(m))
            .map_err(|e| invalid(e.to_string()))?;
        write("opdracht.json", json.as_bytes())?;
        listed.push((
            ".maatwerk/context/opdracht.json".into(),
            "the opdracht's data: title, subject (vak), school type, year levels, linked observations",
        ));
    }
    let needs_compile = c.diagnostics || c.pdf;
    let assignment = if needs_compile {
        Assignment::open(workdir).ok()
    } else {
        None
    };
    if c.diagnostics
        && let Some(a) = assignment.clone()
    {
        // Stop and the time limit end the wait (review 32 m7); the turn then keeps nothing.
        let report = guard.wait(CONTEXT_COMPILE_LIMIT, move || {
            assignment::check(
                &a,
                RenderOptions::default(),
                FontStore::shared(),
                local_now(),
            )
        });
        if let Some(r) = report {
            let json = serde_json::to_string_pretty(&r).map_err(|e| invalid(e.to_string()))?;
            write("diagnostics.json", json.as_bytes())?;
            listed.push((
                ".maatwerk/context/diagnostics.json".into(),
                "the current errors, warnings and checks of the opdracht (same format as the check)",
            ));
        }
    }
    if c.pdf
        && let Some(a) = assignment
    {
        let pdf = guard.wait(CONTEXT_COMPILE_LIMIT, move || {
            assignment::render_pdf(
                &a,
                RenderOptions::default(),
                FontStore::shared(),
                local_now(),
            )
        });
        if let Some(Ok(compiled)) = pdf {
            write("opdracht.pdf", &compiled.output)?;
            listed.push((
                ".maatwerk/context/opdracht.pdf".into(),
                "the opdracht as it prints now (placeholder header; grey boxes for images you were not given)",
            ));
        }
    }
    if let Some(syllabus) = &c.syllabus {
        let name = file_name(syllabus);
        #[allow(
            clippy::disallowed_methods,
            reason = "local: a syllabus file the teacher picked on this PC"
        )]
        let bytes = fs::read(syllabus).map_err(io(syllabus))?;
        write(&format!("syllabus/{name}"), &bytes)?;
        listed.push((
            format!(".maatwerk/context/syllabus/{name}"),
            "the exam syllabus for this subject and school type: use its terms and level",
        ));
    }
    for other in &c.others {
        check_segment(&other.id, "opdracht")?;
        write(
            &format!("other-opdrachten/{}.typ", other.id),
            other.text.as_bytes(),
        )?;
    }
    if !c.others.is_empty() {
        listed.push((
            ".maatwerk/context/other-opdrachten/".into(),
            "other opdrachten of this teacher, as examples of style and level (do not copy them blindly)",
        ));
    }
    Ok(())
}

/// The last path segment, cleaned to a safe file name.
fn file_name(path: &Path) -> String {
    let raw = path
        .file_name()
        .map(|n| n.to_string_lossy().into_owned())
        .unwrap_or_default();
    safe_name(&raw)
}

/// `clean_image_name` for the stem, the extension kept (lower case).
fn safe_name(raw: &str) -> String {
    let ext = extension_of(raw);
    let stem = clean_image_name(stem_of(raw));
    let stem = if stem.is_empty() {
        "bijlage".to_owned()
    } else {
        stem
    };
    if ext.is_empty() {
        stem
    } else {
        format!("{stem}.{ext}")
    }
}

pub(super) fn write_attachments(
    attachments: &[Attachment],
    meta: &Path,
    listed: &mut Vec<Listed>,
) -> Result<Vec<PathBuf>> {
    let dir = meta.join("attachments");
    let mut images = Vec::new();
    let mut used = Vec::new();
    for a in attachments {
        fs::create_dir_all(&dir).map_err(io(&dir))?;
        let mut name = safe_name(&a.name);
        if a.text.is_some() && extension_of(&name).is_empty() {
            name.push_str(".txt");
        }
        let mut unique = name.clone();
        let mut n = 2;
        while used.contains(&unique.to_ascii_lowercase()) {
            unique = format!("{}-{n}.{}", stem_of(&name), extension_of(&name));
            n += 1;
        }
        used.push(unique.to_ascii_lowercase());
        let target = dir.join(&unique);
        match (&a.path, &a.text, &a.bytes) {
            (Some(p), _, _) => {
                fs::copy(p, &target).map_err(io(p))?;
            }
            (_, Some(t), _) => fs::write(&target, t).map_err(io(&target))?,
            (_, _, Some(b)) => fs::write(&target, b).map_err(io(&target))?,
            _ => {}
        }
        if ["png", "jpg", "jpeg", "gif", "webp"].contains(&extension_of(&unique).as_str()) {
            images.push(target.clone());
        }
        listed.push((
            format!(".maatwerk/attachments/{unique}"),
            "attached by the teacher",
        ));
    }
    Ok(images)
}
