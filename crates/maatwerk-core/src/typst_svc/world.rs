// SPDX-License-Identifier: AGPL-3.0-or-later

//! The sandboxed Typst `World` (ADR-0002 section 5). It sees three kinds of files:
//!
//! - **virtual files** held in memory (entry point, embedded templates, the data JSON);
//! - **mounts**: a virtual folder backed by a real folder, read through a path guard (lexical
//!   check with [`RelPath`], then canonicalise and prefix-check, so links cannot escape);
//! - **packages**: only the embedded ones (`assets`); nothing is downloaded.
//!
//! Anything else does not exist for Typst. Nothing is written to disk.
//!
//! A World is usually built per compile. The editor (Step 8a) keeps one alive across compiles:
//! [`MaatwerkWorld::set_file`] replaces an in-memory file (incremental reparse), and
//! [`MaatwerkWorld::reset`] re-checks the files read from disk before the next compile.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};
use std::time::SystemTime;

use time::{OffsetDateTime, UtcOffset};
use typst::diag::{FileError, FileResult, PackageError};
use typst::ecow::EcoString;
use typst::foundations::{Bytes, Datetime, Dict, Duration};
use typst::syntax::package::PackageSpec;
use typst::syntax::{FileId, RootedPath, Source, VirtualPath, VirtualRoot};
use typst::text::{Font, FontBook};
use typst::utils::LazyHash;
use typst::{Library, LibraryExt, World};

use super::fonts::FontStore;
use crate::assets;
use crate::paths::RelPath;

/// Virtual folder for files the service provides (templates, data). Hidden in diagnostics.
pub(crate) const INTERNAL_DIR: &str = "__maatwerk";

/// A virtual folder backed by a real one, e.g. `/data/fotos` -> `<data dir>/fotos`. Built by the per-kind constructors ([`TypstProject`],
/// `rapport_world`), never by callers (review 5a n6).
///
/// [`TypstProject`]: super::TypstProject
#[derive(Debug, Clone)]
pub(crate) struct Mount {
    prefix: Vec<String>,
    dir: PathBuf,
    /// The canonical `dir` must lie inside this folder (the data dir), or the mount is empty
    /// (review 5a n2: `fotos` itself could be a junction).
    within: Option<PathBuf>,
}

impl Mount {
    /// `prefix` is a rooted virtual path such as `/data/fotos`; `/` mounts a whole folder.
    pub(crate) fn dir(prefix: &str, dir: impl Into<PathBuf>) -> Mount {
        Mount {
            prefix: split_virtual(prefix),
            dir: dir.into(),
            within: None,
        }
    }

    /// Restricts the mount to folders inside `root`.
    pub(crate) fn within(mut self, root: &Path) -> Mount {
        self.within = Some(root.to_path_buf());
        self
    }

    /// The canonical folder behind the mount, if it exists and lies inside `within`.
    fn resolve(&self) -> Option<PathBuf> {
        let real = self.dir.canonicalize().ok()?;
        match &self.within {
            Some(root) if !real.starts_with(root.canonicalize().ok()?) => None,
            _ => Some(real),
        }
    }
}

/// What one compile can see. Built per compile; cheap.
pub(crate) struct WorldSpec {
    /// Rooted virtual path of the entry file, e.g. `/__maatwerk/main.typ`.
    pub main: String,
    /// In-memory files by rooted virtual path; they shadow mounts.
    pub files: Vec<(String, Bytes)>,
    pub mounts: Vec<Mount>,
    /// `sys.inputs` (opdracht runtime data).
    pub inputs: Option<Dict>,
    /// The clock behind `datetime.today()`.
    pub now: OffsetDateTime,
}

pub struct MaatwerkWorld {
    library: LazyHash<Library>,
    fonts: Arc<FontStore>,
    main: FileId,
    files: HashMap<String, Bytes>,
    /// Editor buffers ([`MaatwerkWorld::set_file`]); they shadow `files` and the mounts.
    overlay: HashMap<String, Bytes>,
    mounts: Vec<(Mount, Option<PathBuf>)>,
    now: OffsetDateTime,
    slots: Mutex<HashMap<FileId, FileSlot>>,
}

/// A file Typst asked for: its bytes, its parsed source once asked for, and where it came from.
struct FileSlot {
    origin: Origin,
    bytes: FileResult<Bytes>,
    source: Option<FileResult<Source>>,
}

/// Where a file's bytes came from, for [`MaatwerkWorld::reset`].
enum Origin {
    /// In memory or an embedded package: changes only through [`MaatwerkWorld::set_file`].
    Fixed,
    /// A mounted file; changed on disk when the fingerprint differs.
    Disk(PathBuf, Fingerprint),
    /// Not found or unreadable on disk: looked up again after a reset.
    Missing,
}

/// Modification time and length: enough to notice a file replaced on disk without reading it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Fingerprint(Option<SystemTime>, u64);

impl Fingerprint {
    fn of(path: &Path) -> Option<Fingerprint> {
        let meta = std::fs::metadata(path).ok()?;
        Some(Fingerprint(meta.modified().ok(), meta.len()))
    }
}

impl MaatwerkWorld {
    pub(crate) fn new(fonts: Arc<FontStore>, spec: WorldSpec) -> MaatwerkWorld {
        let mut builder = Library::builder();
        if let Some(inputs) = spec.inputs {
            builder = builder.with_inputs(inputs);
        }
        let files = spec
            .files
            .into_iter()
            .map(|(path, data)| (virtual_key(&path), data))
            .collect();
        // Canonicalised once; a missing folder simply has no files.
        let mounts = spec
            .mounts
            .into_iter()
            .map(|m| {
                let real = m.resolve();
                (m, real)
            })
            .collect();
        MaatwerkWorld {
            library: LazyHash::new(builder.build()),
            fonts,
            main: project_id(&spec.main),
            files,
            overlay: HashMap::new(),
            mounts,
            now: spec.now,
            slots: Mutex::new(HashMap::new()),
        }
    }

    /// The clock behind `datetime.today()` and the PDF creation date.
    pub fn now(&self) -> OffsetDateTime {
        self.now
    }

    pub(crate) fn set_now(&mut self, now: OffsetDateTime) {
        self.now = now;
    }

    /// Serves `path` (rooted virtual path) from memory from now on, shadowing a mount. A source
    /// Typst already parsed is updated in place: `Source::replace` reparses incrementally and
    /// keeps the spans of the unchanged parts. Returns whether the text changed.
    pub(crate) fn set_file(&mut self, path: &str, data: Bytes) -> bool {
        let key = virtual_key(path);
        if self.overlay.get(&key) == Some(&data) {
            return false;
        }
        let id = project_id(&format!("/{key}"));
        if let Some(slot) = self.slots_mut().get_mut(&id) {
            slot.source = match (slot.source.take(), decode_utf8(&data)) {
                (Some(Ok(mut source)), Ok(text)) => {
                    source.replace(text);
                    Some(Ok(source))
                }
                _ => None,
            };
            slot.origin = Origin::Fixed;
            slot.bytes = Ok(data.clone());
        }
        self.overlay.insert(key, data);
        true
    }

    /// The buffer [`MaatwerkWorld::set_file`] put at `path`, if any.
    pub(crate) fn buffer(&self, path: &str) -> Option<Bytes> {
        self.overlay.get(&virtual_key(path)).cloned()
    }

    /// Serves `path` from its own source again (the embedded file or the disk), dropping the
    /// buffer [`MaatwerkWorld::set_file`] put there. Returns whether there was one.
    pub(crate) fn unset_file(&mut self, path: &str) -> bool {
        let key = virtual_key(path);
        if self.overlay.remove(&key).is_none() {
            return false;
        }
        let id = project_id(&format!("/{key}"));
        self.slots_mut().remove(&id);
        true
    }

    /// Before the next compile of a long-lived World: mount folders are resolved again (a folder
    /// created since, such as a first image folder, becomes visible), files that changed on disk
    /// and files that were missing are read again on their next use. Unchanged files keep their
    /// bytes and sources, so Typst's caches stay valid for them.
    pub(crate) fn reset(&mut self) {
        // The old folders of mounts that now resolve elsewhere (or not at all): only their
        // files are dropped, the other mounts keep theirs (review 8a n5). A mount that did not
        // resolve before had only missing files, which are dropped anyway.
        let mut moved: Vec<PathBuf> = Vec::new();
        for (mount, real) in &mut self.mounts {
            let resolved = mount.resolve();
            if resolved != *real {
                moved.extend(real.take());
            }
            *real = resolved;
        }
        self.slots_mut().retain(|_, slot| match &slot.origin {
            Origin::Fixed => true,
            Origin::Missing => false,
            Origin::Disk(path, _) if moved.iter().any(|old| path.starts_with(old)) => false,
            Origin::Disk(path, print) => Fingerprint::of(path) == Some(*print),
        });
    }

    /// Drops every file read from disk, so the next compile reads it again.
    pub(crate) fn forget_disk_files(&mut self) {
        self.slots_mut()
            .retain(|_, slot| matches!(slot.origin, Origin::Fixed));
    }

    /// The number of files the World holds (tests: a long session must not grow).
    #[cfg(test)]
    pub(crate) fn cached_files(&mut self) -> usize {
        self.slots_mut().len()
    }

    fn slots_mut(&mut self) -> &mut HashMap<FileId, FileSlot> {
        self.slots.get_mut().unwrap_or_else(|e| e.into_inner())
    }

    /// How a file is named in diagnostics: package files as `@preview/x:1.0.0/src/a.typ`,
    /// own files relative to the root, internal files by their name only.
    pub fn display_path(&self, id: FileId) -> String {
        let parts = vpath_parts(id.vpath()).unwrap_or_default().join("/");
        match package_of(id) {
            Some(spec) => format!("{spec}/{parts}"),
            None => parts
                .strip_prefix(&format!("{INTERNAL_DIR}/"))
                .map(str::to_owned)
                .unwrap_or(parts),
        }
    }

    fn load(&self, id: FileId) -> FileSlot {
        let (origin, bytes) = match self.read(id) {
            Ok((data, Some((path, print)))) => (Origin::Disk(path, print), Ok(data)),
            Ok((data, None)) => (Origin::Fixed, Ok(data)),
            Err(e) if package_of(id).is_some() => (Origin::Fixed, Err(e)),
            Err(e) => (Origin::Missing, Err(e)),
        };
        FileSlot {
            origin,
            bytes,
            source: None,
        }
    }

    /// The bytes of `id` and, for a file on disk, its real path and fingerprint.
    fn read(&self, id: FileId) -> FileResult<(Bytes, Option<(PathBuf, Fingerprint)>)> {
        let parts = vpath_parts(id.vpath()).ok_or(FileError::AccessDenied)?;
        // The virtual path with `/`, never a machine path (T14).
        let shown = || PathBuf::from(format!("/{}", parts.join("/")));
        if let Some(spec) = package_of(id) {
            return load_package(spec, &parts, shown()).map(|data| (data, None));
        }
        let key = parts.join("/");
        if let Some(data) = self.overlay.get(&key).or_else(|| self.files.get(&key)) {
            return Ok((data.clone(), None));
        }
        for (mount, real) in &self.mounts {
            let n = mount.prefix.len();
            if parts.len() <= n || parts[..n] != mount.prefix[..] {
                continue;
            }
            let rest = &parts[n..];
            let Some(root) = real else {
                return Err(FileError::NotFound(shown()));
            };
            return load_mounted(root, rest, &shown())
                .map(|(data, real, print)| (data, Some((real, print))));
        }
        Err(FileError::NotFound(shown()))
    }
}

/// Reads `<root>/<rest>` if it really lies inside `root` (`root` is canonical). Also returns the
/// real path and its fingerprint, taken before the read (a write during the read then shows as
/// a change at the next reset).
fn load_mounted(
    root: &Path,
    rest: &[String],
    shown: &Path,
) -> FileResult<(Bytes, PathBuf, Fingerprint)> {
    let rel = RelPath::parse(&rest.join("/")).map_err(|_| FileError::AccessDenied)?;
    let mut path = root.to_path_buf();
    path.extend(rel.as_str().split('/'));
    let real = match path.canonicalize() {
        Ok(real) => real,
        Err(e) if e.kind() == std::io::ErrorKind::NotFound => {
            match find_ignoring_case(root, rel.as_str().split('/')) {
                Some(found) => found
                    .canonicalize()
                    .map_err(|e| FileError::from_io(e, shown))?,
                None => return Err(FileError::from_io(e, shown)),
            }
        }
        Err(e) => return Err(FileError::from_io(e, shown)),
    };
    if !real.starts_with(root) {
        return Err(FileError::AccessDenied);
    }
    if real.is_dir() {
        return Err(FileError::IsDirectory);
    }
    let print = Fingerprint::of(&real).ok_or_else(|| FileError::NotFound(shown.into()))?;
    // Review 1.0 M13 (03 m3): a planted multi-GB file in an opdracht folder is refused, not read
    // whole on every PC that previews or prints it.
    let cap = crate::storage::atomic::MAX_READ_BYTES;
    if print.1 > cap {
        return Err(too_large(shown, cap));
    }
    let data = crate::storage::atomic::read_capped(&real, cap).map_err(|e| {
        if crate::storage::atomic::is_too_large(&e) {
            too_large(shown, cap)
        } else {
            FileError::from_io(e, shown)
        }
    })?;
    Ok((Bytes::new(data), real, print))
}

fn too_large(shown: &Path, cap: u64) -> FileError {
    FileError::Other(Some(EcoString::from(format!(
        "{} is groter dan {} MiB",
        shown.display(),
        cap / (1024 * 1024)
    ))))
}

/// `<root>/<parts>` looked up the way Windows and macOS do: each part by its exact name, else by
/// the one name in its folder that differs only in case. An opdracht written on Windows that
/// says `images/Figuur.png` for `figuur.PNG` then compiles on Linux too (step 16b). Two names
/// that differ only in case (possible on Linux only) are ambiguous: `None`.
pub(crate) fn find_ignoring_case<'a>(
    root: &Path,
    parts: impl IntoIterator<Item = &'a str>,
) -> Option<PathBuf> {
    let mut path = root.to_path_buf();
    for part in parts {
        let names: Vec<_> = std::fs::read_dir(&path)
            .ok()?
            .filter_map(|e| e.ok()?.file_name().into_string().ok())
            .collect();
        let name = if names.iter().any(|n| n == part) {
            part.to_owned()
        } else {
            let lower = part.to_lowercase();
            let mut same = names.into_iter().filter(|n| n.to_lowercase() == lower);
            match (same.next(), same.next()) {
                (Some(only), None) => only,
                _ => return None,
            }
        };
        path.push(name);
    }
    Some(path)
}

fn load_package(spec: &PackageSpec, parts: &[String], shown: PathBuf) -> FileResult<Bytes> {
    let (namespace, name, version) = (
        spec.namespace.as_str(),
        spec.name.as_str(),
        spec.version.to_string(),
    );
    let key = format!("{namespace}/{name}/{version}/{}", parts.join("/"));
    if let Some(data) = assets::package_file(&key) {
        return Ok(Bytes::new(data));
    }
    if !assets::has_package(namespace, name, &version) {
        return Err(FileError::Package(PackageError::NotFound(spec.clone())));
    }
    Err(FileError::NotFound(shown))
}

/// Normal components of a virtual path. `VirtualPath` normalises `.` and `..` and refuses a `..`
/// above the root itself (Typst 0.15); a drive prefix (`C:`) still makes the path invalid
/// instead of being taken as a folder name (review 5a n1).
fn vpath_parts(vpath: &VirtualPath) -> Option<Vec<String>> {
    let parts: Vec<String> = vpath
        .get_without_slash()
        .split('/')
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .collect();
    (!parts.iter().any(|p| p.contains(':'))).then_some(parts)
}

/// The id of an app-made rooted virtual path in the project (`/main.typ`, `/data/fotos/x`).
/// Panics on a path that is not valid, which only a bug can make.
pub(crate) fn project_id(path: &str) -> FileId {
    let vpath = VirtualPath::new(path).unwrap_or_else(|e| panic!("{path}: {e}"));
    RootedPath::new(VirtualRoot::Project, vpath).intern()
}

/// The package `id` lies in, if any.
pub(crate) fn package_of(id: FileId) -> Option<&'static PackageSpec> {
    match id.get().root() {
        VirtualRoot::Project => None,
        VirtualRoot::Package(spec) => Some(spec),
    }
}

/// The key of an in-memory file: the normal components of its virtual path joined by `/`.
fn virtual_key(path: &str) -> String {
    split_virtual(path).join("/")
}

fn split_virtual(path: &str) -> Vec<String> {
    path.split('/')
        .filter(|s| !s.is_empty())
        .map(str::to_owned)
        .collect()
}

/// UTF-8 with an optional BOM, as the Typst CLI accepts it.
fn decode_utf8(data: &[u8]) -> FileResult<&str> {
    let data = data.strip_prefix(b"\xef\xbb\xbf").unwrap_or(data);
    std::str::from_utf8(data).map_err(|_| FileError::InvalidUtf8)
}

impl World for MaatwerkWorld {
    fn library(&self) -> &LazyHash<Library> {
        &self.library
    }

    fn book(&self) -> &LazyHash<FontBook> {
        self.fonts.book()
    }

    fn main(&self) -> FileId {
        self.main
    }

    fn source(&self, id: FileId) -> FileResult<Source> {
        let mut slots = self.slots.lock().unwrap_or_else(|e| e.into_inner());
        let slot = slots.entry(id).or_insert_with(|| self.load(id));
        let bytes = &slot.bytes;
        slot.source
            .get_or_insert_with(|| {
                let data = bytes.as_ref().map_err(Clone::clone)?;
                Ok(Source::new(id, decode_utf8(data)?.to_owned()))
            })
            .clone()
    }

    fn file(&self, id: FileId) -> FileResult<Bytes> {
        let mut slots = self.slots.lock().unwrap_or_else(|e| e.into_inner());
        slots
            .entry(id)
            .or_insert_with(|| self.load(id))
            .bytes
            .clone()
    }

    fn font(&self, index: usize) -> Option<Font> {
        self.fonts.font(index)
    }

    fn today(&self, offset: Option<Duration>) -> Option<Datetime> {
        let now = match offset {
            None => self.now,
            Some(offset) => {
                let seconds = i32::try_from(time::Duration::from(offset).whole_seconds()).ok()?;
                self.now
                    .to_offset(UtcOffset::from_whole_seconds(seconds).ok()?)
            }
        };
        Datetime::from_ymd(now.year(), now.month().into(), now.day())
    }
}

/// Editor help (`typst-ide`, Step 8b): the embedded packages and the project's files for
/// completions.
impl typst_ide::IdeWorld for MaatwerkWorld {
    fn upcast(&self) -> &dyn World {
        self
    }

    fn packages(&self) -> &[(PackageSpec, Option<EcoString>)] {
        static PACKAGES: OnceLock<Vec<(PackageSpec, Option<EcoString>)>> = OnceLock::new();
        PACKAGES.get_or_init(|| {
            assets::packages()
                .into_iter()
                .filter_map(|(ns, name, version)| {
                    let spec = format!("@{ns}/{name}:{version}").parse().ok()?;
                    Some((spec, None))
                })
                .collect()
        })
    }

    fn files(&self) -> Vec<FileId> {
        let mut keys: Vec<String> = self
            .overlay
            .keys()
            .chain(self.files.keys())
            .cloned()
            .collect();
        for (mount, real) in &self.mounts {
            if let Some(root) = real {
                let prefix = mount.prefix.join("/");
                list_files(root, &prefix, 0, &mut keys);
            }
        }
        keys.sort();
        keys.dedup();
        keys.into_iter()
            .filter(|k| k.split('/').next() != Some(INTERNAL_DIR))
            .map(|k| project_id(&format!("/{k}")))
            .collect()
    }
}

/// Files under `dir` as virtual keys below `prefix`, a few levels deep and capped: only for
/// path completions. Symbolic links and hidden entries are skipped.
fn list_files(dir: &Path, prefix: &str, depth: usize, out: &mut Vec<String>) {
    const MAX_DEPTH: usize = 3;
    const MAX_FILES: usize = 500;
    let Ok(entries) = std::fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= MAX_FILES {
            return;
        }
        let Some(name) = entry.file_name().to_str().map(str::to_owned) else {
            continue;
        };
        let Ok(kind) = entry.file_type() else {
            continue;
        };
        if name.starts_with('.') || kind.is_symlink() {
            continue;
        }
        let key = if prefix.is_empty() {
            name
        } else {
            format!("{prefix}/{name}")
        };
        if kind.is_dir() {
            if depth < MAX_DEPTH {
                list_files(&entry.path(), &key, depth + 1, out);
            }
        } else {
            out.push(key);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn world(mounts: Vec<Mount>) -> MaatwerkWorld {
        MaatwerkWorld::new(
            Arc::new(FontStore::new(false)),
            WorldSpec {
                main: "/__maatwerk/main.typ".into(),
                files: vec![("/__maatwerk/main.typ".into(), Bytes::new(b"hi".to_vec()))],
                mounts,
                inputs: None,
                now: OffsetDateTime::UNIX_EPOCH,
            },
        )
    }

    fn id(path: &str) -> FileId {
        project_id(path)
    }

    fn package_id(spec: &PackageSpec, path: &str) -> FileId {
        RootedPath::new(
            VirtualRoot::Package(spec.clone()),
            VirtualPath::new(path).unwrap(),
        )
        .intern()
    }

    #[test]
    fn serves_virtual_files_and_hides_the_internal_folder_in_names() {
        let w = world(vec![]);
        assert_eq!(w.file(w.main()).unwrap().as_slice(), b"hi");
        assert_eq!(w.display_path(w.main()), "main.typ");
        assert!(matches!(
            w.file(id("/elsewhere.typ")),
            Err(FileError::NotFound(_))
        ));
    }

    #[test]
    fn a_name_in_other_case_is_found_like_on_windows() {
        let dir = tempfile::tempdir().unwrap();
        let images = dir.path().join("Images");
        std::fs::create_dir_all(&images).unwrap();
        std::fs::write(images.join("Figuur.PNG"), "png").unwrap();
        let found = find_ignoring_case(dir.path(), ["images", "figuur.png"]).unwrap();
        assert_eq!(found, images.join("Figuur.PNG"), "the real names");
        assert_eq!(
            find_ignoring_case(dir.path(), ["images", "anders.png"]),
            None
        );

        let w = world(vec![Mount::dir("/o", dir.path())]);
        assert_eq!(
            w.file(id("/o/images/figuur.png")).unwrap().as_slice(),
            b"png"
        );

        // Two names that differ only in case: only on a case-sensitive file system.
        let exact = images.join("figuur.png");
        if std::fs::write(&exact, "exact").is_ok()
            && std::fs::read(images.join("Figuur.PNG")).unwrap() == b"png"
        {
            assert_eq!(
                find_ignoring_case(dir.path(), ["Images", "figuur.png"]),
                Some(exact)
            );
            assert_eq!(
                find_ignoring_case(dir.path(), ["Images", "FIGUUR.png"]),
                None,
                "ambiguous"
            );
        }
    }

    /// Review 1.0 M13 (03 m3): a mounted file over the read cap is refused, not read.
    #[test]
    fn a_mounted_file_over_the_read_cap_is_refused() {
        let dir = tempfile::tempdir().unwrap();
        let big = std::fs::File::create(dir.path().join("groot.png")).unwrap();
        big.set_len(crate::storage::atomic::MAX_READ_BYTES + 1)
            .unwrap();
        std::fs::write(dir.path().join("klein.png"), "png").unwrap();
        let w = world(vec![Mount::dir("/o", dir.path())]);
        assert_eq!(w.file(id("/o/klein.png")).unwrap().as_slice(), b"png");
        match w.file(id("/o/groot.png")) {
            Err(FileError::Other(Some(msg))) => assert!(msg.contains("groter dan"), "{msg}"),
            other => panic!("expected a refusal, got {other:?}"),
        }
    }

    #[test]
    fn review_8a_n5_a_moved_mount_drops_only_its_own_files() {
        let dir = tempfile::tempdir().unwrap();
        for sub in ["a", "b"] {
            std::fs::create_dir_all(dir.path().join(sub)).unwrap();
            std::fs::write(dir.path().join(sub).join("x.svg"), sub).unwrap();
        }
        let mut w = world(vec![
            Mount::dir("/a", dir.path().join("a")),
            Mount::dir("/b", dir.path().join("b")),
        ]);
        w.file(id("/a/x.svg")).unwrap();
        w.file(id("/b/x.svg")).unwrap();
        let before = w.cached_files();
        // `b` goes away (renamed): its file goes, `a`'s stays.
        std::fs::rename(dir.path().join("b"), dir.path().join("b-oud")).unwrap();
        w.reset();
        assert_eq!(w.cached_files(), before - 1);
        assert_eq!(w.file(id("/a/x.svg")).unwrap().as_slice(), b"a");
        assert!(w.file(id("/b/x.svg")).is_err());
    }

    #[test]
    fn mounts_read_inside_and_reject_dot_dot() {
        let dir = tempfile::tempdir().unwrap();
        std::fs::create_dir_all(dir.path().join("fotos")).unwrap();
        std::fs::write(dir.path().join("fotos/a.svg"), "<svg/>").unwrap();
        std::fs::write(dir.path().join("secret.json"), "{}").unwrap();
        let w = world(vec![Mount::dir("/data/fotos", dir.path().join("fotos"))]);
        assert_eq!(
            w.file(id("/data/fotos/a.svg")).unwrap().as_slice(),
            b"<svg/>"
        );
        // `..` is resolved lexically by VirtualPath, so this asks for /data/secret.json, which
        // is not mounted.
        assert!(w.file(id("/data/fotos/../secret.json")).is_err());
        assert!(w.file(id("/data/secret.json")).is_err());
        assert!(matches!(
            w.file(id("/data/fotos")),
            Err(FileError::NotFound(_))
        ));
    }

    #[test]
    fn a_missing_mount_folder_has_no_files() {
        let dir = tempfile::tempdir().unwrap();
        let w = world(vec![Mount::dir("/data/fotos", dir.path().join("nope"))]);
        let err = w.file(id("/data/fotos/a.svg")).unwrap_err();
        assert_eq!(
            err.to_string(),
            "file not found (searched at /data/fotos/a.svg)"
        );
    }

    #[cfg(windows)]
    #[test]
    fn a_junction_out_of_a_mount_is_denied() {
        let dir = tempfile::tempdir().unwrap();
        let outside = dir.path().join("outside");
        std::fs::create_dir_all(&outside).unwrap();
        std::fs::write(outside.join("x.svg"), "<svg/>").unwrap();
        std::fs::create_dir_all(dir.path().join("fotos")).unwrap();
        let link = dir.path().join("fotos").join("link");
        let status = std::process::Command::new("cmd")
            .args(["/C", "mklink", "/J"])
            .arg(&link)
            .arg(&outside)
            .output()
            .unwrap();
        assert!(status.status.success());
        let w = world(vec![Mount::dir("/data/fotos", dir.path().join("fotos"))]);
        assert!(matches!(
            w.file(id("/data/fotos/link/x.svg")),
            Err(FileError::AccessDenied)
        ));
    }

    #[test]
    fn review_n1_dot_dot_above_the_root_and_drive_prefixes_are_denied() {
        // Typst 0.15 refuses a `..` above the root when it makes the path.
        for path in ["/../../Windows/win.ini", "/data/../../x.typ"] {
            assert!(VirtualPath::new(path).is_err(), "{path}");
        }
        let w = world(vec![]);
        assert!(matches!(
            w.file(id("/C:/Windows/win.ini")),
            Err(FileError::AccessDenied)
        ));
    }

    #[test]
    fn review_n2_a_mount_outside_its_boundary_is_empty() {
        let dir = tempfile::tempdir().unwrap();
        let data = dir.path().join("data");
        let outside = dir.path().join("outside");
        std::fs::create_dir_all(&data).unwrap();
        std::fs::create_dir_all(&outside).unwrap();
        std::fs::write(outside.join("a.svg"), "<svg/>").unwrap();
        let w = world(vec![Mount::dir("/data/fotos", &outside).within(&data)]);
        assert!(matches!(
            w.file(id("/data/fotos/a.svg")),
            Err(FileError::NotFound(_))
        ));
        let w = world(vec![Mount::dir("/data/fotos", &outside).within(dir.path())]);
        assert!(w.file(id("/data/fotos/a.svg")).is_ok());
    }

    #[test]
    fn packages_come_only_from_the_embedded_set() {
        let w = world(vec![]);
        let spec: PackageSpec = "@preview/zero:0.7.1".parse().unwrap();
        let zero = package_id(&spec, "/src/zero.typ");
        assert!(w.source(zero).is_ok());
        assert_eq!(w.display_path(zero), "@preview/zero:0.7.1/src/zero.typ");
        let missing = package_id(&spec, "/nope.typ");
        assert!(matches!(w.file(missing), Err(FileError::NotFound(_))));
        let other: PackageSpec = "@preview/zero:0.7.0".parse().unwrap();
        let other = package_id(&other, "/typst.toml");
        assert!(matches!(
            w.file(other),
            Err(FileError::Package(PackageError::NotFound(_)))
        ));
    }

    #[test]
    fn today_uses_the_injected_clock() {
        let w = world(vec![]);
        let today = w.today(None).unwrap();
        assert_eq!(
            (today.year(), today.month(), today.day()),
            (Some(1970), Some(1), Some(1))
        );
        let behind = w.today(Some(time::Duration::hours(-1).into())).unwrap();
        assert_eq!(behind.day(), Some(31));
    }
}
