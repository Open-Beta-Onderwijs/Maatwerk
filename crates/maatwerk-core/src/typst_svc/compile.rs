// SPDX-License-Identifier: AGPL-3.0-or-later

//! Compiling a [`MaatwerkWorld`] to a document or a PDF. Blocking and CPU-heavy: callers on an
//! async runtime use `spawn_blocking` (PLAN 2.5).

use std::cell::Cell;
use std::sync::mpsc;
use std::time::Duration;

use time::OffsetDateTime;
use typst::diag::Warned;
use typst::foundations::Datetime;
use typst_layout::PagedDocument;
use typst_pdf::{PdfOptions, Timestamp};

use super::diagnostics::{self, Diagnostic, Severity};
use super::world::MaatwerkWorld;

/// A successful compile and the warnings it produced (the reference dropped them; T14).
#[derive(Debug, Clone)]
pub struct Compiled<T> {
    pub output: T,
    pub warnings: Vec<Diagnostic>,
}

/// A failed compile: the errors first, then any warnings.
#[derive(Debug, Clone, PartialEq, Eq, thiserror::Error)]
#[error("{}", summary(.diagnostics))]
pub struct CompileError {
    pub diagnostics: Vec<Diagnostic>,
}

impl CompileError {
    /// The diagnostics as CLI-like text (the reference showed Typst's stderr).
    pub fn to_text(&self) -> String {
        diagnostics::to_text(&self.diagnostics)
    }
}

fn summary(diags: &[Diagnostic]) -> String {
    match diags.iter().find(|d| d.severity == Severity::Error) {
        Some(d) => format!("Typst error: {}", d.message),
        None => "Typst error".to_owned(),
    }
}

/// The local time, falling back to UTC where the offset cannot be determined.
pub fn local_now() -> OffsetDateTime {
    OffsetDateTime::now_local().unwrap_or_else(|_| OffsetDateTime::now_utc())
}

/// Lays out the document. Warnings include characters that no font could draw.
pub fn compile_document(world: &MaatwerkWorld) -> Result<Compiled<PagedDocument>, CompileError> {
    let Warned { output, warnings } = typst::compile::<PagedDocument>(world);
    let mut warnings = diagnostics::convert(world, &warnings);
    // Bound the memoisation cache between compiles, as the Typst CLI does.
    if !DEFER_EVICTION.get() {
        evict();
    }
    match output {
        Ok(document) => {
            warnings.extend(diagnostics::tofu_warnings(world, &document));
            Ok(Compiled {
                output: document,
                warnings,
            })
        }
        Err(errors) => {
            let mut diagnostics = diagnostics::convert(world, &errors);
            diagnostics.extend(warnings);
            Err(CompileError { diagnostics })
        }
    }
}

thread_local! {
    static DEFER_EVICTION: Cell<bool> = const { Cell::new(false) };
}

/// Ages the memoisation cache by one step and drops what was not used in the last 10 steps.
pub(crate) fn evict() {
    typst::comemo::evict(10);
}

/// The time limit of a rapport, PO-rapport, rubric or opdracht render outside the editor
/// (security review m3): a teacher text the template `eval`s, or an opdracht's code, can loop
/// for ever (Typst bounds `while`, not nested `for`). Far above a real compile (a few seconds).
pub const RENDER_TIME_LIMIT: Duration = Duration::from_secs(120);

#[cfg(test)]
thread_local! {
    /// A shorter limit for this thread's renders in tests ([`with_render_limit`]).
    static TEST_RENDER_LIMIT: Cell<Option<Duration>> = const { Cell::new(None) };
}

/// The limit of a render started on this thread: [`RENDER_TIME_LIMIT`], or in tests the one
/// [`with_render_limit`] set, so a looping text is tested without a 120 s wait (review 1.0 m61).
pub(crate) fn render_time_limit() -> Duration {
    #[cfg(test)]
    if let Some(limit) = TEST_RENDER_LIMIT.get() {
        return limit;
    }
    RENDER_TIME_LIMIT
}

/// Runs `f` with `limit` as this thread's render time limit (tests only).
#[cfg(test)]
pub(crate) fn with_render_limit<R>(limit: Duration, f: impl FnOnce() -> R) -> R {
    struct Reset;
    impl Drop for Reset {
        fn drop(&mut self) {
            TEST_RENDER_LIMIT.set(None);
        }
    }
    TEST_RENDER_LIMIT.set(Some(limit));
    let _reset = Reset;
    f()
}

/// The Dutch message of a render given up on after [`RENDER_TIME_LIMIT`].
pub fn render_timeout_message(what: &str) -> String {
    format!(
        "{what} duurde langer dan {} seconden en is afgebroken. Waarschijnlijk staat er een          lus in een tekst of in de opmaak (bijvoorbeeld een observatie, het leeradvies of de          opdracht).",
        RENDER_TIME_LIMIT.as_secs()
    )
}

/// The error of a render given up on after [`RENDER_TIME_LIMIT`].
pub fn timed_out(what: &str) -> CompileError {
    CompileError {
        diagnostics: vec![Diagnostic::error(render_timeout_message(what))],
    }
}

/// Whether `err` is a [`timed_out`] error.
pub fn is_timed_out(err: &CompileError) -> bool {
    let tail = render_timeout_message("");
    err.diagnostics.len() == 1 && err.diagnostics[0].message.ends_with(&tail)
}

/// [`within_time_limit`] with [`render_time_limit`] for a compile; `what` names it in the error.
pub fn limited<T: Send + 'static>(
    what: &str,
    f: impl FnOnce() -> Result<Compiled<T>, CompileError> + Send + 'static,
) -> Result<Compiled<T>, CompileError> {
    within_time_limit(render_time_limit(), f).unwrap_or_else(|| Err(timed_out(what)))
}

/// Runs `f` on a thread of its own and waits at most `limit`: `None` after that. Typst cannot
/// stop a compile, so a thread given up on runs on until it ends (as the editor's watchdog);
/// the caller is free again and reports it. A panic in `f`, or no thread to run it on, is a
/// panic here (the commands report it as an internal error). The thread defers eviction when the caller does ([`deferring_eviction`], the batch).
pub fn within_time_limit<R: Send + 'static>(
    limit: Duration,
    f: impl FnOnce() -> R + Send + 'static,
) -> Option<R> {
    let defer = DEFER_EVICTION.get();
    let (tx, rx) = mpsc::sync_channel(1);
    let spawned = std::thread::Builder::new()
        .name("maatwerk-render".into())
        .spawn(move || {
            DEFER_EVICTION.set(defer);
            let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(f));
            let _ = tx.send(result);
        });
    if let Err(e) = spawned {
        // The OS has no thread to spare; `f` went with the failed spawn.
        panic!("no render thread: {e}");
    }
    match rx.recv_timeout(limit) {
        Ok(Ok(out)) => Some(out),
        Ok(Err(payload)) => std::panic::resume_unwind(payload),
        Err(mpsc::RecvTimeoutError::Timeout) => {
            tracing::warn!(
                "a render ran past {} s and was given up on",
                limit.as_secs()
            );
            None
        }
        Err(mpsc::RecvTimeoutError::Disconnected) => {
            panic!("the render thread ended without a result")
        }
    }
}

/// Runs `f` without an [`evict`] after each compile on this thread; the caller evicts itself.
/// The cache is process-wide: a batch that evicted after every job aged an open editor's
/// entries out (review 8a m2), so the batch evicts every few jobs instead.
pub(crate) fn deferring_eviction<R>(f: impl FnOnce() -> R) -> R {
    struct Reset(bool);
    impl Drop for Reset {
        fn drop(&mut self) {
            DEFER_EVICTION.set(self.0);
        }
    }
    let _reset = Reset(DEFER_EVICTION.replace(true));
    f()
}

/// Compiles to PDF (standard Typst PDF, no PDF/A, as the reference). The creation date is
/// `world`'s clock, so a fixed clock gives byte-identical PDFs.
pub fn compile_pdf(world: &MaatwerkWorld) -> Result<Compiled<Vec<u8>>, CompileError> {
    let Compiled { output, warnings } = compile_document(world)?;
    let options = PdfOptions {
        timestamp: pdf_timestamp(world.now()),
        ..PdfOptions::default()
    };
    match typst_pdf::pdf(&output, &options) {
        Ok(pdf) => Ok(Compiled {
            output: pdf,
            warnings,
        }),
        Err(errors) => {
            let mut diagnostics = diagnostics::convert(world, &errors);
            diagnostics.extend(warnings);
            Err(CompileError { diagnostics })
        }
    }
}

/// Compiles to one SVG string per page (`typst_svg::svg`, as the CLI's `--format svg`). Images
/// are embedded as data URIs, which the editor's CSP (`img-src data: blob:`) needs.
pub fn compile_svg_pages(world: &MaatwerkWorld) -> Result<Compiled<Vec<String>>, CompileError> {
    let Compiled { output, warnings } = compile_document(world)?;
    Ok(Compiled {
        output: output.pages().iter().map(svg_page).collect(),
        warnings,
    })
}

fn pdf_timestamp(now: OffsetDateTime) -> Option<Timestamp> {
    let datetime = Datetime::from_ymd_hms(
        now.year(),
        now.month().into(),
        now.day(),
        now.hour(),
        now.minute(),
        now.second(),
    )?;
    Timestamp::new_local(datetime, i32::from(now.offset().whole_minutes()))
}

/// One page as SVG, as the CLI's `--format svg` (page bounds, compact).
pub(crate) fn svg_page(page: &typst_layout::Page) -> String {
    typst_svg::svg(page, &typst_svg::SvgOptions::default())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn security_m3_a_render_past_the_limit_is_given_up_on() {
        let quick = within_time_limit(Duration::from_secs(5), || 7);
        assert_eq!(quick, Some(7));
        // The closure is held until the limit has passed: no race with a sleep (review 1.0 m61).
        let (release, held) = mpsc::channel::<()>();
        let slow = within_time_limit(Duration::from_millis(50), move || {
            let _ = held.recv();
            7
        });
        assert_eq!(slow, None);
        release.send(()).unwrap();
        // A panic comes back as a panic.
        let panicked = std::panic::catch_unwind(|| {
            within_time_limit(Duration::from_secs(5), || -> u8 { panic!("kapot") })
        });
        assert!(panicked.is_err());
        // The batch's deferral goes along to the render thread.
        let deferred = deferring_eviction(|| {
            within_time_limit(Duration::from_secs(5), || DEFER_EVICTION.get())
        });
        assert_eq!(deferred, Some(true));
        assert_eq!(
            within_time_limit(Duration::from_secs(5), || DEFER_EVICTION.get()),
            Some(false)
        );
        let err = timed_out("Het rapport");
        assert!(is_timed_out(&err), "{err}");
        assert!(
            err.diagnostics[0]
                .message
                .starts_with("Het rapport duurde langer dan 120")
        );
        assert!(!is_timed_out(&CompileError {
            diagnostics: vec![Diagnostic::error("unknown variable")]
        }));
    }

    #[test]
    fn review_8a_m2_eviction_is_deferred_only_inside_and_restored_after_a_panic() {
        assert!(!DEFER_EVICTION.get());
        deferring_eviction(|| {
            assert!(DEFER_EVICTION.get());
            deferring_eviction(|| assert!(DEFER_EVICTION.get()));
            assert!(DEFER_EVICTION.get(), "nested calls keep it");
        });
        assert!(!DEFER_EVICTION.get());
        let panicked = std::panic::catch_unwind(|| deferring_eviction(|| panic!("boom")));
        assert!(panicked.is_err());
        assert!(!DEFER_EVICTION.get());
    }
}
