// SPDX-License-Identifier: AGPL-3.0-or-later

// Set by `define` in ui/vite.config.ts.
declare const __MAATWERK_VERSION__: string;
declare const __MAATWERK_BUILD__: string;
/** `vite --mode mock` or `--mode demo`: the in-memory backend instead of Tauri. */
declare const __MAATWERK_MOCK__: boolean;
/** `vite --mode demo`: the public demo on top of the mock (decisions 25, 26). */
declare const __MAATWERK_DEMO__: boolean;
/** `MAATWERK_BEOORDELING=open`: a development build with the new choices of 1.6 open (M6 decision 66). */
declare const __MAATWERK_BEOORDELING__: boolean;
