// SPDX-License-Identifier: AGPL-3.0-or-later

// The Vite modes of the browser builds: `mock` (e2e, catalogue) and `demo` (the public demo on
// top of the mock, decisions 25-27). Every other mode is the Tauri app.

export const isMockMode = (mode: string): boolean => mode === 'mock' || mode === 'demo';

/**
 * Whether this build opens the new choices of 1.6 (M6 decision 66): only when it is asked for, and
 * never the demo. The build number of "Over Maatwerk" says so then.
 */
export const beoordelingOpen = (mode: string, env: NodeJS.ProcessEnv): boolean =>
  mode !== 'demo' && env.MAATWERK_BEOORDELING === 'open';
