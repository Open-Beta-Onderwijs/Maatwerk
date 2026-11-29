// SPDX-License-Identifier: AGPL-3.0-or-later
// Runs `cargo sweep --time 7` before a release build: removes target/ artefacts not used in the
// last 7 days, so incremental caches and per-version test binaries do not pile up (target/ had
// grown to 451 GB). Skipped on CI, where every runner starts with a fresh target/.

import { spawnSync } from 'node:child_process';

if (process.env.CI) {
  console.log('sweep: skipped on CI');
  process.exit(0);
}

const root = new URL('..', import.meta.url);
const r = spawnSync('cargo', ['sweep', '--time', '7'], { cwd: root, stdio: 'inherit' });
if (r.error || r.status !== 0) {
  console.error('sweep: `cargo sweep --time 7` failed. Install it with: cargo install cargo-sweep');
  process.exit(r.status || 1);
}
