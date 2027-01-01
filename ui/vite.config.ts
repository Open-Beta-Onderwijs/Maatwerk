// SPDX-License-Identifier: AGPL-3.0-or-later

import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';
import { bundleLicences } from './vite/bundle-licences.ts';
import { mockCsp } from './vite/csp.ts';
import { mockEmojiFont } from './vite/emoji-font.ts';
import { demoGuard } from './vite/demo-guard.ts';
import { gradesWasm } from './vite/grades-wasm.ts';
import { beoordelingOpen, isMockMode } from './vite/modes.ts';
import { mockFixtures } from './vite/mock-fixtures.ts';

// "Over Maatwerk" shows the workspace version and the git build it came from,
// so a user can find the matching source (AGPL section 6).
const cargoToml = readFileSync(new URL('../Cargo.toml', import.meta.url), 'utf8');
const version = /^version = "([^"]+)"/m.exec(cargoToml)?.[1] ?? 'onbekend';
// `v1.3.0-86705b01`: the version and the commit, not the last tag. A release takes the packages of
// the `main` run, which is built before the tag exists (M3 decision 75).
let build = `v${version}`;
try {
  const commit = execFileSync(
    'git',
    ['describe', '--always', '--dirty', '--abbrev=8', '--exclude', '*'],
    { encoding: 'utf8' },
  ).trim();
  build += `-${commit}`;
} catch {
  // Not a git checkout (e.g. a source archive): the version only.
}

// Tauri expects a fixed dev port; see src-tauri/tauri.conf.json (devUrl).
// `--mode mock`: the in-memory backend (e2e, catalogue). `--mode demo`: the mock plus the public
// demo (role picker, banner, canned AI; decisions 25, 26). Both are compile-time constants, so
// neither the mock nor the demo is bundled into the app.
export default defineConfig(({ mode }) => ({
  clearScreen: false,
  plugins: [
    gradesWasm(),
    bundleLicences(),
    mockFixtures(),
    mockCsp(),
    mockEmojiFont(),
    demoGuard(),
    // The splash in index.html shows the version before any script runs (F-06).
    {
      name: 'maatwerk-version-html',
      transformIndexHtml: (html) => html.replaceAll('%MAATWERK_VERSION%', version),
    },
  ],
  define: {
    __MAATWERK_VERSION__: JSON.stringify(version),
    __MAATWERK_BUILD__: JSON.stringify(
      build + (beoordelingOpen(mode, process.env) ? '-beoordeling-open' : ''),
    ),
    __MAATWERK_MOCK__: JSON.stringify(isMockMode(mode)),
    __MAATWERK_DEMO__: JSON.stringify(mode === 'demo'),
    __MAATWERK_BEOORDELING__: JSON.stringify(beoordelingOpen(mode, process.env)),
  },
  server: {
    port: 1420,
    strictPort: true,
  },
  build: {
    target: 'es2022',
    outDir: 'dist',
    emptyOutDir: true,
    // Desktop app loading from disk: one large chunk is fine.
    chunkSizeWarningLimit: 2000,
    rolldownOptions: {
      input: {
        main: fileURLToPath(new URL('index.html', import.meta.url)),
        editor: fileURLToPath(new URL('editor.html', import.meta.url)),
        'pdf-viewer': fileURLToPath(new URL('pdf-viewer.html', import.meta.url)),
      },
    },
  },
  test: {
    include: ['src/**/*.test.ts', 'tests/**/*.test.ts'],
    setupFiles: ['tests/setup.ts'],
    // Set before the worker starts: Node reads TZ once.
    env: { TZ: 'Europe/Amsterdam' },
  },
}));
