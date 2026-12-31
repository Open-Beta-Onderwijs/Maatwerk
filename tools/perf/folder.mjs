// SPDX-License-Identifier: AGPL-3.0-or-later
// The large plain folder of docs/perf.md "Onderwerpen and combinations": the `school` fixture, with
//   - 60 more onderwerpen in the lists of natuurkunde, linked to every question of natuurkunde;
//   - 120 more opdrachten of natuurkunde with three onderwerpen each;
//   - a third school year, that of today: the newest one again, under another name.
// Synthetic; the same every time, but for the name of the third year. Then seal it with `maatwerk-cli encrypt`.
//
//   node tools/perf/folder.mjs <new folder>

import fs from 'node:fs';
import path from 'node:path';
import { generate } from '../fixtures/generate.mjs';

const root = process.argv[2];
if (!root || fs.existsSync(root)) {
  console.error('usage: node tools/perf/folder.mjs <new folder>');
  process.exit(2);
}
generate('school', root);

const at = (...p) => path.join(root, ...p);
const read = (file) => JSON.parse(fs.readFileSync(file, 'utf8'));
const write = (file, data) => fs.writeFileSync(file, `${JSON.stringify(data, null, 2)}\n`);
const NIEUW = 60;
const LAST = '2025-2026';

/** Adds onderwerpen to a list; the ids of all that are not archived. */
function meer(naam, letter) {
  const file = at('eindtermen', `${naam}.json`);
  const lijst = read(file);
  const onder = [...new Set(lijst.onderwerpen.map((o) => o.onder))];
  for (let i = 0; i < NIEUW; i++) {
    const nr = String(i).padStart(4, '0');
    lijst.onderwerpen.push({
      id: `ow-mg7f3${letter}00-px${nr}`,
      onder: onder[i % onder.length],
      naam: `Onderwerp ${i + 1}`,
    });
  }
  write(file, lijst);
  return lijst.onderwerpen.filter((o) => !o.archief).map((o) => o.id);
}
const havo = meer('1023_havo', 'a');
const vwo = meer('1023_vwo', 'b');

let n = 0;
for (const year of ['2024-2025', LAST])
  for (const name of fs.readdirSync(at(year, 'exams')).filter((f) => f.startsWith('nat-'))) {
    const exam = read(at(year, 'exams', name));
    if (exam.kind !== 'toets') continue;
    for (const q of exam.questions) {
      n++;
      q.onderwerpen = [
        ...(exam.schoolsoort.includes('Havo') ? [havo[n % havo.length]] : []),
        ...(exam.schoolsoort.some((s) => s !== 'Havo') ? [vwo[n % vwo.length]] : []),
      ];
    }
    write(at(year, 'exams', name), exam);
  }

const bron = at('opdrachten', 'opdracht_1756713600201');
for (let i = 0; i < 120; i++) {
  const id = `opdracht_${1756713700000 + i}`;
  fs.cpSync(bron, at('opdrachten', id), { recursive: true });
  const file = at('opdrachten', id, 'opdracht.json');
  const ids = [0, 7, 19].map((k) => (i % 2 ? vwo : havo)[(i + k) % havo.length]);
  write(file, { ...read(file), id, naam: `Opdracht ${i + 1}`, vakken: ['1023'], onderwerpen: ids });
}

// The current school year, as the app counts it: from 1 August.
const now = new Date();
const from = now.getFullYear() - (now.getMonth() < 7 ? 1 : 0);
const year = `${from}-${from + 1}`;
if (year !== LAST) {
  fs.cpSync(at(LAST), at(year), { recursive: true });
  const rename = (dir) => {
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      const old = path.join(dir, e.name);
      if (e.isDirectory()) rename(old);
      else {
        const text = fs.readFileSync(old, 'utf8').replaceAll(LAST, year);
        fs.rmSync(old);
        fs.writeFileSync(path.join(dir, e.name.replaceAll(LAST, year)), text);
      }
    }
  };
  rename(at(year));
  write(at('config.json'), { ...read(at('config.json')), activeYear: year });
}
console.log(`${n} questions with onderwerpen; years 2024-2025, ${LAST} and ${year}`);
