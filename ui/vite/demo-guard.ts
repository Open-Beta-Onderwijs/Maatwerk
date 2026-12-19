// SPDX-License-Identifier: AGPL-3.0-or-later

// Keeps the browser-only code out of the app (M1.1b): a build that is not `--mode demo` fails
// when a module of `src/demo/` is bundled, and one that is not a mock build fails when a module
// of `src/bridge/mock/` is. Both are reached only behind `__MAATWERK_DEMO__` / `__MAATWERK_MOCK__`,
// which are compile-time constants; this turns a stray static import into a build error.

import type { Plugin } from 'vite';
import { isMockMode } from './modes.ts';

const DEMO = /[\\/]src[\\/]demo[\\/]/;
const MOCK = /[\\/]src[\\/]bridge[\\/]mock[\\/]/;

/** The bundled module ids that `mode` must not contain. */
export function forbiddenModules(mode: string, ids: Iterable<string>): string[] {
  const demo = mode === 'demo';
  const mock = isMockMode(mode);
  return [...ids].filter((id) => (!demo && DEMO.test(id)) || (!mock && MOCK.test(id)));
}

export function demoGuard(): Plugin {
  let mode = '';
  return {
    name: 'maatwerk-demo-guard',
    apply: 'build',
    configResolved(config) {
      mode = config.mode;
    },
    generateBundle(_options, bundle) {
      const ids = Object.values(bundle).flatMap((c) =>
        c.type === 'chunk' ? Object.keys(c.modules) : [],
      );
      const bad = forbiddenModules(mode, ids);
      if (bad.length) {
        this.error(`mode "${mode}" bundles browser-only modules:\n  ${bad.join('\n  ')}`);
      }
    },
  };
}
