// SPDX-License-Identifier: AGPL-3.0-or-later

//! A failed start gets a Dutch message box instead of a silent exit (PLAN Step 6b). The main
//! case: the portable exe has no installer to fetch the WebView2 runtime. `check_webview` runs
//! before Tauri, because Tauri's own (English) box would come first in a release build (review
//! 6 M1); a panic during setup or window creation is caught by the panic hook. Shown with `rfd`,
//! which needs no webview.

use std::sync::atomic::{AtomicBool, AtomicUsize, Ordering};

pub const TITLE: &str = "Maatwerk kan niet starten";

/// The advice when the webview runtime is missing: WebView2 on Windows, WebKitGTK on Linux
/// (macOS always has WKWebView).
#[cfg(windows)]
const RUNTIME_MISSING: &str = "Maatwerk heeft Microsoft Edge WebView2 nodig, maar dat kon niet \
     worden gestart op deze computer.\n\nInstalleer de \"Evergreen\"-versie van WebView2 via \
     https://developer.microsoft.com/microsoft-edge/webview2/ of vraag de ICT-afdeling om het \
     te installeren. Start Maatwerk daarna opnieuw.";
#[cfg(not(windows))]
const RUNTIME_MISSING: &str = "Maatwerk heeft een webweergave nodig (op Linux: WebKitGTK, \
     pakket webkit2gtk-4.1), maar die kon niet worden gestart op deze computer.\n\nInstalleer \
     het pakket of vraag de ICT-afdeling erom. Start Maatwerk daarna opnieuw.";

/// Where `early_log_dir` in `lib.rs` (Tauri's `app_log_dir`) puts the log files.
#[cfg(windows)]
const LOG_FOLDER: &str = "%LOCALAPPDATA%\\nl.openbetaonderwijs.maatwerk\\logs";
#[cfg(target_os = "macos")]
const LOG_FOLDER: &str = "~/Library/Logs/nl.openbetaonderwijs.maatwerk";
#[cfg(not(any(windows, target_os = "macos")))]
const LOG_FOLDER: &str = "~/.local/share/nl.openbetaonderwijs.maatwerk/logs";

/// The Dutch text for a failed start; `error` is Tauri's (English) error, kept for support.
pub fn start_error_text(error: &str) -> String {
    let advice = if is_webview_error(error) {
        RUNTIME_MISSING.to_owned()
    } else {
        format!(
            "Er ging iets mis bij het starten van Maatwerk. Start Maatwerk opnieuw; lukt dat \
             niet, stuur dan deze melding en het logbestand naar de beheerder (map {LOG_FOLDER})."
        )
    };
    format!("{advice}\n\nTechnische melding: {error}")
}

/// wry reports a missing or broken runtime as a WebView2 error when it creates the webview.
fn is_webview_error(error: &str) -> bool {
    error.to_lowercase().contains("webview")
}

/// Panics logged with a backtrace so far, and the limit.
static BACKTRACES: AtomicUsize = AtomicUsize::new(0);
const MAX_BACKTRACES: usize = 5;

/// Set once the event loop reports `Ready` after setup: later panics are not start failures.
static STARTED: AtomicBool = AtomicBool::new(false);

pub fn mark_started() {
    STARTED.store(true, Ordering::SeqCst);
}

/// `Err` with the reason when there is no usable webview runtime (on Windows: WebView2).
pub fn check_webview() -> Result<(), String> {
    wry::webview_version()
        .map(|version| tracing::info!("webview runtime {version}"))
        .map_err(|e| format!("webview runtime not found: {e}"))
}

/// Shows the message for a panic on the main thread before the app has started (setup and
/// window creation run in the event loop there, and such a panic ends the app). Other panics
/// are only logged: a command's blocking task reports them as an `internal` error.
pub fn install_panic_hook() {
    let default = std::panic::take_hook();
    std::panic::set_hook(Box::new(move |info| {
        default(info);
        let payload = info.payload();
        let message = payload
            .downcast_ref::<&str>()
            .map(|s| (*s).to_owned())
            .or_else(|| payload.downcast_ref::<String>().cloned())
            .unwrap_or_else(|| "panic".to_owned());
        let location = info
            .location()
            .map(|l| format!(" at {}:{}", l.file(), l.line()))
            .unwrap_or_default();
        let thread = std::thread::current();
        // A backtrace for the first few panics only: a panic that repeats (e.g. a restarted
        // thread) must not fill the log with them (review 10 m1).
        let backtrace = if BACKTRACES.fetch_add(1, Ordering::Relaxed) < MAX_BACKTRACES {
            // `capture` honours RUST_BACKTRACE: release exes are stripped, so a forced backtrace
            // would hold no symbols (review 10 n4); the location above is always logged.
            std::backtrace::Backtrace::capture().to_string()
        } else {
            "(no backtrace: logged for the first panics only)".to_owned()
        };
        tracing::error!(
            "panic in thread {}{location}: {message}
{backtrace}",
            thread.name().unwrap_or("unnamed")
        );
        if std::thread::current().name() == Some("main") && !STARTED.load(Ordering::SeqCst) {
            explain_start_error(&message);
        }
    }));
}

/// Shows the start error and returns; the caller exits.
pub fn explain_start_error(error: &str) {
    rfd::MessageDialog::new()
        .set_level(rfd::MessageLevel::Error)
        .set_title(TITLE)
        .set_description(start_error_text(error))
        .set_buttons(rfd::MessageButtons::Ok)
        .show();
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_webview_error_asks_for_webview2() {
        // Tauri 2.12's panic without a runtime (seen with WEBVIEW2_BROWSER_EXECUTABLE_FOLDER
        // pointing at a missing folder).
        let error = "Failed to setup app: runtime error: Could not find the webview runtime, \
                     make sure it is installed";
        let text = start_error_text(error);
        assert!(text.starts_with(RUNTIME_MISSING), "{text}");
        assert!(text.ends_with(&format!("Technische melding: {error}")));
    }

    #[test]
    fn the_pre_check_reason_asks_for_webview2() {
        let text = start_error_text("webview runtime not found: WebView2 error: 0x80070002");
        assert!(text.starts_with(RUNTIME_MISSING), "{text}");
    }

    #[cfg(windows)]
    #[test]
    fn on_windows_the_texts_name_webview2_and_localappdata() {
        assert!(RUNTIME_MISSING.contains("Microsoft Edge WebView2 nodig"));
        let text = start_error_text("failed to setup app");
        assert!(
            text.contains(r"%LOCALAPPDATA%\nl.openbetaonderwijs.maatwerk\logs"),
            "{text}"
        );
    }

    #[cfg(not(windows))]
    #[test]
    fn off_windows_the_texts_name_neither_webview2_nor_localappdata() {
        let text = start_error_text("webview runtime not found: x");
        assert!(
            !text.contains("WebView2 nodig") && !text.contains("LOCALAPPDATA"),
            "{text}"
        );
    }

    /// CI and dev machines have WebView2; the pre-check must not stop the app there.
    #[cfg(windows)]
    #[test]
    fn this_machine_has_a_webview_runtime() {
        assert_eq!(check_webview(), Ok(()));
    }

    #[test]
    fn other_errors_get_the_general_text() {
        let text = start_error_text("failed to setup app: no config dir");
        assert!(!text.contains("WebView2"), "{text}");
        assert!(text.contains("logbestand"), "{text}");
        assert!(text.contains(LOG_FOLDER), "{text}");
    }
}
