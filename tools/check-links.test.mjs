// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { anchorsOf, linksOf, slugify } from './check-links.mjs';

test('slugify follows GitHub anchors', () => {
  assert.equal(slugify('2. Working rules'), '2-working-rules');
  assert.equal(
    slugify('Step 55 (2026-12-12, on `step/55-release`): 1.0'),
    'step-55-2026-12-12-on-step55-release-10',
  );
  assert.equal(slugify('See [the spec](x.md) now'), 'see-the-spec-now');
  assert.equal(slugify('Één_twee'), 'één_twee');
});

test('repeated headings get -1, -2; headings in code blocks do not count', () => {
  const a = anchorsOf('# A\n## A\n```\n# B\n```\n### A\n');
  assert.deepEqual([...a].sort(), ['a', 'a-1', 'a-2']);
});

test('links skip inline code and code blocks', () => {
  const text =
    '[x](a.md#b) `[y](no.md)`\n```\n[z](no2.md)\n```\n![img](i.png "t")\n[ref]: ../c.md\n';
  assert.deepEqual(linksOf(text), ['a.md#b', 'i.png', '../c.md']);
});

test('indented fences and prose after a bracket are not links', () => {
  const text =
    '- item\n\n  ```ps\n  [IO.File]::Write("$PWD\\x")\n  ```\n\n  [5, 6]: mean 6,5, SD 1,1\n';
  assert.deepEqual(linksOf(text), []);
});
