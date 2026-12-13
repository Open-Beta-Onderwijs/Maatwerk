// SPDX-License-Identifier: AGPL-3.0-or-later

//! Security review 1.0 B1: the webview engines read debugging switches from the process
//! environment. `WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS=--remote-debugging-port=<n>` opens a
//! DevTools port on the release exe (any Windows user can set a user variable), which gives a
//! console in the app's origin and so every command. `WEBVIEW2_BROWSER_EXECUTABLE_FOLDER` loads
//! a runtime from any folder, which amounts to the same. WebKitGTK has the inspector variables.
//!
//! A release build that finds one of these variables starts itself again without them
//! ([`remove_debug_switches`]), before any webview exists. The perf build
//! (`npm run build:perf`, feature `perf-probe`) keeps them: `tools/perf` drives the app over
//! the DevTools port, and the missing-runtime check (M-START-4) uses the executable folder.

use std::ffi::OsStr;

/// Whether the engine reads `name` as a debugging or runtime switch. Windows variable names are
/// case-insensitive, so the match is too.
pub fn is_debug_switch(name: &OsStr) -> bool {
    let Some(name) = name.to_str() else {
        return false;
    };
    let upper = name.to_ascii_uppercase();
    upper.starts_with("WEBVIEW2_") || upper.starts_with("WEBKIT_INSPECTOR")
}

/// The debugging switches set in this process's environment.
fn switches_present() -> Vec<std::ffi::OsString> {
    std::env::vars_os()
        .map(|(name, _)| name)
        .filter(|name| is_debug_switch(name))
        .collect()
}

/// Release builds without the `perf-probe` feature: when the environment holds a debugging
/// switch, start this exe again without them (same arguments) and exit. The workspace forbids
/// `unsafe`, which `std::env::remove_var` needs; the child gets a clean environment instead, so
/// it does not come back here. Must run first in `main`, before any webview exists.
pub fn remove_debug_switches() {
    if cfg!(debug_assertions) || cfg!(feature = "perf-probe") {
        return;
    }
    let names = switches_present();
    if names.is_empty() {
        return;
    }
    let code = match std::env::current_exe() {
        Ok(exe) => {
            let mut command = std::process::Command::new(exe);
            command.args(std::env::args_os().skip(1));
            for name in &names {
                command.env_remove(name);
            }
            // The child runs the app; this process only hands over its exit code.
            match command.status() {
                Ok(status) => status.code().unwrap_or(1),
                Err(_) => 1,
            }
        }
        Err(_) => 1,
    };
    std::process::exit(code);
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn b1_the_webview_debug_switches_are_recognised() {
        for name in [
            "WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",
            "webview2_additional_browser_arguments",
            "WEBVIEW2_BROWSER_EXECUTABLE_FOLDER",
            "WEBVIEW2_USER_DATA_FOLDER",
            "WEBVIEW2_RELEASE_CHANNEL_PREFERENCE",
            "WEBKIT_INSPECTOR_SERVER",
            "WEBKIT_INSPECTOR_HTTP_SERVER",
        ] {
            assert!(is_debug_switch(OsStr::new(name)), "{name}");
        }
        for name in [
            "MAATWERK_DATA_DIR",
            "PATH",
            "LOCALAPPDATA",
            "WEBKIT_DISABLE_DMABUF_RENDERER",
            "XWEBVIEW2_X",
        ] {
            assert!(!is_debug_switch(OsStr::new(name)), "{name}");
        }
    }
}
