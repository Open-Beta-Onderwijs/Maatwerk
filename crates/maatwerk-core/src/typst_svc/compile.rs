// SPDX-License-Identifier: AGPL-3.0-or-later

//! Compiling a [`MaatwerkWorld`] to a document or a PDF. Blocking and CPU-heavy: callers on an
//! async runtime use `spawn_blocking` (PLAN 2.5).

use std::cell::Cell;
use std::sync::atomic::{AtomicU8, AtomicUsize, Ordering};
use std::sync::{Arc, mpsc};
use std::time::{Duration, Instant};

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
pub(super) const RENDER_TIME_LIMIT: Duration = Duration::from_secs(120);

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

/// The Dutch message of a render given up on after [`RENDER_TIME_LIMIT`]. Typst cannot stop
/// a compile, so the text does not claim it was stopped (review 1.0 m17).
pub(super) fn render_timeout_message(what: &str) -> String {
    format!(
        "{what} duurde langer dan {} seconden. Waarschijnlijk staat er een lus in een tekst of \
         in de opmaak (bijvoorbeeld een observatie, het leeradvies of de opdracht). Maatwerk \
         wacht er niet langer op, maar de berekening loopt door tot je Maatwerk opnieuw start.",
        RENDER_TIME_LIMIT.as_secs()
    )
}

/// The Dutch message of a render refused because [`MAX_ABANDONED_RENDERS`] renders given up on
/// still run (review 1.0 m17).
pub(super) fn render_busy_message(what: &str) -> String {
    format!(
        "{what} is niet gestart: eerdere berekeningen die te lang duurden lopen nog op de \
         achtergrond. Start Maatwerk opnieuw om ze te stoppen."
    )
}

/// The error of a render given up on after [`RENDER_TIME_LIMIT`].
pub(super) fn timed_out(what: &str) -> CompileError {
    CompileError {
        diagnostics: vec![Diagnostic::error(render_timeout_message(what))],
    }
}

/// Whether `err` is a [`timed_out`] error.
pub(super) fn is_timed_out(err: &CompileError) -> bool {
    let tail = render_timeout_message("");
    err.diagnostics.len() == 1 && err.diagnostics[0].message.ends_with(&tail)
}

/// [`run_limited`] with [`render_time_limit`] for a compile; `what` names it in the error.
pub(super) fn limited<T: Send + 'static>(
    what: &str,
    f: impl FnOnce() -> Result<Compiled<T>, CompileError> + Send + 'static,
) -> Result<Compiled<T>, CompileError> {
    match run_limited(render_time_limit(), || false, f) {
        Ok(out) => out,
        Err(GaveUp::TimedOut | GaveUp::Stopped) => Err(timed_out(what)),
        Err(GaveUp::Busy) => Err(CompileError {
            diagnostics: vec![Diagnostic::error(render_busy_message(what))],
        }),
    }
}

/// Why [`run_limited`] gave up on its work.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub(crate) enum GaveUp {
    /// The time limit passed.
    TimedOut,
    /// The `stop` callback said so.
    Stopped,
    /// Not started: [`MAX_ABANDONED_RENDERS`] threads given up on still run.
    Busy,
}

/// Threads given up on that may still run before new work is refused (review 1.0 m17): Typst
/// cannot stop a compile, so each looping render keeps a core busy until Maatwerk ends. One
/// class batch of a looping opdracht can leave one per worker ([`super::batch_workers`]).
pub(super) const MAX_ABANDONED_RENDERS: usize = 4;

/// The count of threads given up on that still run: process-wide, in tests per test thread so
/// parallel tests do not see each other's.
fn abandoned_renders() -> Arc<AtomicUsize> {
    #[cfg(test)]
    {
        thread_local! {
            static COUNT: Arc<AtomicUsize> = Arc::new(AtomicUsize::new(0));
        }
        COUNT.with(Arc::clone)
    }
    #[cfg(not(test))]
    {
        static COUNT: std::sync::LazyLock<Arc<AtomicUsize>> =
            std::sync::LazyLock::new(|| Arc::new(AtomicUsize::new(0)));
        Arc::clone(&COUNT)
    }
}

const RUNNING: u8 = 0;
const FINISHED: u8 = 1;
const ABANDONED: u8 = 2;

/// The one time-limit helper of renders, checks and the AI's guarded steps (review 1.0 m18):
/// runs `f` on a thread of its own and waits at most `limit`, giving up early when `stop` says
/// so (checked every 50 ms). Typst cannot stop a compile, so a thread given up on runs on until
/// it ends (as the editor's watchdog) and is counted meanwhile; while
/// [`MAX_ABANDONED_RENDERS`] run, new work is refused at once (m17). A panic in `f`, or no
/// thread to run it on, is a panic here (the commands report it as an internal error). The
/// thread defers eviction when the caller does ([`deferring_eviction`], the batch).
pub(crate) fn run_limited<R: Send + 'static>(
    limit: Duration,
    stop: impl Fn() -> bool,
    f: impl FnOnce() -> R + Send + 'static,
) -> Result<R, GaveUp> {
    const TICK: Duration = Duration::from_millis(50);
    let abandoned = abandoned_renders();
    if abandoned.load(Ordering::SeqCst) >= MAX_ABANDONED_RENDERS {
        return Err(GaveUp::Busy);
    }
    if stop() {
        return Err(GaveUp::Stopped);
    }
    let defer = DEFER_EVICTION.get();
    let state = Arc::new(AtomicU8::new(RUNNING));
    let (thread_state, thread_count) = (Arc::clone(&state), Arc::clone(&abandoned));
    let (tx, rx) = mpsc::sync_channel(1);
    let spawned = std::thread::Builder::new()
        .name("maatwerk-render".into())
        .spawn(move || {
            DEFER_EVICTION.set(defer);
            let result = std::panic::catch_unwind(std::panic::AssertUnwindSafe(f));
            let given_up = thread_state
                .compare_exchange(RUNNING, FINISHED, Ordering::SeqCst, Ordering::SeqCst)
                .is_err();
            if given_up {
                thread_count.fetch_sub(1, Ordering::SeqCst);
            }
            let _ = tx.send(result);
        });
    if let Err(e) = spawned {
        // The OS has no thread to spare; `f` went with the failed spawn.
        panic!("no render thread: {e}");
    }
    let until = Instant::now() + limit;
    let gave_up = loop {
        let left = until.saturating_duration_since(Instant::now());
        if left.is_zero() {
            break GaveUp::TimedOut;
        }
        match rx.recv_timeout(left.min(TICK)) {
            Ok(Ok(out)) => return Ok(out),
            Ok(Err(payload)) => std::panic::resume_unwind(payload),
            Err(mpsc::RecvTimeoutError::Timeout) => {}
            Err(mpsc::RecvTimeoutError::Disconnected) => {
                panic!("the render thread ended without a result")
            }
        }
        if stop() {
            break GaveUp::Stopped;
        }
    };
    // Counted before the thread can see the state, so its decrement never comes first.
    abandoned.fetch_add(1, Ordering::SeqCst);
    if state
        .compare_exchange(RUNNING, ABANDONED, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        // It finished just now; its result is dropped, as it came too late.
        abandoned.fetch_sub(1, Ordering::SeqCst);
    } else if gave_up == GaveUp::TimedOut {
        tracing::warn!(
            "a render ran past {} s and was given up on",
            limit.as_secs()
        );
    }
    Err(gave_up)
}

/// Runs `f` deferring eviction and evicts once afterwards, unless the caller defers itself:
/// for work that compiles many small documents in a row (review 1.0 n12).
pub(crate) fn evicting_once<R>(f: impl FnOnce() -> R) -> R {
    let outer = DEFER_EVICTION.get();
    let out = deferring_eviction(f);
    if !outer {
        evict();
    }
    out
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
pub(crate) fn compile_svg_pages(
    world: &MaatwerkWorld,
) -> Result<Compiled<Vec<String>>, CompileError> {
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

    fn quick<R: Send + 'static>(f: impl FnOnce() -> R + Send + 'static) -> Result<R, GaveUp> {
        run_limited(Duration::from_secs(5), || false, f)
    }

    /// Work held until the caller releases it: no race with a sleep (review 1.0 m61).
    fn held() -> (mpsc::Sender<()>, impl FnOnce() -> u8 + Send + 'static) {
        let (release, held) = mpsc::channel::<()>();
        (release, move || {
            let _ = held.recv();
            7
        })
    }

    #[test]
    fn security_m3_a_render_past_the_limit_is_given_up_on() {
        assert_eq!(quick(|| 7), Ok(7));
        let (release, work) = held();
        let slow = run_limited(Duration::from_millis(50), || false, work);
        assert_eq!(slow, Err(GaveUp::TimedOut));
        release.send(()).unwrap();
        // A panic comes back as a panic.
        let panicked = std::panic::catch_unwind(|| quick(|| -> u8 { panic!("kapot") }));
        assert!(panicked.is_err());
        // The batch's deferral goes along to the render thread.
        let deferred = deferring_eviction(|| quick(|| DEFER_EVICTION.get()));
        assert_eq!(deferred, Ok(true));
        assert_eq!(quick(|| DEFER_EVICTION.get()), Ok(false));
        let err = timed_out("Het rapport");
        assert!(is_timed_out(&err), "{err}");
        assert!(!is_timed_out(&CompileError {
            diagnostics: vec![Diagnostic::error("unknown variable")]
        }));
    }

    /// Review 1.0 m19: the whole message, without runs of spaces from lost line continuations.
    #[test]
    fn review_1_0_m19_the_time_out_message_reads_as_one_sentence_run() {
        assert_eq!(
            render_timeout_message("Het rapport"),
            "Het rapport duurde langer dan 120 seconden. Waarschijnlijk staat er een lus in een \
             tekst of in de opmaak (bijvoorbeeld een observatie, het leeradvies of de opdracht). \
             Maatwerk wacht er niet langer op, maar de berekening loopt door tot je Maatwerk \
             opnieuw start."
        );
        assert_eq!(
            render_busy_message("De opdracht"),
            "De opdracht is niet gestart: eerdere berekeningen die te lang duurden lopen nog op \
             de achtergrond. Start Maatwerk opnieuw om ze te stoppen."
        );
    }

    /// Review 1.0 m18: a panic is a panic, also with a `stop` callback (it was a time-out).
    #[test]
    fn review_1_0_m18_a_panic_is_not_a_time_out() {
        let panicked = std::panic::catch_unwind(|| {
            run_limited(
                Duration::from_secs(5),
                || false,
                || -> u8 { panic!("kapot") },
            )
        });
        assert!(panicked.is_err());
        let (release, work) = held();
        assert_eq!(
            run_limited(Duration::from_secs(5), || true, work),
            Err(GaveUp::Stopped),
            "a stop before the start"
        );
        drop(release);
        let (release, work) = held();
        let started = Instant::now();
        let stopped = run_limited(
            Duration::from_secs(30),
            move || started.elapsed() > Duration::from_millis(100),
            work,
        );
        assert_eq!(stopped, Err(GaveUp::Stopped));
        assert!(started.elapsed() < Duration::from_secs(5));
        release.send(()).unwrap();
    }

    /// Review 1.0 m17: renders given up on are counted; at the cap new work is refused at once,
    /// and a thread that ends makes room again.
    #[test]
    fn review_1_0_m17_renders_given_up_on_are_capped() {
        let count = abandoned_renders();
        let mut releases = Vec::new();
        for _ in 0..MAX_ABANDONED_RENDERS {
            let (release, work) = held();
            assert_eq!(
                run_limited(Duration::from_millis(20), || false, work),
                Err(GaveUp::TimedOut)
            );
            releases.push(release);
        }
        assert_eq!(count.load(Ordering::SeqCst), MAX_ABANDONED_RENDERS);
        assert_eq!(quick(|| 1), Err(GaveUp::Busy));
        let refused = limited("De opdracht", || -> Result<Compiled<()>, CompileError> {
            unreachable!("not started")
        })
        .unwrap_err();
        assert_eq!(
            refused.diagnostics[0].message,
            render_busy_message("De opdracht")
        );
        assert!(!is_timed_out(&refused));
        // One ends: room for one more.
        releases.pop().unwrap().send(()).unwrap();
        let until = Instant::now() + Duration::from_secs(5);
        while count.load(Ordering::SeqCst) == MAX_ABANDONED_RENDERS && Instant::now() < until {
            std::thread::sleep(Duration::from_millis(5));
        }
        assert_eq!(quick(|| 1), Ok(1));
        for release in releases {
            release.send(()).unwrap();
        }
    }

    #[test]
    fn review_1_0_n12_evicting_once_defers_inside() {
        assert!(evicting_once(|| DEFER_EVICTION.get()));
        assert!(!DEFER_EVICTION.get());
        deferring_eviction(|| {
            evicting_once(|| ());
            assert!(DEFER_EVICTION.get(), "the caller's deferral stays");
        });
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
