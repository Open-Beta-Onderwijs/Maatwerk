// SPDX-License-Identifier: AGPL-3.0-or-later

//! Opdracht folders `opdrachten/<id>/` (ADR-0003 C14) and their images in `images/` (reference
//! `main.js:237-395`, `ipc-api.md` 14-20). An opdracht refers to them as
//! `image("images/<file>")`, relative to its own folder.

use std::cmp::Ordering;
use std::collections::HashMap;
use std::io::Cursor;
use std::path::Path;
use std::sync::Mutex;
use std::time::Duration;

use base64::Engine as _;
use image::imageops::FilterType;
use image::{ImageFormat, ImageReader, Limits};
use unicode_normalization::UnicodeNormalization;
use unicode_normalization::char::is_combining_mark;

use crate::paths::RelPath;
use crate::storage::{Expect, Storage};
use crate::{Error, Result};

/// Image types an opdracht may use (`IMAGE_EXTS`).
pub const IMAGE_EXTS: [&str; 6] = ["png", "jpg", "jpeg", "gif", "svg", "webp"];

/// Height of the editor's thumbnails (`nativeImage.resize({ height: 48 })`).
const THUMB_HEIGHT: u32 = 48;
/// Widest thumbnail (review 1.0 n10): a 16 384 x 1 image would otherwise be scaled to about
/// 786 432 x 48 px (150 MB) for a 48 px high picture. Wider images are squeezed.
const MAX_THUMB_WIDTH: u32 = 10 * THUMB_HEIGHT;

/// Largest image an opdracht takes (review 6b n10), as the AI attachments: a phone photo is
/// well under it.
pub(crate) const MAX_IMAGE_BYTES: u64 = 25 * 1024 * 1024;

/// Decode limits for thumbnails (review 6a m4): a file claiming a huge size is refused before
/// its pixels are allocated.
const MAX_DIMENSION: u32 = 16_384;
const MAX_DECODE_ALLOC: u64 = 512 * 1024 * 1024;

/// Thumbnails by content hash (review 6a m4: every listing decoded every image again). Cleared
/// when it grows past [`THUMB_CACHE_SIZE`] entries.
static THUMB_CACHE: Mutex<Option<HashMap<String, Option<String>>>> = Mutex::new(None);
const THUMB_CACHE_SIZE: usize = 512;

// Decodes done by [`thumbnail_data_url`] on this thread (tests: the cache spares them). Per
// thread, so a test running alongside that decodes does not count (CI step 42b).
#[cfg(test)]
thread_local! {
    static THUMB_DECODES: std::cell::Cell<usize> = const { std::cell::Cell::new(0) };
}

/// One image of an opdracht.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct OpdrachtImage {
    /// Relative to the opdracht folder: `images/<name>.<ext>`.
    pub file: String,
    /// The file name without extension.
    pub name: String,
    /// PNG data URL 48 px high, `None` for SVG and files that do not decode.
    pub thumb: Option<String>,
}

/// The outcome of storing an image (the reference's `{ ok, ... }` shapes).
#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Stored {
    /// `{ ok: true, file, name }`.
    Saved { file: String, name: String },
    /// `{ ok: false, exists: true, name }`: an image with that name exists, `overwrite` not set.
    Exists { name: String },
    /// `{ ok: false, error }` with a Dutch message for the teacher.
    Rejected { message: String },
}

/// "Remweg auto!" -> "Remweg-auto" (`cleanImageName`): NFD, combining marks removed, runs of
/// anything but `[A-Za-z0-9_-]` become `-`, `-` trimmed, at most 60 characters.
pub fn clean_image_name(name: &str) -> String {
    let mut out = String::new();
    let mut in_run = false;
    for c in name.nfd().filter(|&c| !is_combining_diacritic(c)) {
        if c.is_ascii_alphanumeric() || c == '_' || c == '-' {
            out.push(c);
            in_run = false;
        } else if !in_run {
            out.push('-');
            in_run = true;
        }
    }
    out.trim_matches('-').chars().take(60).collect()
}

/// The reference strips U+0300-U+036F only; other combining marks become `-` like any other
/// character.
fn is_combining_diacritic(c: char) -> bool {
    ('\u{0300}'..='\u{036f}').contains(&c) && is_combining_mark(c)
}

/// `^[\w-]+$` (`opdrachtImagesDir`), else the reference's rejection.
pub fn check_opdracht_id(id: &str) -> Result<()> {
    let valid = !id.is_empty()
        && id
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '_' || c == '-');
    if valid {
        Ok(())
    } else {
        Err(Error::InvalidArgument {
            message: "Ongeldige opdracht.".into(),
        })
    }
}

/// `opdrachten/<id>`.
pub fn folder(id: &str) -> Result<RelPath> {
    check_opdracht_id(id)?;
    RelPath::parse(&format!("opdrachten/{id}"))
}

fn images_dir(id: &str) -> Result<RelPath> {
    folder(id)?.join("images")
}

/// Lower-case extension without the dot; `""` if none.
pub fn extension_of(file: &str) -> String {
    match file.rfind('.') {
        Some(i) if i > 0 => file[i + 1..].to_ascii_lowercase(),
        _ => String::new(),
    }
}

/// The file name without its last extension (`path.parse(f).name`).
pub fn stem_of(file: &str) -> &str {
    match file.rfind('.') {
        Some(i) if i > 0 => &file[..i],
        _ => file,
    }
}

/// The images of an opdracht, sorted as `localeCompare(…, 'nl')` sorts them (`[]` if the
/// folder is missing).
pub fn list(storage: &Storage, id: &str) -> Result<Vec<OpdrachtImage>> {
    let dir = images_dir(id)?;
    let mut files: Vec<String> = storage
        .list_dir(&dir, false)?
        .into_iter()
        .filter(|f| IMAGE_EXTS.contains(&extension_of(f).as_str()))
        .collect();
    files.sort_by(|a, b| nl_compare(a, b));
    Ok(files
        .into_iter()
        .map(|f| {
            let thumb = match extension_of(&f).as_str() {
                "svg" => None,
                _ => dir
                    .join(&f)
                    .ok()
                    .and_then(|rel| storage.read_bytes(&rel).ok().flatten())
                    .and_then(|bytes| cached_thumbnail(&bytes)),
            };
            OpdrachtImage {
                file: format!("images/{f}"),
                name: stem_of(&f).to_owned(),
                thumb,
            }
        })
        .collect())
}

/// Stores an image under a cleaned name (`storeOpdrachtImage`). An existing image with the same
/// name and any extension is replaced only with `overwrite`.
///
/// Names are compared case-insensitively, unlike the reference: on Windows `Foto.png` and
/// `foto.png` are the same file, which the reference overwrote without asking (quirk T30).
pub fn store(
    storage: &Storage,
    id: &str,
    raw_name: &str,
    raw_ext: &str,
    bytes: &[u8],
    overwrite: bool,
) -> Result<Stored> {
    let name = clean_image_name(raw_name);
    if name.is_empty() {
        return Ok(Stored::Rejected {
            message: "Geef de afbeelding een naam.".into(),
        });
    }
    let ext = raw_ext.to_lowercase();
    if !IMAGE_EXTS.contains(&ext.as_str()) {
        return Ok(Stored::Rejected {
            message: format!("Bestandstype .{ext} wordt niet ondersteund."),
        });
    }
    // Every way in (a pasted image, the AI's, a picked file) gets the same limit (review 1.0 M13,
    // 03 m3).
    if bytes.len() as u64 > MAX_IMAGE_BYTES {
        return Ok(Stored::Rejected {
            message: too_large_message(&format!("{name}.{ext}")),
        });
    }
    let dir = images_dir(id)?;
    storage.ensure_dir(&dir)?;
    let existing: Vec<String> = storage
        .list_dir(&dir, false)?
        .into_iter()
        .filter(|f| stem_of(f).eq_ignore_ascii_case(&name))
        .collect();
    if !existing.is_empty() && !overwrite {
        return Ok(Stored::Exists { name });
    }
    // The new file first, then the others of the same name (another extension or case): a failed
    // write keeps the old image (review 1.0 m10, 03 m5).
    let file = format!("{name}.{ext}");
    storage.write_bytes(&dir.join(&file)?, bytes, Expect::Any)?;
    if !existing.is_empty() {
        let now = storage.list_dir(&dir, false)?;
        let listed_as_written = now.contains(&file);
        for f in now
            .iter()
            .filter(|f| stem_of(f).eq_ignore_ascii_case(&name))
        {
            // On a case-insensitive file system the new file can keep an old name's case
            // (`Foto.png` for `foto.png`): that entry is the new image.
            let is_new = f == &file || (!listed_as_written && f.eq_ignore_ascii_case(&file));
            if !is_new {
                storage.delete(&dir.join(f)?)?;
            }
        }
    }
    Ok(Stored::Saved {
        file: format!("images/{file}"),
        name,
    })
}

/// Imports a file the teacher picked (review 6b n10: read here, not in the shell, and only when
/// it is at most [`MAX_IMAGE_BYTES`]). The extension comes from the picked file's name.
pub fn import_file(
    storage: &Storage,
    id: &str,
    path: &Path,
    raw_name: &str,
    overwrite: bool,
) -> Result<Stored> {
    let Some(file_name) = path.file_name().and_then(|n| n.to_str()) else {
        // Review 6a n7: was "Bestandstype . wordt niet ondersteund."
        return Ok(Stored::Rejected {
            message: "De bestandsnaam bevat tekens die Maatwerk niet kan lezen. Geef het \
                      bestand een andere naam en kies het opnieuw."
                .into(),
        });
    };
    let ext = extension_of(file_name);
    if !IMAGE_EXTS.contains(&ext.as_str()) {
        return Ok(Stored::Rejected {
            message: format!("Bestandstype .{ext} wordt niet ondersteund."),
        });
    }
    let io = |e| Error::io(file_name, e);
    let rejected = || {
        Ok(Stored::Rejected {
            message: too_large_message(file_name),
        })
    };
    let size = std::fs::metadata(path).map_err(io)?.len();
    if size > MAX_IMAGE_BYTES {
        return rejected();
    }
    // Capped as well: the file may grow between the size check and the read.
    let bytes = match crate::storage::atomic::read_capped(path, MAX_IMAGE_BYTES) {
        Ok(bytes) => bytes,
        Err(e) if crate::storage::atomic::is_too_large(&e) => return rejected(),
        Err(e) => return Err(io(e)),
    };
    store(storage, id, raw_name, &ext, &bytes, overwrite)
}

fn too_large_message(file_name: &str) -> String {
    format!(
        "{file_name} is groter dan {} MB. Verklein de afbeelding en probeer het opnieuw.",
        MAX_IMAGE_BYTES / (1024 * 1024)
    )
}

/// Every `opdrachten/<id>/opdracht.json` that parses and is not `null` (`readAllJson('opdrachten')`
/// for the C14 layout). Folders without one, or with an unparsable one, are skipped.
pub(crate) fn read_all(storage: &Storage) -> Result<Vec<serde_json::Value>> {
    Ok(read_all_with_ids(storage)?
        .into_iter()
        .map(|(_, v)| v)
        .collect())
}

/// [`read_all`] with each folder's id (the rights filter by folder, step 55a.3).
pub fn read_all_with_ids(storage: &Storage) -> Result<Vec<(String, serde_json::Value)>> {
    let mut out = Vec::new();
    for id in storage.list_dir(&RelPath::parse("opdrachten")?, true)? {
        if check_opdracht_id(&id).is_err() {
            continue;
        }
        let rel = folder(&id)?.join("opdracht.json")?;
        if let Ok(Some(v)) = storage.read_json(&rel)
            && !v.is_null()
        {
            out.push((id, v));
        }
    }
    Ok(out)
}

/// Copies an opdracht folder (`opdracht:copyImages` grown to C14): its `.typ` files and images,
/// not `opdracht.json` (the caller writes the copy's own). No paths need rewriting: images are
/// relative to the folder. Other folders inside are skipped.
pub fn copy(storage: &Storage, from_id: &str, to_id: &str) -> Result<()> {
    for (from, to) in [
        (folder(from_id)?, folder(to_id)?),
        (images_dir(from_id)?, images_dir(to_id)?),
    ] {
        for f in storage.list_dir(&from, false)? {
            if f == "opdracht.json" {
                continue;
            }
            if let Some(bytes) = storage.read_bytes(&from.join(&f)?)? {
                storage.write_bytes(&to.join(&f)?, &bytes, Expect::Any)?;
            }
        }
    }
    crate::typst_svc::create_opdracht_folder(storage, to_id)
}

/// Deletes an opdracht folder with everything in it (`opdracht:deleteImages` grown to C14).
/// Returns the folder if it is still there: OneDrive keeps an emptied folder locked while it
/// syncs, so the caller retries it in the background with [`remove_dir_later`]. Unknown folders
/// inside are left alone.
pub fn delete_all(storage: &Storage, id: &str) -> Result<Option<RelPath>> {
    let dir = folder(id)?;
    for sub in [images_dir(id)?, dir.clone()] {
        for f in storage.list_dir(&sub, false)? {
            delete_retrying(storage, &sub.join(&f)?)?;
        }
    }
    let _ = storage.remove_empty_dir(&images_dir(id)?);
    match storage.remove_empty_dir(&dir) {
        Ok(_) => Ok(None),
        Err(_) => Ok(Some(dir)),
    }
}

/// `rmSync(..., { maxRetries: 5 })`: OneDrive can hold a file for a moment (review 6a m3).
fn delete_retrying(storage: &Storage, rel: &RelPath) -> Result<()> {
    let mut attempt = 0;
    loop {
        match storage.delete(rel) {
            Err(Error::Io { .. }) if attempt < 5 => {
                attempt += 1;
                std::thread::sleep(Duration::from_millis(100 * attempt));
            }
            other => return other,
        }
    }
}

/// Retries removing the emptied folder every 5 s, up to 24 times (~2 minutes,
/// `removeDirLater`). Blocks: run it on its own thread. Whatever is left is removed at the next
/// start by [`remove_empty_dirs`].
pub fn remove_dir_later(storage: &Storage, dir: &RelPath) {
    remove_dir_retrying(storage, dir, 24, Duration::from_secs(5));
}

fn remove_dir_retrying(storage: &Storage, dir: &RelPath, attempts: u32, interval: Duration) {
    for attempt in 1..=attempts {
        if let Ok(images) = dir.join("images") {
            let _ = storage.remove_empty_dir(&images);
        }
        match storage.remove_empty_dir(dir) {
            Ok(_) => return,
            Err(e) if attempt == attempts => {
                tracing::warn!("could not remove {}: {e}", dir.as_str());
            }
            Err(_) => std::thread::sleep(interval),
        }
    }
}

/// Removes opdracht folders that are empty, or hold only an empty `images/` (left by a delete
/// that OneDrive held up; `removeEmptyImageDirs`, at start). Only empty ones: a folder with files
/// may belong to a colleague's opdracht whose JSON has not synced yet.
pub fn remove_empty_dirs(storage: &Storage) -> Result<()> {
    let root = RelPath::parse("opdrachten")?;
    let is_empty = |dir: &RelPath| -> Result<bool> {
        Ok(storage.list_dir(dir, false)?.is_empty() && storage.list_dir(dir, true)?.is_empty())
    };
    for name in storage.list_dir(&root, true)? {
        let dir = root.join(&name)?;
        let images = dir.join("images")?;
        if is_empty(&images)? {
            let _ = storage.remove_empty_dir(&images);
        }
        if is_empty(&dir)? {
            let _ = storage.remove_empty_dir(&dir);
        }
    }
    Ok(())
}

/// [`thumbnail_data_url`], remembered by the bytes' hash.
fn cached_thumbnail(bytes: &[u8]) -> Option<String> {
    let key = crate::storage::hash_hex(bytes);
    if let Some(hit) = THUMB_CACHE
        .lock()
        .unwrap_or_else(|p| p.into_inner())
        .as_ref()
        .and_then(|c| c.get(&key))
    {
        return hit.clone();
    }
    let thumb = thumbnail_data_url(bytes);
    let mut cache = THUMB_CACHE.lock().unwrap_or_else(|p| p.into_inner());
    let cache = cache.get_or_insert_with(HashMap::new);
    if cache.len() >= THUMB_CACHE_SIZE {
        cache.clear();
    }
    cache.insert(key, thumb.clone());
    thumb
}

/// A 48 px high PNG data URL of an image, or `None` if it does not decode or exceeds the
/// decode limits (review 6a m4).
pub(crate) fn thumbnail_data_url(bytes: &[u8]) -> Option<String> {
    #[cfg(test)]
    THUMB_DECODES.set(THUMB_DECODES.get() + 1);
    let mut limits = Limits::default();
    limits.max_image_width = Some(MAX_DIMENSION);
    limits.max_image_height = Some(MAX_DIMENSION);
    limits.max_alloc = Some(MAX_DECODE_ALLOC);
    let mut reader = ImageReader::new(Cursor::new(bytes))
        .with_guessed_format()
        .ok()?;
    reader.limits(limits);
    let img = reader.decode().ok()?;
    let (w, h) = (img.width(), img.height());
    if w == 0 || h == 0 {
        return None;
    }
    let width = ((u64::from(w) * u64::from(THUMB_HEIGHT) + u64::from(h) / 2) / u64::from(h))
        .clamp(1, u64::from(MAX_THUMB_WIDTH)) as u32;
    let thumb = img.resize_exact(width, THUMB_HEIGHT, FilterType::Triangle);
    let mut png = Vec::new();
    thumb
        .write_to(&mut Cursor::new(&mut png), ImageFormat::Png)
        .ok()?;
    let b64 = base64::engine::general_purpose::STANDARD.encode(png);
    Some(format!("data:image/png;base64,{b64}"))
}

/// RGBA pixels (the clipboard) as base64 PNG (`clipboard.readImage().toPNG()`).
pub fn rgba_to_png_base64(rgba: &[u8], width: u32, height: u32) -> Option<String> {
    let img = image::RgbaImage::from_raw(width, height, rgba.to_vec())?;
    if width == 0 || height == 0 {
        return None;
    }
    let mut png = Vec::new();
    img.write_to(&mut Cursor::new(&mut png), ImageFormat::Png)
        .ok()?;
    Some(base64::engine::general_purpose::STANDARD.encode(png))
}

/// An approximation of `a.localeCompare(b, 'nl')` (ICU root collation) for file names:
/// punctuation before digits before letters, letters without accents and case first, then
/// accents, then lower case before upper case.
pub fn nl_compare(a: &str, b: &str) -> Ordering {
    fn primary(s: &str) -> Vec<(u8, char)> {
        s.nfd()
            .filter(|&c| !is_combining_mark(c))
            .map(|c| {
                let class = if c.is_alphabetic() {
                    2
                } else if c.is_numeric() {
                    1
                } else {
                    0
                };
                (class, c.to_lowercase().next().unwrap_or(c))
            })
            .collect()
    }
    fn secondary(s: &str) -> Vec<char> {
        s.nfd().filter(|&c| is_combining_mark(c)).collect()
    }
    fn tertiary(s: &str) -> Vec<bool> {
        s.chars().map(char::is_uppercase).collect()
    }
    primary(a)
        .cmp(&primary(b))
        .then_with(|| secondary(a).cmp(&secondary(b)))
        .then_with(|| tertiary(a).cmp(&tertiary(b)))
        .then_with(|| a.cmp(b))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn storage() -> (tempfile::TempDir, Storage) {
        let tmp = tempfile::tempdir().unwrap();
        let locks = tmp.path().join("locks");
        let storage = Storage::create_with_lock_dir(tmp.path().join("data"), &locks).unwrap();
        (tmp, storage)
    }

    fn png(w: u32, h: u32) -> Vec<u8> {
        let img = image::RgbaImage::from_pixel(w, h, image::Rgba([200, 30, 30, 255]));
        let mut out = Vec::new();
        img.write_to(&mut Cursor::new(&mut out), ImageFormat::Png)
            .unwrap();
        out
    }

    #[test]
    fn names_are_cleaned_as_the_reference_does() {
        assert_eq!(clean_image_name("Remweg auto!"), "Remweg-auto");
        assert_eq!(clean_image_name("  café élève "), "cafe-eleve");
        assert_eq!(clean_image_name("a/b\\c..d"), "a-b-c-d");
        assert_eq!(clean_image_name("--x__y--"), "x__y");
        assert_eq!(clean_image_name("!!!"), "");
        assert_eq!(clean_image_name(&"x".repeat(80)).len(), 60);
        // Not a U+0300-U+036F mark: becomes `-` (the reference's regex range).
        assert_eq!(clean_image_name("a\u{20d7}b"), "a-b");
    }

    #[test]
    fn ids_match_word_characters_and_dashes() {
        assert!(check_opdracht_id("opdracht_1756713600200").is_ok());
        assert!(check_opdracht_id("a-b").is_ok());
        for bad in ["", "..", "a/b", "a b", "é"] {
            let err = check_opdracht_id(bad).unwrap_err();
            assert_eq!(
                err.to_string(),
                "invalid argument: Ongeldige opdracht.",
                "{bad}"
            );
        }
    }

    /// Review 1.0 M13 (03 m3): a pasted or AI image over the limit is refused by `store` itself.
    #[test]
    fn store_refuses_an_image_over_the_limit() {
        let (_tmp, s) = storage();
        let big = vec![0u8; MAX_IMAGE_BYTES as usize + 1];
        match store(&s, "op_1", "groot", "png", &big, false).unwrap() {
            Stored::Rejected { message } => {
                assert!(
                    message.starts_with("groot.png is groter dan 25 MB"),
                    "{message}"
                );
            }
            other => panic!("expected a refusal, got {other:?}"),
        }
        assert!(list(&s, "op_1").unwrap().is_empty());
        let exact = vec![0u8; MAX_IMAGE_BYTES as usize];
        assert!(matches!(
            store(&s, "op_1", "net", "png", &exact, false).unwrap(),
            Stored::Saved { .. }
        ));
    }

    #[test]
    fn store_list_overwrite_copy_delete() {
        let (_tmp, s) = storage();
        let saved = store(&s, "op_1", "Remweg auto!", "PNG", &png(96, 48), false).unwrap();
        assert_eq!(
            saved,
            Stored::Saved {
                file: "images/Remweg-auto.png".into(),
                name: "Remweg-auto".into()
            }
        );
        // Same name, other extension and case: exists unless overwrite.
        assert_eq!(
            store(&s, "op_1", "remweg auto", "svg", b"<svg/>", false).unwrap(),
            Stored::Exists {
                name: "remweg-auto".into()
            }
        );
        store(&s, "op_1", "remweg auto", "svg", b"<svg/>", true).unwrap();
        store(&s, "op_1", "b", "jpg", b"not a jpeg", false).unwrap();
        let images = list(&s, "op_1").unwrap();
        let names: Vec<&str> = images.iter().map(|i| i.file.as_str()).collect();
        assert_eq!(names, ["images/b.jpg", "images/remweg-auto.svg"]);
        assert_eq!(images[0].thumb, None, "undecodable");
        assert_eq!(images[1].thumb, None, "SVG");

        // C14: the folder is copied, Typst files too, but not opdracht.json.
        let typ = RelPath::parse("opdrachten/op_1/opdracht.typ").unwrap();
        s.write_text(&typ, "// eigen", Expect::Any).unwrap();
        let json = RelPath::parse("opdrachten/op_1/opdracht.json").unwrap();
        s.write_json(&json, &serde_json::json!({"id": "op_1"}), Expect::Any)
            .unwrap();
        copy(&s, "op_1", "op_2").unwrap();
        assert_eq!(list(&s, "op_2").unwrap().len(), 2);
        let root = s.data_dir().root();
        assert_eq!(
            std::fs::read_to_string(root.join("opdrachten/op_2/opdracht.typ")).unwrap(),
            "// eigen"
        );
        assert!(root.join("opdrachten/op_2/main.typ").is_file());
        assert!(!root.join("opdrachten/op_2/opdracht.json").exists());
        let all = read_all(&s).unwrap();
        assert_eq!(
            all,
            [serde_json::json!({"id": "op_1"})].map(|mut v| {
                crate::integrity::stamp(&mut v);
                v
            })
        );
        assert_eq!(delete_all(&s, "op_1").unwrap(), None);
        assert!(list(&s, "op_1").unwrap().is_empty());
        assert!(!root.join("opdrachten/op_1").exists());
        // Missing source and missing folder are fine.
        copy(&s, "nope", "op_3").unwrap();
        assert_eq!(delete_all(&s, "nope").unwrap(), None);
    }

    /// Review 1.0 m10 (03 m5): the new image is written before the old one goes, so a failed
    /// write keeps the old image.
    #[test]
    fn a_failed_overwrite_keeps_the_old_image() {
        let (_tmp, s) = storage();
        store(&s, "op_1", "foto", "jpg", b"oud", false).unwrap();
        // A folder where the new file would go: its write fails.
        let root = s.data_dir().root().to_path_buf();
        std::fs::create_dir_all(root.join("opdrachten/op_1/images/foto.png")).unwrap();
        assert!(store(&s, "op_1", "foto", "png", &png(4, 4), true).is_err());
        assert_eq!(
            std::fs::read(root.join("opdrachten/op_1/images/foto.jpg")).unwrap(),
            b"oud"
        );
    }

    /// An overwrite that differs only in case leaves one file, the new bytes (both on a
    /// case-insensitive and a case-sensitive file system).
    #[test]
    fn an_overwrite_in_another_case_leaves_one_file() {
        let (_tmp, s) = storage();
        store(&s, "op_1", "Foto", "png", b"oud", false).unwrap();
        let saved = store(&s, "op_1", "foto", "png", b"nieuw", true).unwrap();
        assert_eq!(
            saved,
            Stored::Saved {
                file: "images/foto.png".into(),
                name: "foto".into()
            }
        );
        let dir = images_dir("op_1").unwrap();
        let files = s.list_dir(&dir, false).unwrap();
        assert_eq!(files.len(), 1, "{files:?}");
        let rel = dir.join(&files[0]).unwrap();
        assert_eq!(s.read_bytes(&rel).unwrap().unwrap(), b"nieuw");
    }

    #[test]
    fn store_rejects_names_and_types_before_the_id() {
        let (_tmp, s) = storage();
        let rejected = |message: &str| Stored::Rejected {
            message: message.into(),
        };
        assert_eq!(
            store(&s, "../x", "!!", "png", b"", false).unwrap(),
            rejected("Geef de afbeelding een naam.")
        );
        assert_eq!(
            store(&s, "../x", "a", "BMP", b"", false).unwrap(),
            rejected("Bestandstype .bmp wordt niet ondersteund.")
        );
        assert!(store(&s, "../x", "a", "png", b"", false).is_err());
        assert!(list(&s, "../x").is_err());
        assert!(copy(&s, "a", "b/c").is_err());
        assert!(delete_all(&s, "").is_err());
    }

    #[test]
    fn thumbnails_are_48_px_high_pngs() {
        let url = thumbnail_data_url(&png(200, 100)).unwrap();
        let b64 = url.strip_prefix("data:image/png;base64,").unwrap();
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(b64)
            .unwrap();
        let thumb = image::load_from_memory(&bytes).unwrap();
        assert_eq!((thumb.width(), thumb.height()), (96, 48));
        // Small images are scaled up, as nativeImage.resize does.
        let url = thumbnail_data_url(&png(10, 4)).unwrap();
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(url.split_once(',').unwrap().1)
            .unwrap();
        let thumb = image::load_from_memory(&bytes).unwrap();
        assert_eq!((thumb.width(), thumb.height()), (120, 48));
    }

    /// Review 6b n10: the picked file is read in the core, with a size cap checked before reading.
    #[test]
    fn import_file_caps_the_size_and_reads_the_picked_file() {
        let (tmp, s) = storage();
        let pic = tmp.path().join("foto.png");
        std::fs::write(&pic, png(4, 4)).unwrap();
        let stored = import_file(&s, "op-1", &pic, "foto", false).unwrap();
        assert!(matches!(stored, Stored::Saved { .. }), "{stored:?}");
        let big = tmp.path().join("groot.png");
        let f = std::fs::File::create(&big).unwrap();
        f.set_len(MAX_IMAGE_BYTES + 1).unwrap();
        drop(f);
        match import_file(&s, "op-1", &big, "groot", false).unwrap() {
            Stored::Rejected { message } => assert!(message.contains("25 MB"), "{message}"),
            other => panic!("{other:?}"),
        }
        // Not stored: the folder has only the first image.
        assert_eq!(list(&s, "op-1").unwrap().len(), 1);
    }

    /// Review 6a n7: a name that is not valid Unicode gets its own message.
    #[cfg(unix)]
    #[test]
    fn import_file_names_a_file_name_it_cannot_read() {
        use std::os::unix::ffi::OsStrExt;
        let (tmp, s) = storage();
        let pic = tmp
            .path()
            .join(std::ffi::OsStr::from_bytes(b"f\xffoto.png"));
        match std::fs::write(&pic, png(4, 4)) {
            Ok(()) => {}
            // APFS refuses names that are not UTF-8 (EILSEQ), so such a file cannot exist on
            // macOS; Linux keeps the test (CI run 46129697015).
            Err(e) if cfg!(target_os = "macos") => {
                eprintln!("skipped: the file system refuses the name ({e})");
                return;
            }
            Err(e) => panic!("{e}"),
        }
        match import_file(&s, "op-1", &pic, "foto", false).unwrap() {
            Stored::Rejected { message } => assert!(message.contains("bestandsnaam"), "{message}"),
            other => panic!("{other:?}"),
        }
    }

    /// Review 6a m4: decode limits. A header claiming a huge image is refused without
    /// allocating it; a normal one still gives a thumbnail.
    #[test]
    fn thumbnails_refuse_images_over_the_decode_limits() {
        // A valid PNG, small on disk, wider than MAX_DIMENSION.
        let wide = png(MAX_DIMENSION + 1, 1);
        assert!(wide.len() < 100_000);
        assert!(
            image::load_from_memory(&wide).is_ok(),
            "decodes without limits"
        );
        assert_eq!(thumbnail_data_url(&wide), None);
        assert!(thumbnail_data_url(&png(20, 10)).is_some());
    }

    /// Review 1.0 n10: a very wide image gets a thumbnail of bounded width.
    #[test]
    fn review_1_0_n10_a_very_wide_image_gets_a_bounded_thumbnail() {
        let url = thumbnail_data_url(&png(MAX_DIMENSION, 1)).unwrap();
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(url.split_once(',').unwrap().1)
            .unwrap();
        let thumb = image::load_from_memory(&bytes).unwrap();
        assert_eq!((thumb.width(), thumb.height()), (MAX_THUMB_WIDTH, 48));
    }

    /// Review 6a m4: listing again does not decode again (cached by content).
    #[test]
    fn listed_thumbnails_are_cached_by_content() {
        let (_tmp, s) = storage();
        store(&s, "op-1", "a", "png", &png(30, 10), false).unwrap();
        let first = list(&s, "op-1").unwrap();
        let decodes = THUMB_DECODES.get();
        let again = list(&s, "op-1").unwrap();
        assert_eq!(first, again);
        assert_eq!(THUMB_DECODES.get(), decodes, "no new decode");
    }

    #[test]
    fn clipboard_pixels_become_a_png() {
        let b64 = rgba_to_png_base64(&[0, 0, 0, 255, 255, 255, 255, 255], 2, 1).unwrap();
        let bytes = base64::engine::general_purpose::STANDARD
            .decode(b64)
            .unwrap();
        assert_eq!(&bytes[..4], b"\x89PNG");
        assert!(rgba_to_png_base64(&[0; 3], 2, 1).is_none(), "wrong length");
    }

    #[test]
    fn remove_empty_dirs_keeps_folders_with_files() {
        let (_tmp, mut s) = storage();
        s.seed_initial_data().unwrap();
        s.ensure_dir(&RelPath::parse("opdrachten/leeg/images").unwrap())
            .unwrap();
        store(&s, "vol", "a", "png", &png(2, 2), false).unwrap();
        remove_empty_dirs(&s).unwrap();
        let root = s.data_dir().root().join("opdrachten");
        assert!(!root.join("leeg").exists());
        assert!(root.join("vol/images/a.png").exists());
    }

    #[test]
    fn remove_dir_later_gives_up_after_the_attempts() {
        let (_tmp, s) = storage();
        store(&s, "vol", "a", "png", &png(2, 2), false).unwrap();
        let dir = RelPath::parse("opdrachten/vol").unwrap();
        remove_dir_retrying(&s, &dir, 2, Duration::from_millis(1));
        assert!(
            s.data_dir()
                .root()
                .join("opdrachten/vol/images/a.png")
                .exists()
        );
    }

    #[test]
    fn sorting_follows_dutch_collation() {
        let mut names = vec![
            "b.png", "B.png", "a10.png", "a2.png", "É.png", "e.png", "_x.png", "1.png",
        ];
        names.sort_by(|a, b| nl_compare(a, b));
        assert_eq!(
            names,
            [
                "_x.png", "1.png", "a10.png", "a2.png", "b.png", "B.png", "e.png", "É.png"
            ]
        );
    }
}
