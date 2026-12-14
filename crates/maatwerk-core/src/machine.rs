// SPDX-License-Identifier: AGPL-3.0-or-later

//! This PC's name, for the claims in the shared folder (the snapshot claim, the migration claim).

/// `%COMPUTERNAME%` on Windows, the hostname on Linux, the computer name from System Settings on
/// macOS (step 16b). `None` when it cannot be found.
#[allow(clippy::disallowed_methods, reason = "local: the host name from /proc")]
pub fn machine_name() -> Option<String> {
    let name = if cfg!(windows) {
        std::env::var("COMPUTERNAME").ok()
    } else if cfg!(target_os = "macos") {
        std::process::Command::new("scutil")
            .args(["--get", "ComputerName"])
            .output()
            .ok()
            .filter(|o| o.status.success())
            .and_then(|o| String::from_utf8(o.stdout).ok())
    } else {
        std::fs::read_to_string("/proc/sys/kernel/hostname").ok()
    };
    name.map(|n| n.trim().to_owned()).filter(|n| !n.is_empty())
}

/// [`machine_name`], or `onbekend`.
pub fn machine_name_or_unknown() -> String {
    machine_name().unwrap_or_else(|| "onbekend".into())
}
