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
    // Natuurkunde starts in klas 2 and scheikunde in klas 3; no toets overwrote another one.
    const jaarlagen = (sectie) =>
      [...new Set(exams.filter((e) => e.subject === sectie).map((e) => e.jaarlaag))].sort();
    assert.deepEqual(jaarlagen('wi'), ['1', '2', '3', '4', '5', '6']);
    assert.deepEqual(jaarlagen('nat'), ['2', '3', '4', '5', '6']);
    assert.deepEqual(jaarlagen('schk'), ['3', '4', '5', '6']);
    assert.ok(!students.some((s) => s.jaarlaag === '6' && s.schoolsoort.includes('Havo')));

    // Points above the maximum, or no number: only the three typed on purpose.
    const typed = [];
    const outside = [];
    for (const sectie of ['nat', 'bio', 'schk', 'wi', 'kt'])
      for (const s of students) {
        const file = path.join(dir, `2025-2026/scores/${sectie}/${s.id}.json`);
        if (!fs.existsSync(file)) continue;
        for (const [id, points] of Object.entries(
          JSON.parse(fs.readFileSync(file, 'utf8')).scores,
        )) {
          const exam = exams.find((e) => e.id === id);
          assert.ok(exam, id);
          if (!exam.groepen.some((g) => groups.find((x) => x.id === g).student_ids.includes(s.id)))
            outside.push(`${sectie}-${exam.jaarlaag}`);
          for (const q of exam.questions) {
            const v = points[q.id];
            if (v !== undefined && v !== 'N' && !(typeof v === 'number' && v <= q.max_points))
              typed.push(v);
          }
        }
      }
    assert.equal(typed.length, 3);
    // Only who changed group (wiskunde B) and the eight of `2e nat`.
    assert.deepEqual([...new Set(outside)].sort(), ['nat-2', 'wi-5']);

    // Everyone was one klas lower last year, but for klas 1 and one who stayed down a year.
    const before = new Map(
      JSON.parse(
        fs.readFileSync(path.join(dir, '2024-2025/students-2024-2025.json'), 'utf8'),
      ).students.map((s) => [s.id, s]),
    );
    const known = students.filter((s) => before.has(s.id));
    assert.equal(known.length, students.filter((s) => s.jaarlaag !== '1').length - 1);
    assert.ok(known.every((s) => s.achternaam === before.get(s.id).achternaam));
    assert.equal(known.filter((s) => s.jaarlaag === before.get(s.id).jaarlaag).length, 1);

    // The named cases (docs/testing.md).
    const wisB = named('5h wisb1').student_ids;
    const changed = named('5h wisa1').student_ids.filter((id) =>
      scores('wi', id).some((e) => e.startsWith('wi-5-b-')),
    );
    assert.equal(changed.length, 1);
    assert.ok(!wisB.includes(changed[0]));

    const nowhere = students.filter((s) => !groups.some((g) => g.student_ids.includes(s.id)));
    assert.deepEqual(
      nowhere.map((s) => [s.id, s.jaarlaag]),
      [['901101', '2']],
    );

    const some = exams.find((e) => e.id === 'wi-5-ac-toets-h2-2025-2026');
    assert.ok(some.groepen.every((id) => id.includes('wisa')));
    assert.equal(some.volgnummer, 502);

    assert.equal(named('2e nat').student_ids.length, 8);
    assert.ok(!exams.some((e) => e.groepen.includes(named('2e nat').id)));

    const early = named('5h nat1')
      .student_ids.map(student)
      .filter((s) => s.jaarlaag === '4');
    assert.equal(early.length, 1);
    assert.ok(scores('nat', early[0].id).length >= 2);
    assert.ok(scores('nat', early[0].id).every((id) => id.startsWith('nat-5-')));

    // Resits have the category and number of their original, and students.
    const resits = exams.filter((e) => e.parent_id);
    assert.equal(resits.length, 6);
    for (const e of resits) {
      const original = exams.find((x) => x.id === e.parent_id);
      assert.deepEqual(
        [e.jaarlaag, e.volgnummer, e.groepen],
        [original.jaarlaag, original.volgnummer, original.groepen],
      );
      assert.ok(
        students.some(
          (s) =>
            fs.existsSync(path.join(dir, `2025-2026/scores/${e.subject}/${s.id}.json`)) &&
            scores(e.subject, s.id).includes(e.id),
        ),
        e.id,
      );
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

const manifest = JSON.parse(fs.readFileSync(new URL('./manifest.json', import.meta.url), 'utf8'));

// The `demo` tree takes seconds to write: demo.test.mjs checks the hash of the one it makes (M1.1 n7).
for (const name of Object.keys(manifest).filter((n) => n !== 'demo')) {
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
