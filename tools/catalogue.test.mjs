// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { grepFor, parseArgs } from './catalogue.mjs';
import { pairShots, readIndex, renderPage } from './catalogue-compare.mjs';

test('catalogue: --views and --out, the rest goes to Playwright', () => {
  assert.deepEqual(parseArgs(['--views', 'toetsen, @po', '--out=x/y', '--headed']), {
    views: ['toetsen', 'po'],
    out: 'x/y',
    rest: ['--headed'],
  });
  assert.deepEqual(parseArgs([]), { views: [], out: null, rest: [] });
  assert.throws(() => parseArgs(['--out']), /needs a value/);
  assert.throws(() => parseArgs(['--views', 'a|b']), /not a section tag/);
});

test('catalogue: the grep keeps the reset section and matches whole tags', () => {
  assert.equal(grepFor([]), null);
  const re = new RegExp(grepFor(['po', 'toetsen']));
  assert.ok(re.test('reset @reset'));
  assert.ok(re.test('Docent: Praktische opdracht (PO) @po'));
  assert.ok(re.test('Docent: Toetsen @toetsen'));
  assert.ok(!re.test('Docent: Opdrachten @opdrachten'));
  assert.ok(!re.test('x @portaal'));
});

test('catalogue-compare: pairs by name, not by number', () => {
  const before = readIndex('001  A › x\n002  A › gone\n003  B › y\n');
  const after = readIndex('001  A › x\n002  B › y\n003  B › new\n\n');
  assert.deepEqual(pairShots(before, after), [
    { name: 'A › x', before: '001.png', after: '001.png' },
    { name: 'B › y', before: '003.png', after: '002.png' },
    { name: 'B › new', before: null, after: '003.png' },
    { name: 'A › gone', before: '002.png', after: null },
  ]);
});

test('catalogue-compare: the page escapes names and links both folders', () => {
  const html = renderPage([{ name: 'a <b>', before: '001.png', after: null }], 'before', 'after');
  assert.match(html, /a &lt;b&gt;/);
  assert.match(html, /src="before\/001.png"/);
  assert.match(html, /geen shot/);
});
