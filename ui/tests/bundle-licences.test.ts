// SPDX-License-Identifier: AGPL-3.0-or-later

// The bundle licence check's package lookup (review 42 m6): if it returned null for every id,
// the check would pass silently on that platform.

import { join, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { packageDir } from '../vite/bundle-licences';

const root = resolve('/proj/ui');
const nm = (...parts: string[]) => join(root, 'node_modules', ...parts);

describe('packageDir (review 42 m6)', () => {
  it('finds the package folder of a plain and a scoped package', () => {
    expect(packageDir(nm('chart.js', 'dist', 'chart.js'))).toBe(nm('chart.js') + sep);
    expect(packageDir(nm('@codemirror', 'view', 'dist', 'index.js'))).toBe(
      nm('@codemirror', 'view') + sep,
    );
  });

  it('takes the innermost node_modules', () => {
    const id = nm('a', 'node_modules', '@s', 'b', 'lib', 'x.js');
    expect(packageDir(id)).toBe(nm('a', 'node_modules', '@s', 'b') + sep);
  });

  it('ignores a ?query and a \\0 virtual prefix', () => {
    expect(packageDir(`${nm('pkg', 'index.js')}?commonjs-proxy`)).toBe(nm('pkg') + sep);
    expect(packageDir(`\0${nm('pkg', 'index.js')}`)).toBe(nm('pkg') + sep);
  });

  it('is null outside node_modules (app code, virtual modules)', () => {
    expect(packageDir(join(root, 'src', 'main.ts'))).toBeNull();
    expect(packageDir('\0virtual:maatwerk-grades-wasm')).toBeNull();
  });

  it.runIf(process.platform === 'win32')('reads Vite ids with forward slashes on Windows', () => {
    const id = nm('chart.js', 'dist', 'chart.js').replaceAll('\\', '/');
    expect(packageDir(id)).toBe(nm('chart.js') + sep);
  });
});
