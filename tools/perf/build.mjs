// SPDX-License-Identifier: AGPL-3.0-or-later
// Builds the perf exe for tools/perf (security review 1.0 B1): a release build with the
// `perf-probe` feature, which keeps the WebView2 debug switches that release builds remove at
// start (src-tauri/src/debug_env.rs). Own target folder, so target/release/maatwerk.exe is never
// a perf build, and its own identifier (src-tauri/tauri.perf.conf.json), so a measurement keeps the
// last login, logs and backups of this PC's own Maatwerk as they are:
//
//   npm run build:perf    ->  target/perf/release/maatwerk.exe
//
// Never ship this exe: anyone can open DevTools on it with one environment variable.

import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const config = path.join('src-tauri', 'tauri.perf.conf.json');
const r = spawnSync(
  'npx',
  ['tauri', 'build', '--no-bundle', '--features', 'perf-probe', '--config', config],
  {
    cwd: root,
    stdio: 'inherit',
    shell: process.platform === 'win32',
    env: { ...process.env, CARGO_TARGET_DIR: path.join(root, 'target', 'perf') },
  },
);
process.exit(r.status ?? 1);
