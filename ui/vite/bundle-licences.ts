// SPDX-License-Identifier: AGPL-3.0-or-later

// The npm licence check (tools/check-npm-licenses.mjs) walks the production dependencies only.
// Vite would still bundle a dev dependency if app code imported it, and that package's licence
// was never checked (review 3b m8). This plugin fails the build when a bundled module comes
// from a package outside `npm ls --omit=dev` (step 42).

import { execFileSync } from 'node:child_process';
import { resolve, sep } from 'node:path';
import type { Plugin } from 'vite';

/** The folders of the production packages of `ui/` (absolute, with a trailing separator). */
function productionDirs(root: string): string[] {
  const out = execFileSync('npm', ['ls', '--omit=dev', '--all', '--parseable'], {
    cwd: root,
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  return out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.includes(`${sep}node_modules${sep}`))
    .map((l) => resolve(l) + sep);
}

/** The package folder of a module in node_modules (scoped names included), or null. */
export function packageDir(id: string): string | null {
  const path = resolve(id.split('?')[0]!.replace(/^\0/, ''));
  const marker = `${sep}node_modules${sep}`;
  const at = path.lastIndexOf(marker);
  if (at < 0) return null;
  const rest = path.slice(at + marker.length).split(sep);
  const name = rest[0]?.startsWith('@') ? rest.slice(0, 2) : rest.slice(0, 1);
  return path.slice(0, at + marker.length) + name.join(sep) + sep;
}

export function bundleLicences(): Plugin {
  let root = '';
  return {
    name: 'maatwerk-bundle-licences',
    apply: 'build',
    configResolved(config) {
      root = config.root;
    },
    generateBundle() {
      const allowed = new Set(productionDirs(root).map((d) => d.toLowerCase()));
      const outside = new Set<string>();
      for (const id of this.getModuleIds()) {
        const dir = packageDir(id);
        if (dir && !allowed.has(dir.toLowerCase())) outside.add(dir);
      }
      if (outside.size > 0)
        this.error(
          `bundled from packages outside the production dependencies (licence not checked): ${[...outside].join(', ')}`,
        );
    },
  };
}
