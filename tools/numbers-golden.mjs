// SPDX-License-Identifier: AGPL-3.0-or-later
// Step 38 review M2: the committed goldens of the list-screen numbers. Writes the `tiny` fixture
// (current format, only the files `maatwerk_core::numbers` reads) and the Rust output
// (`maatwerk-cli numbers`) at four Cijfergemiddelden formats to
// crates/maatwerk-core/tests/fixtures/numbers/, and the `beoordeling` fixture (two marks, other
// cijferbepalingen; M6) at two to numbers-beoordeling/. Two tests keep Rust and the MockApi mirror on them:
// `crates/maatwerk-core/tests/numbers_golden.rs` and `ui/tests/numbers-golden.test.ts`.
// Run from PowerShell (cargo, see CLAUDE.md) after a deliberate change, and say why in the commit:
//
//   node tools/numbers-golden.mjs

import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildCli } from './build-cli.mjs';
import { generate } from './fixtures/generate.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const GOLDENS = path.join(ROOT, 'crates', 'maatwerk-core', 'tests', 'fixtures');
/** r and SE format per case: the default and one of each other method and decimals. */
export const CASES = [
  ['a1', 'a1'],
  ['k0', 'a2'],
  // Review 38 n7: r at a2 and k2, SE at a0 and k1 as well.
  ['a2', 'k1'],
  ['k2', 'a0'],
];
const fmt = (f) => ({ methode: f[0] === 'a' ? 'afronden' : 'afkappen', decimalen: Number(f[1]) });

const cli = buildCli(ROOT);
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'numbers-golden-'));
// Also after a failure (an uncaught error ends the process here too).
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true }));
write('tiny', 'numbers', CASES);
write('beoordeling', 'numbers-beoordeling', CASES.slice(0, 2));

/** Fixture `name` as golden `target`, at these formats. */
function write(name, target, cases) {
  const full = path.join(tmp, target, 'data');
  fs.mkdirSync(full, { recursive: true });
  generate(name, full);

  // Keep what the numbers read: settings, the school years and the rubrics.
  // Built in the temp folder: the committed golden is replaced only when everything worked.
  const fresh = path.join(tmp, target, 'golden');
  const data = path.join(fresh, 'data');
  fs.mkdirSync(data, { recursive: true });
  for (const name of fs.readdirSync(full)) {
    const keep =
      /^\d{4}-\d{4}$/.test(name) ||
      name === 'rubrics' ||
      /^(config|instellingen|school)\.json$/.test(name);
    if (keep) fs.cpSync(path.join(full, name), path.join(data, name), { recursive: true });
  }
  const settings = path.join(data, 'instellingen.json');
  const inst = fs.existsSync(settings) ? JSON.parse(fs.readFileSync(settings, 'utf8')) : {};
  delete inst.gemiddelden;
  fs.writeFileSync(settings, `${JSON.stringify(inst, null, 2)}\n`);

  // Step 46 review m3: the tiny fixture has no upper school. "5x nat" is an upper-school group with
  // the students of 3a nat, and every regular nat test counts for the SE, so the golden holds SE
  // averages, the SE group stats and the SE distribution (seHistogram) at both formats.
  for (const year of fs.readdirSync(data).filter((n) => /^\d{4}-\d{4}$/.test(n))) {
    const groups = path.join(data, year, 'groups');
    const base = path.join(groups, `3a-nat-${year}.json`);
    if (!fs.existsSync(base)) continue;
    const id = `5x-nat-${year}`;
    const group = {
      ...JSON.parse(fs.readFileSync(base, 'utf8')),
      id,
      name: '5x nat',
      jaarlaag: '5',
    };
    fs.writeFileSync(path.join(groups, `${id}.json`), `${JSON.stringify(group, null, 2)}\n`);
    const exams = path.join(data, year, 'exams');
    for (const f of fs.readdirSync(exams)) {
      const file = path.join(exams, f);
      const e = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (e.subject !== 'nat' || e.kind === 'po' || e.diagnostic || e.parent_id) continue;
      fs.writeFileSync(file, `${JSON.stringify({ ...e, type: 'pta', weging_se: 1 }, null, 2)}\n`);
    }
  }

  if (name === 'beoordeling') addClasses(data);

  const years = fs.readdirSync(data).filter((n) => /^\d{4}-\d{4}$/.test(n));
  for (const [r, se] of cases) {
    // The CLI reads the format from the data folder: run it on a copy with the format set.
    const work = path.join(tmp, target, `${r}-${se}`);
    fs.cpSync(data, work, { recursive: true });
    fs.writeFileSync(
      path.join(work, 'instellingen.json'),
      `${JSON.stringify({ ...inst, gemiddelden: { r: fmt(r), se: fmt(se) } }, null, 2)}\n`,
    );
    // The CLI opens only an encrypted folder (step 54b); the golden folder stays plain.
    const sealed = `${work}-sealed`;
    execFileSync(cli, ['encrypt', work, sealed, '--test-key'], { stdio: 'ignore' });
    const out = path.join(fresh, 'expected', `${r}-${se}`);
    fs.mkdirSync(out, { recursive: true });
    for (const year of years) {
      const vakken = new Set();
      const dir = path.join(data, year, 'exams');
      for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) {
        const subject = JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')).subject;
        if (subject) vakken.add(subject);
      }
      for (const vak of [...vakken].sort()) {
        const json = execFileSync(cli, [
          'numbers',
          sealed,
          '--year',
          year,
          '--vak',
          vak,
        ]).toString();
        fs.writeFileSync(path.join(out, `${year}-${vak}.json`), json.replace(/\r\n/g, '\n'));
      }
    }
  }
  // The encrypt above needs the marker of the 0.47 format; nothing reads it in the golden, which
  // stays without it, so a run that changes no number changes no file.
  const config = path.join(data, 'config.json');
  const { genormaliseerd: _, ...rest } = JSON.parse(fs.readFileSync(config, 'utf8'));
  fs.writeFileSync(config, `${JSON.stringify(rest, null, 2)}\n`);
  const golden = path.join(GOLDENS, target);
  fs.rmSync(golden, { recursive: true, force: true });
  fs.cpSync(fresh, golden, { recursive: true });
  console.log(`golden written to ${path.relative(ROOT, golden)}`);
}

/**
 * The students who show which marks count (M6 decisions 80 to 82; review M6.2 m3): in classes of
 * two vakken at different levels, in two classes of one vak, in none (with and without a
 * schoolsoort), and in a class of another level last year, with an SE-toets with two marks.
 */
function addClasses(data) {
  const [year, before] = ['2025-2026', '2024-2025'];
  const file = (...parts) => path.join(data, ...parts);
  const read = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  const write = (f, v) => {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, `${JSON.stringify(v, null, 2)}\n`);
  };
  const [twoVakken, twoClasses, soort, nothing] = ['916011', '916007', '916013', '916014'];

  const group = (klas, y = year) => file(y, 'groups', `${klas}-wis-${year}.json`);
  const havo = read(group('2h'));
  const vwo = read(group('2v'));
  const without = vwo.student_ids.filter((id) => id !== soort && id !== nothing);
  write(group('2v'), { ...vwo, student_ids: [...without, twoClasses] });
  const other = { ...havo, id: `2h-wib-${year}`, name: '2h wiB', vak: '1025' };
  write(file(year, 'groups', `${other.id}.json`), { ...other, student_ids: [twoVakken, '916008'] });
  const list = read(file(year, `students-${year}.json`));
  for (const s of list.students) if (s.id === nothing) s.schoolsoort = [];
  write(file(year, `students-${year}.json`), list);

  const exams = fs.readdirSync(file(year, 'exams')).map((f) => read(file(year, 'exams', f)));
  const two = exams.find((e) => e.title === 'H6 Twee cijfers');
  const add = (y, id, groep, vak) => {
    const extra = { id, title: id, type: 'pta', weging_se: 1, vakken: [vak], groepen: [groep] };
    write(file(y, 'exams', `${id}.json`), { ...two, ...extra, volgnummer: 290 });
  };
  add(year, 'se-wib', other.id, '1025');
  add(before, 'se-vorig-jaar', havo.id, havo.vak);
  write(file(before, 'groups', `${havo.id}.json`), { ...havo, student_ids: [twoVakken, soort] });
  write(file(before, `students-${before}.json`), {
    students: list.students.filter((s) => [twoVakken, soort, nothing].includes(s.id)),
  });
  const scores = (y, id) => file(y, 'scores', 'wi', `${id}.json`);
  for (const id of [twoVakken, '916008', soort, nothing]) {
    const rec = read(scores(year, id));
    const points = rec.scores[two.id];
    if (id === twoVakken || id === '916008') {
      rec.scores['se-wib'] = points;
      write(scores(year, id), rec);
    }
    write(scores(before, id), { student_id: id, scores: { 'se-vorig-jaar': points } });
  }
}
