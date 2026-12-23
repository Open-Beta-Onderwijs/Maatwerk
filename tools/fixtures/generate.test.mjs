// SPDX-License-Identifier: AGPL-3.0-or-later
// The generator must be deterministic: same name, byte-identical tree.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { exportOpdrachten } from './export-opdrachten.mjs';
import { generate, treeHash } from './generate.mjs';
import { PO_OBSERVATIES, RUBRICS } from './rubrics.mjs';

test('the rubrics name only PO observaties of the fixture', () => {
  assert.equal(RUBRICS.length, 3);
  const po = new Set(PO_OBSERVATIES.map((o) => o.id));
  for (const r of RUBRICS)
    for (const id of [...r.obs_ids, ...r.categories.flatMap((c) => c.obs_ids)])
      assert.ok(po.has(id), `${r.id} names ${id}`);
});

test('the Rust opdracht fixtures match the tiny fixture (node tools/fixtures/export-opdrachten.mjs)', () => {
  assert.deepEqual(exportOpdrachten(undefined, { check: true }), []);
});

/** Every JSON file of one kind in the active year of `school`. */
const readAll = (dir, kind) =>
  fs
    .readdirSync(path.join(dir, '2025-2026', kind))
    .map((f) => JSON.parse(fs.readFileSync(path.join(dir, '2025-2026', kind, f), 'utf8')));

test('`school`: every toets has its own file, and the cases of a school year are there', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'maatwerk-fx-cases-'));
  try {
    generate('school', dir);
    const { students } = JSON.parse(
      fs.readFileSync(path.join(dir, '2025-2026/students-2025-2026.json'), 'utf8'),
    );
    const groups = readAll(dir, 'groups');
    const exams = readAll(dir, 'exams');
    const named = (name) => groups.find((g) => g.name === name);
    const student = (id) => students.find((s) => s.id === id);
    const scores = (sectie, id) =>
      Object.keys(
        JSON.parse(fs.readFileSync(path.join(dir, `2025-2026/scores/${sectie}/${id}.json`), 'utf8'))
          .scores,
      );
    for (const jl of ['1', '2', '3', '4', '5', '6'])
      assert.equal(exams.filter((e) => e.subject === 'bio' && e.jaarlaag === jl).length, 4);
    assert.ok(!students.some((s) => s.jaarlaag === '6' && s.schoolsoort.includes('Havo')));

    const changed = named('5b wisa')
      .student_ids.map(student)
      .filter((s) => s.stamklas === '5d');
    assert.equal(changed.length, 1);
    assert.ok(scores('wi', changed[0].id).every((id) => id === 'wi-5-toets-h2-2025-2026'));

    const nowhere = students.filter((s) => !groups.some((g) => g.student_ids.includes(s.id)));
    assert.deepEqual(
      nowhere.map((s) => [s.id, s.jaarlaag]),
      [['901101', '2']],
    );

    const some = exams.find((e) => e.id === 'wi-5-toets-h3-2025-2026');
    assert.deepEqual(some.groepen, [named('5a wisa').id, named('5b wisa').id]);
    assert.equal(some.volgnummer, 502);

    assert.equal(named('2e nat').student_ids.length, 8);
    assert.ok(!exams.some((e) => e.groepen.includes(named('2e nat').id)));

    const early = named('5b nat')
      .student_ids.map(student)
      .filter((s) => s.jaarlaag === '4');
    assert.equal(early.length, 1);
    assert.equal(scores('nat', early[0].id).length, 4);
    assert.ok(scores('nat', early[0].id).every((id) => id.startsWith('nat-5-')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const manifest = JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));

for (const name of Object.keys(manifest)) {
  test(`fixture '${name}' matches tools/fixtures/manifest.json`, () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), `maatwerk-fx-${name}-`));
    try {
      generate(name, dir);
      assert.deepEqual(treeHash(dir), manifest[name]);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
}
