// SPDX-License-Identifier: AGPL-3.0-or-later

import type { MaatwerkApi } from './api';

/**
 * Creates the backend for this build and installs it as `window.maatwerk`
 * (the legacy screens call it as a global). `vite --mode mock` (and `--mode demo`) selects the
 * in-memory MockApi; every other mode the Tauri backend. The mode is a
 * build-time constant, so the mock is not bundled into the app.
 */
export async function installBridge(): Promise<MaatwerkApi> {
  let api: MaatwerkApi;
  if (__MAATWERK_MOCK__) {
    const { createMockFromFixtures } = await import('./mock/from-fixtures');
    const mock = createMockFromFixtures();
    // Test hooks: Playwright reaches the mock as window.__maatwerkMock and can
    // replace fixture files before the app starts (window.__maatwerkMockFiles,
    // relPath -> JSON value) and the data folder status
    // (window.__maatwerkMockFolderStatus), or a migration (window.__maatwerkMockMigration). Data
    // only: the strict CSP forbids eval.
    const hooks = window as unknown as {
      __maatwerkMock: unknown;
      __maatwerkMockFiles?: Record<string, unknown>;
      __maatwerkMockFolderStatus?: typeof mock.folderStatus;
      __maatwerkMockKeyCopy?: string;
      __maatwerkMockMigration?: Partial<typeof mock.migration>;
    };
    hooks.__maatwerkMock = mock;
    if (hooks.__maatwerkMockFolderStatus) mock.folderStatus = hooks.__maatwerkMockFolderStatus;
    if (hooks.__maatwerkMockKeyCopy) mock.keyCopy = hooks.__maatwerkMockKeyCopy;
    if (hooks.__maatwerkMockMigration) mock.setMigration(hooks.__maatwerkMockMigration);
    for (const [relPath, data] of Object.entries(hooks.__maatwerkMockFiles ?? {})) {
      // Only a seed after a read-only school.json is skipped; any other refusal (an exam without
      // vakken) is a mistake in the test.
      await mock.writeJson(relPath, data).catch((e: unknown) => {
        if ((e as { code?: string }).code === 'read_only') return;
        console.error(`mock seed refused: ${relPath}`, e);
      });
    }
    mock.calls.length = 0;
    if (__MAATWERK_DEMO__) {
      const { installDemo } = await import('../demo');
      installDemo(mock);
    }
    api = mock;
  } else {
    const { createTauriApi } = await import('./tauri-api');
    api = createTauriApi();
  }
  window.maatwerk = api;
  return api;
}
