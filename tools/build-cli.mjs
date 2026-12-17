// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds `maatwerk-cli` (debug) and gives the path of the binary, also with a target folder of
// its own (`CARGO_TARGET_DIR`, `build.target-dir`). Run from PowerShell (cargo, see CLAUDE.md).

import { execFileSync } from 'node:child_process';
import path from 'node:path';

/** Throws when the build fails. `root` is the repository. */
export function buildCli(root) {
  execFileSync('cargo', ['build', '-q', '-p', 'maatwerk-cli'], { cwd: root, stdio: 'inherit' });
  const metadata = execFileSync('cargo', ['metadata', '--format-version', '1', '--no-deps'], {
    cwd: root,
    maxBuffer: 1 << 26,
  });
  const exe = process.platform === 'win32' ? 'maatwerk-cli.exe' : 'maatwerk-cli';
  return path.join(JSON.parse(metadata.toString()).target_directory, 'debug', exe);
}
