// SPDX-License-Identifier: AGPL-3.0-or-later
// Checks on the `demo` fixture (PLAN.md M1.1 sub-task a, decisions 30-37), and that it is the one of
// tools/fixtures/manifest.json: same seed, same bytes (generate.test.mjs does the other fixtures).

import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after, before, test } from 'node:test';
import {
  BOVENBOUW_TOPICS,
  DOCENTEN,
  OBSERVATIES,
  ONDERBOUW_TOPICS,
  OPDRACHTEN,
} from './demo-content.mjs';
import { PERIODES, TOETS_ONDERWERPEN } from './demo-onderwerpen.mjs';
import { BEOORDELING, DEMO_YEARS, buildDemo, generateDemo, gradeEstimate } from './demo.mjs';
import { treeHash } from './generate.mjs';

const model = buildDemo();
const VWO = new Set(['V', 'G']);
let root;
const read = (rel) => JSON.parse(fs.readFileSync(path.join(root, rel), 'utf8'));
const groupFiles = (year) =>
  fs.readdirSync(path.join(root, year, 'groups')).map((f) => read(`${year}/groups/${f}`));

before(() => {
  root = fs.mkdtempSync(path.join(os.tmpdir(), 'maatwerk-demo-'));
  generateDemo(root, model);
});
after(() => fs.rmSync(root, { recursive: true, force: true }));

test("fixture 'demo' matches tools/fixtures/manifest.json", () => {
  const manifest = JSON.parse(
    fs.readFileSync(path.join(import.meta.dirname, 'manifest.json'), 'utf8'),
  );
  assert.deepEqual(treeHash(root), manifest.demo);
});

test('the current year is 2026-2027, with the five years before it', () => {
  assert.deepEqual(read('config.json').activeYear, '2026-2027');
  for (const y of DEMO_YEARS) assert.ok(fs.existsSync(path.join(root, y, `students-${y}.json`)), y);
  assert.equal(DEMO_YEARS.length, 6);
});

test('group and stamklas names follow decisions 31, 36 and 37', () => {
  for (const year of DEMO_YEARS) {
    const names = groupFiles(year)
      .map((g) => g.name)
      .sort();
    const want = [
      ...[1, 2].flatMap((jl) =>
        ['H', 'H', 'HV', 'V', 'V', 'G'].map((p, i) => `${p}${jl}${'ABCDEF'[i]}wi`),
      ),
      ...['H3A', 'H3B', 'V3C', 'V3D', 'G3E'].map((k) => `${k}wi`),
      ...[4, 5].flatMap((jl) => ['wisa1', 'wisa2', 'wisb3'].map((s) => `H${jl}${s}`)),
      ...[4, 5, 6].flatMap((jl) =>
        ['wisa1', 'wisa2', 'wisb3', 'wisb4', 'wisc5', 'wisd6'].map((s) => `VG${jl}${s}`),
      ),
    ].sort();
    assert.deepEqual(names, want, year);
    for (const s of read(`${year}/students-${year}.json`).students) {
      const jl = Number(s.jaarlaag);
      const re =
        jl <= 2
          ? /^(H|HV|V|G)[12][A-F]$/
          : jl === 3
            ? /^(H3[AB]|V3[CD]|G3E)$/
            : /^(H[45][A-C]|V[456][AB]|G[456]A)$/;
      assert.match(s.stamklas, re, `${year} ${s.id}`);
      assert.ok(s.stamklas.includes(s.jaarlaag), `${year} ${s.id} ${s.stamklas}`);
    }
  }
});

test('wiskunde groups carry their vak; no group mixes havo and vwo in the bovenbouw', () => {
  for (const year of DEMO_YEARS)
    for (const g of groupFiles(year)) {
      assert.equal(g.subject, 'wi');
      const jl = Number(g.jaarlaag);
      if (jl <= 3) assert.equal(g.vak, 'x-wisob', g.name);
      else {
        const letter = g.name.match(/wis([abcd])/)[1];
        assert.equal(g.vak, { a: '1024', b: '1025', c: '1026', d: '1027' }[letter], g.name);
        const havo = g.schoolsoort.includes('Havo');
        assert.ok(havo ? g.schoolsoort.length === 1 : !g.schoolsoort.includes('Havo'), g.name);
      }
    }
});

test('every bovenbouw student is in exactly one of A, B, C; D only with B and only on vwo', () => {
  for (const year of model.years) {
    for (const s of year.snapshot.filter((x) => Number(x.jaarlaag) >= 4)) {
      assert.ok(['A', 'B', 'C'].includes(s.wis), `${year.name} ${s.id} ${s.wis}`);
      if (s.level === 'H') assert.notEqual(s.wis, 'C', `${year.name} ${s.id} C on havo`);
      if (s.d) assert.ok(s.wis === 'B' && VWO.has(s.level), `${year.name} ${s.id} D`);
      const groups = year.groups.filter((g) => g.student_ids.includes(s.id));
      const abc = groups.filter((g) => ['A', 'B', 'C'].includes(g.wis));
      assert.equal(abc.length, 1, `${year.name} ${s.id} in ${groups.map((g) => g.name)}`);
      assert.equal(groups.length, s.d ? 2 : 1, `${year.name} ${s.id}`);
    }
    for (const s of year.snapshot.filter((x) => Number(x.jaarlaag) <= 3)) {
      const groups = year.groups.filter((g) => g.student_ids.includes(s.id));
      assert.deepEqual(
        groups.map((g) => g.name),
        [`${s.stamklas}wi`],
        `${year.name} ${s.id}`,
      );
    }
  }
});

test('there is no havo 6, and the year files hold only that year’s students', () => {
  for (const year of model.years) {
    assert.ok(!year.snapshot.some((s) => s.level === 'H' && s.jaarlaag === '6'), year.name);
    const ids = year.snapshot.map((s) => s.id);
    assert.equal(new Set(ids).size, ids.length, `${year.name}: a student twice`);
  }
});

const KINDS = new Set([
  'up',
  'repeat',
  'leave',
  'diploma',
  'hv-havo',
  'hv-vwo',
  'havo-vwo',
  'vwo-havo',
  'gym-vwo',
  'intake',
  'instroom',
  'instroom-vmbo',
]);

test('every move between years is one of decision 32’s and matches the next year', () => {
  for (const m of model.moves) {
    assert.ok(KINDS.has(m.kind), m.kind);
    const next = model.years[m.y + 1].snapshot.find((s) => s.id === m.id);
    if (m.kind === 'leave' || m.kind === 'diploma') {
      assert.equal(next, undefined, `${m.id} left but is still there`);
      continue;
    }
    assert.ok(next, `${m.id} ${m.kind} missing in ${DEMO_YEARS[m.y + 1]}`);
    assert.equal(next.jaarlaag, String(m.to.jl));
    assert.equal(next.level, m.to.level);
    const { from, to } = m;
    switch (m.kind) {
      case 'up':
        assert.ok(to.jl === from.jl + 1 && to.level === from.level, JSON.stringify(m));
        break;
      case 'repeat':
        assert.deepEqual(to, from);
        break;
      case 'diploma':
        break;
      case 'hv-havo':
      case 'hv-vwo':
        assert.ok(from.level === 'HV' && from.jl === 2 && to.jl === 3);
        break;
      case 'havo-vwo':
        assert.ok(from.level === 'H' && to.level === 'V');
        assert.ok(from.jl <= 2 ? to.jl === from.jl + 1 : from.jl === 5 && to.jl === 5);
        break;
      case 'vwo-havo':
        assert.ok(VWO.has(from.level) && to.level === 'H' && to.jl === Math.min(from.jl + 1, 5));
        break;
      case 'gym-vwo':
        assert.ok(from.level === 'G' && to.level === 'V' && to.jl === from.jl + 1);
        break;
      case 'intake':
        assert.equal(to.jl, 1);
        break;
      case 'instroom-vmbo':
        assert.ok(to.level === 'H' && to.jl === 4);
        break;
    }
  }
  // Everyone in a later year came from somewhere.
  for (let y = 1; y < model.years.length; y++)
    for (const s of model.years[y].snapshot)
      assert.ok(
        model.moves.some((m) => m.id === s.id && m.y === y - 1),
        `${s.id} appears in ${DEMO_YEARS[y]} without a move`,
      );
});

test('havo to vwo is rare; vwo to havo follows a low wiskunde average', () => {
  const up = model.moves.filter((m) => m.kind === 'havo-vwo');
  assert.ok(up.length <= 3, `${up.length} havo to vwo moves`);
  for (const m of model.moves.filter((x) => x.kind === 'vwo-havo'))
    assert.ok(m.avg < 4.8, `${m.id} moved down with ${m.avg.toFixed(2)}`);
  // The kinds the decision names all occur.
  const seen = new Set(model.moves.map((m) => m.kind));
  for (const k of KINDS) if (k !== 'havo-vwo') assert.ok(seen.has(k), `no ${k} move`);
});

test('nobody repeats twice in a row; about 3% repeat a year', () => {
  for (const m of model.moves.filter((x) => x.kind === 'repeat')) {
    const before = model.moves.find((x) => x.id === m.id && x.y === m.y - 1);
    assert.notEqual(before?.kind, 'repeat', `${m.id} repeated twice`);
  }
  const stay = model.moves.filter((m) => m.from);
  const rate = stay.filter((m) => m.kind === 'repeat').length / stay.length;
  assert.ok(rate > 0.01 && rate < 0.045, `repeat rate ${rate}`);
});

test('group sizes are in range (decision 35)', () => {
  for (const year of model.years)
    for (const g of year.groups) {
      const n = g.student_ids.length;
      const [lo, hi] =
        g.kind === 'class' ? [20, 36] : g.wis === 'C' || g.wis === 'D' ? [5, 20] : [12, 28];
      assert.ok(n >= lo && n <= hi, `${year.name} ${g.name}: ${n}`);
    }
});

test('the current year is scored up to period 2; later exams are planned but empty', () => {
  const year = model.years.at(-1);
  const scored = new Set();
  for (const r of year.records.values()) for (const id of Object.keys(r.scores)) scored.add(id);
  for (const e of year.exams) {
    const has = scored.has(e.id);
    if (Number(e.periode) > 2) assert.ok(!has, `${e.id} periode ${e.periode} has scores`);
    else assert.ok(has, `${e.id} periode ${e.periode} has no scores`);
  }
});

test('every exam has its groups, its vakken, its number and a resit only of a scored original', () => {
  for (const year of DEMO_YEARS) {
    const exams = fs
      .readdirSync(path.join(root, year, 'exams'))
      .map((f) => read(`${year}/exams/${f}`));
    const ids = new Set(exams.map((e) => e.id));
    const groups = new Map(groupFiles(year).map((g) => [g.id, g]));
    const numbers = new Set();
    for (const e of exams) {
      assert.ok(e.vakken.length && e.groepen.length, e.id);
      for (const id of e.groepen) assert.ok(e.vakken.includes(groups.get(id).vak), `${e.id} ${id}`);
      if (!e.parent_id) {
        const nr = [e.schoolsoort, e.vakken, e.volgnummer].join('|');
        assert.ok(!numbers.has(nr), `${e.id}: ${nr} twice`);
        numbers.add(nr);
      }
      // The badge says the schoolsoort, jaarlaag and vak (M3 decision 55).
      assert.match(e.title, /^([1-3]\.\d|T\d|PO) /, e.id);
      if (e.parent_id) assert.ok(ids.has(e.parent_id), e.id);
      if (e.kind === 'po') {
        assert.equal(e.rubric_id, 'rubric-demo-wiskunde-po');
        const members = e.projectgroepen.flatMap((p) => p.student_ids);
        assert.equal(new Set(members).size, members.length, `${e.id}: a student in two groups`);
      }
    }
  }
});

test('observaties fit the toets, and the onderbouw has the most (M3 decision 115)', () => {
  const byId = new Map(OBSERVATIES.map((o) => [o.id, o]));
  const known = new Set(
    [ONDERBOUW_TOPICS, ...Object.values(BOVENBOUW_TOPICS)].flatMap((t) => Object.values(t).flat()),
  );
  for (const o of OBSERVATIES)
    for (const topic of [...(o.topics ?? []), ...(o.not ?? [])])
      assert.ok(known.has(topic), `${o.id}: no toets has the topic ${topic}`);
  // `1.3 Verhoudingen`, `T2 Statistiek — HERKANSING`: the topic only.
  const topicOf = (e) => e.title.replace(/^\S+ /, '').replace(/ — [A-Z]+$/, '');
  const rate = (y, upper) => {
    let results = 0;
    let withObs = 0;
    const year = model.years[y];
    const exams = new Map(year.exams.map((e) => [e.id, e]));
    for (const rec of year.records.values())
      for (const id of Object.keys(rec.scores)) {
        const e = exams.get(id);
        const obs = rec.observations[id] ?? [];
        if (e.kind !== 'toets' || Number(e.jaarlaag) >= 4 !== upper) continue;
        results++;
        if (obs.length) withObs++;
        assert.ok(obs.length <= 3, `${id}: ${obs.length} observaties`);
        for (const o of obs) assert.ok(e.obs_ids.includes(o), `${id} has ${o}, not offered`);
      }
    return withObs / results;
  };
  for (const [y, year] of model.years.entries()) {
    assert.ok(rate(y, false) > 0.6, `${year.name}: ${rate(y, false)} in the onderbouw`);
    assert.ok(rate(y, false) > rate(y, true) + 0.15, year.name);
    for (const e of year.exams.filter((x) => x.kind === 'toets')) {
      const offered = e.obs_ids.map((id) => byId.get(id));
      for (const o of offered) {
        assert.ok(!o.jaarlagen.length || o.jaarlagen.includes(e.jaarlaag), `${e.id} ${o.id}`);
        assert.ok(!o.topics || o.topics.includes(topicOf(e)), `${e.id} ${o.id}`);
      }
      // Of every kind of skill (M5 decision 183), and the one for good work.
      for (const cat of ['gedrag', 'basis', 'metacognitief', 'vakspecifiek'])
        assert.ok(
          offered.some((o) => o.cat === cat),
          `${e.id}: no ${cat}`,
        );
      assert.ok(e.obs_ids.includes('obs-demo-netjes'), e.id);
    }
  }
});

test('an observatie is true for the student who gets it (M5 decision 195)', () => {
  const byId = new Map(OBSERVATIES.map((o) => [o.id, o]));
  const late = new Map(); // school year -> how many ran out of time
  for (const year of model.years) {
    const exams = new Map(year.exams.map((e) => [e.id, e]));
    for (const rec of year.records.values())
      for (const [id, scores] of Object.entries(rec.scores)) {
        const e = exams.get(id);
        const obs = rec.observations[id] ?? [];
        if (e.kind !== 'toets') continue;
        const lost = (q) => (Number(scores[q.id]) || 0) < q.max_points;
        if (obs.includes('obs-demo-tijd')) {
          late.set(year.name, (late.get(year.name) ?? 0) + 1);
          for (const q of e.questions.slice(-2))
            assert.equal(
              scores[q.id],
              'N',
              `${id} ${rec.student_id}: the last questions are not empty`,
            );
        }
        const found = obs.map((o) => byId.get(o));
        // Good work stands alone, and a skill that went wrong cost points in its RTTI category.
        if (found.some((o) => o.weak === 0))
          assert.equal(found.length, 1, `${id} ${rec.student_id}`);
        for (const o of found.filter((x) => x.weak > 0 && x.cat !== 'gedrag'))
          assert.ok(
            e.questions.some((q) => q.rtti === o.rtti && lost(q)),
            `${id} ${rec.student_id}: ${o.id} without a lost point`,
          );
      }
  }
  for (const year of model.years) assert.ok(late.get(year.name) >= 5, `${year.name}: too few`);
});

test('the observaties about an onderwerp are those of an opdracht about it (M5 decision 184)', () => {
  const bound = OBSERVATIES.filter((o) => o.cat === 'onderwerp').map((o) => o.id);
  assert.ok(bound.length <= 8, `${bound.length}`);
  for (const o of OBSERVATIES) if (o.cat === 'onderwerp') assert.ok(o.topics, o.id);
  const known = new Set(OBSERVATIES.map((o) => o.id));
  const used = OPDRACHTEN.flatMap((o) => {
    for (const id of o.obs) assert.ok(known.has(id), `${o.naam}: ${id}`);
    const mine = o.obs.filter((id) => bound.includes(id));
    assert.ok(mine.length <= 1, `${o.naam}: ${mine}`);
    if (mine.length) assert.ok(o.onderwerpen.length, o.naam);
    return mine;
  });
  assert.deepEqual([...used].sort(), [...bound].sort());
});

test('onderbouw exams per schoolsoort kind: havo, havo/vwo (klas 1-2), vwo with gymnasium (decision 38)', () => {
  const key = (s) => [...s].sort().join('+');
  for (const year of model.years) {
    for (const jl of ['1', '2', '3']) {
      const kinds = new Set(
        year.exams
          .filter((e) => e.jaarlaag === jl && e.vakken[0] === 'x-wisob' && !e.parent_id)
          .map((e) => key(e.schoolsoort)),
      );
      const want = ['Havo', ...(jl === '3' ? [] : ['Havo+Vwo']), 'Gymnasium+Vwo'];
      assert.deepEqual([...kinds].sort(), want.sort(), `${year.name} klas ${jl}`);
    }
    // Every class group takes only the exams of its own schoolsoort.
    for (const g of year.groups.filter((g) => g.kind === 'class')) {
      const own = year.exams.filter((e) => !e.parent_id && e._groups(g));
      assert.ok(own.length > 0, `${year.name} ${g.name}`);
      const vg = g.level === 'V' || g.level === 'G';
      for (const e of own)
        assert.equal(
          key(e.schoolsoort),
          vg ? 'Gymnasium+Vwo' : key(g.schoolsoort),
          `${g.name} ${e.id}`,
        );
    }
  }
});

test('the school has a logo, and a watermark in full black for the template to lighten (M3 decision 117)', () => {
  const school = read('school.json');
  const svg = (rel) => fs.readFileSync(path.join(root, rel), 'utf8');
  for (const rel of [school.logo, school.watermerk]) {
    assert.match(svg(rel), /<svg [^>]*viewBox=/);
    // Our own drawing: no text (fonts), no picture and nothing from elsewhere.
    assert.doesNotMatch(svg(rel), /<text|<image|href=/);
  }
  const colours = new Set(svg(school.watermerk).match(/#[0-9a-f]{3,6}/gi));
  assert.deepEqual([...colours], ['#000000']);
});

test('every toets has only groups that take it, with scores in each (M3 decision 118)', () => {
  const key = (s) => [...s].sort().join('+');
  // Vwo and gymnasium take their toetsen together; a havo/vwo class has its own.
  const VG = ['Vwo', 'Gymnasium'];
  const taken = (soorten) => (key(soorten) === 'Havo' || soorten.length > 1 ? soorten : VG);
  for (const year of DEMO_YEARS) {
    const groups = groupFiles(year);
    const exams = fs
      .readdirSync(path.join(root, year, 'exams'))
      .map((f) => read(`${year}/exams/${f}`));
    const scored = new Map();
    for (const f of fs.readdirSync(path.join(root, year, 'scores/wi'))) {
      const rec = read(`${year}/scores/wi/${f}`);
      for (const id of Object.keys(rec.scores))
        scored.set(id, (scored.get(id) ?? new Set()).add(rec.student_id));
    }
    for (const e of exams) {
      // Not a havo group on a havo/vwo toets or the other way round, and none left out.
      const takers = groups.filter(
        (g) =>
          g.jaarlaag === e.jaarlaag &&
          e.vakken.includes(g.vak) &&
          key(taken(g.schoolsoort)) === key(e.schoolsoort),
      );
      assert.deepEqual([...e.groepen].sort(), takers.map((g) => g.id).sort(), `${year} ${e.id}`);
      if (year === DEMO_YEARS.at(-1) && Number(e.periode) > 2) continue;
      const made = scored.get(e.id);
      assert.ok(made?.size, `${year} ${e.id}: no scores`);
      // A resit is for some students; every other toets has scores in each of its groups.
      if (!e.parent_id)
        for (const g of takers)
          assert.ok(
            g.student_ids.some((id) => made.has(id)),
            `${year} ${e.id}: ${g.name} is empty`,
          );
    }
  }
});

test('one havo 4 student goes from wiskunde B to A during the current year (M3 decision 118)', () => {
  const year = model.years.at(-1);
  const { id, from, to } = year.switched;
  const group = (name) => year.groups.find((g) => g.name === name);
  assert.ok(!group(from).student_ids.includes(id) && group(to).student_ids.includes(id));
  const exams = new Map(year.exams.map((e) => [e.id, e]));
  const made = Object.keys(year.records.get(id).scores).map((e) => exams.get(e));
  assert.ok(made.some((e) => e.vakken[0] === '1025' && e.periode === '1'));
  assert.ok(made.some((e) => e.vakken[0] === '1024' && e.periode === '2'));
  assert.ok(made.every((e) => e.vakken[0] === (e.periode === '1' ? '1025' : '1024')));
  assert.equal(model.years.filter((y) => y.switched).length, 1);
});

test('every docent teaches the schoolsoorten of their groups; the demo docent has klas 1 havo', () => {
  const docent = (id) => DOCENTEN.find((d) => d.id === id);
  for (const year of model.years)
    for (const g of year.groups)
      assert.ok(
        docent(g.docenten[0]).schoolsoort.some((s) => g.schoolsoort.includes(s)),
        `${year.name} ${g.name}`,
      );
  const h1a = model.years.at(-1).groups.find((g) => g.name === 'H1Awi');
  assert.equal(docent(h1a.docenten[0]).rol, 'docent');
});

/** The files of a folder, by their id. */
const folder = (dir) =>
  new Map(fs.readdirSync(path.join(root, dir)).map((f) => [f.slice(0, -5), read(`${dir}/${f}`)]));

test('onderwerpen: loaded in the bovenbouw, own domeinen in the onderbouw (M5 decision 64)', () => {
  const lijsten = folder('eindtermen');
  assert.deepEqual([...lijsten.keys()].sort(), [
    '1024_havo',
    '1024_vwo',
    '1025_havo',
    '1025_vwo',
    '1026_vwo',
    '1027_vwo',
    'x-wisob_havo',
    'x-wisob_vwo',
  ]);
  const ids = [...lijsten.values()].flatMap((l) =>
    [...l.domeinen, ...l.domeinen.flatMap((d) => d.subdomeinen), ...l.onderwerpen].map((x) => x.id),
  );
  assert.equal(new Set(ids).size, ids.length, 'an id twice');
  for (const [id, l] of lijsten) {
    const own = id.startsWith('x-wisob');
    assert.equal(l.domeinen.length, own ? 5 : 0, id);
    assert.ok(l.onderwerpen.length > 30, id);
    const subs = l.domeinen.flatMap((d) => d.subdomeinen.map((s) => s.id));
    for (const o of l.onderwerpen)
      if (own) assert.ok(subs.includes(o.onder) && !o.bron, `${id} ${o.naam}`);
      else assert.ok(o.bron, `${id} ${o.naam}`);
  }
  // The list of vwo was copied from havo, so both are one line in a havo/vwo class.
  const havo = new Set(lijsten.get('x-wisob_havo').onderwerpen.map((o) => o.id));
  const copies = lijsten.get('x-wisob_vwo').onderwerpen.filter((o) => o.herkomst);
  assert.equal(copies.length, havo.size);
  assert.ok(copies.every((o) => havo.has(o.herkomst)));
});

test('every question of a toets has an onderwerp of each list of the toets', () => {
  const lijsten = [...folder('eindtermen').values()];
  const of = new Map(lijsten.flatMap((l) => l.onderwerpen.map((o) => [o.id, l])));
  for (const [key, topics] of Object.entries(TOETS_ONDERWERPEN)) {
    const used = ONDERBOUW_TOPICS[key] ?? Object.values(BOVENBOUW_TOPICS[key]).flat();
    for (const t of Object.keys(topics)) assert.ok(used.includes(t), `${key}: no toets ${t}`);
  }
  for (const year of model.years)
    for (const e of year.exams.filter((x) => x.kind === 'toets')) {
      const mine = lijsten.filter(
        (l) => e.vakken.includes(l.vak) && l.schoolsoorten.some((s) => e.schoolsoort.includes(s)),
      );
      const names = new Set();
      for (const q of e.questions) {
        for (const id of q.onderwerpen) {
          assert.ok(mine.includes(of.get(id)), `${year.name} ${e.id} ${q.id} ${id}`);
          names.add(of.get(id).onderwerpen.find((o) => o.id === id).naam);
        }
        assert.ok(q.onderwerpen.length, `${year.name} ${e.id} ${q.id}`);
      }
      assert.ok(names.size >= 2, `${year.name} ${e.id}: ${[...names]}`);
      for (const l of mine)
        assert.ok(
          e.questions.some((q) => q.onderwerpen.some((id) => of.get(id) === l)),
          `${year.name} ${e.id}: nothing of ${l.id}`,
        );
    }
});

test('a leerlijn per list: every klas and periode has a hoofdstuk, and most is planned', () => {
  const lijsten = folder('eindtermen');
  const plannen = [...folder('leerlijn').values()];
  assert.equal(plannen.length, lijsten.size);
  assert.equal(read('school.json').periodes, PERIODES);
  for (const p of plannen) {
    const soort = p.schoolsoorten.includes('Havo') ? 'havo' : 'vwo';
    const l = lijsten.get(`${p.vak}_${soort}`);
    const klassen = p.vak === 'x-wisob' ? '123' : soort === 'havo' ? '45' : '456';
    for (const jl of klassen)
      for (let n = 1; n <= PERIODES; n++)
        assert.ok(
          p.hoofdstukken.some((h) => h.jaarlaag === jl && h.periodes.includes(n)),
          `${p.id}: nothing in klas ${jl}, periode ${n}`,
        );
    const items = p.hoofdstukken.flatMap((h) => {
      assert.ok(h.items.length, `${p.id} ${h.naam}`);
      assert.equal(new Set(h.items).size, h.items.length, `${p.id} ${h.naam}`);
      return h.items;
    });
    const planned = l.onderwerpen.filter((o) => items.includes(o.id) || items.includes(o.onder));
    assert.ok(planned.length / l.onderwerpen.length > 0.85, `${p.id}: ${planned.length}`);
    // Something comes back later, so the page shows Herhaling.
    assert.ok(
      new Set(items).size < items.length ||
        p.hoofdstukken.some((h) => h.naam === 'Examentraining' && h.jaarlaag === klassen.at(-1)),
      p.id,
    );
  }
});

test('one toets of the docent is entered for three quarters, with one overwritten grade (M5 decision 182)', () => {
  const year = model.years.at(-1);
  const { exam: id, group, rows } = year.partly;
  const exam = year.exams.find((e) => e.id === id);
  const g = year.groups.find((x) => x.name === group);
  assert.equal(DOCENTEN.find((d) => d.id === g.docenten[0]).rol, 'docent');
  assert.deepEqual([...rows].sort(), [...g.student_ids].sort());
  const filled = rows.map((s) => Object.keys(year.records.get(s)?.scores[id] ?? {}).length);
  const all = exam.questions.length;
  const active = filled.findIndex((n) => n > 0 && n < all);
  assert.ok(active / rows.length > 0.65 && active / rows.length < 0.8, `row ${active}`);
  assert.ok(filled[active] >= all * 0.4 && filled[active] <= all * 0.65, `${filled[active]}`);
  const above = filled.slice(0, active);
  assert.equal(above.filter((n) => n === 0).length, 2);
  assert.ok(above[0] && above[active - 1] && above.every((n) => n === 0 || n === all));
  assert.ok(filled.slice(active + 1).every((n) => n === 0));
  // The only overwritten grade of the demo, in a filled row.
  const over = model.years.flatMap((y) =>
    [...y.records.values()].filter((r) => r.overrides).map((r) => [y, r]),
  );
  assert.equal(over.length, 1);
  const [y, rec] = over[0];
  assert.equal(y, year);
  assert.equal(filled[rows.indexOf(rec.student_id)], all);
  const { cijfer, berekend } = rec.overrides[id];
  assert.ok(Math.abs(berekend - gradeEstimate(exam, rec.scores[id])) <= 0.05 && cijfer > berekend);
  // The other group is done, and nothing else of the year is half filled.
  for (const r of year.records.values())
    for (const [examId, scores] of Object.entries(r.scores)) {
      const e = year.exams.find((x) => x.id === examId);
      if (e.kind === 'toets' && r.student_id !== rows[active])
        assert.equal(Object.keys(scores).length, e.questions.length, `${examId} ${r.student_id}`);
    }
});

test('the docent of the demo has a class with two marks, a toets with OBIT and one with a Cesuur (M6.5 d)', () => {
  const now = DEMO_YEARS.at(-1);
  const joost = DOCENTEN.find((d) => d.rol === 'docent').id;
  const mine = new Set(
    groupFiles(now)
      .filter((g) => g.docenten.includes(joost))
      .map((g) => g.id),
  );
  const examsOf = (year) =>
    fs.readdirSync(path.join(root, year, 'exams')).map((f) => read(`${year}/exams/${f}`));
  const nieuw = (e) => e.norm || e.taxonomie || e.questions.some((q) => q.niveau);
  for (const year of DEMO_YEARS.slice(0, -1))
    assert.ok(!examsOf(year).some(nieuw), `${year}: before 1.6`);

  const exams = examsOf(now).filter(nieuw);
  const of = (key) => exams.filter((e) => (e.parent_id ?? e.id) === `wi-${key}-${now}`);
  for (const key of Object.keys(BEOORDELING)) assert.ok(of(key).length, key);
  assert.ok(exams.every((e) => e.groepen.some((g) => mine.has(g))));
  // An inhaal is graded as its original.
  const [a, b] = of('2-hv-t3');
  assert.deepEqual(a.norm, b.norm);

  const mixed = examsOf(now).filter(
    (e) => e.jaarlaag === '2' && e.schoolsoort.includes('Havo') && e.schoolsoort.includes('Vwo'),
  );
  assert.ok(mixed.length >= 6);
  for (const e of mixed) assert.deepEqual(Object.keys(e.norm.apart), ['havo', 'vwo'], e.id);
  for (const e of mixed.filter((x) => x.opdrachtenCijfer))
    assert.deepEqual(
      e.opdrachtenCijfer.map((r) => r.voor),
      ['havo', 'vwo'],
      e.id,
    );

  const obit = exams.filter((e) => e.taxonomie);
  assert.ok(obit.length);
  for (const e of obit) {
    assert.equal(e.taxonomie, 'obit');
    assert.ok(e.questions.every((q) => q.rtti === ''));
    assert.deepEqual([...new Set(e.questions.map((q) => q.niveau))].sort(), ['B', 'I', 'O', 'T']);
  }
  assert.equal(read('school.json').minAppVersion, '1.6.0');
});

test('klas 1 havo has an inhaal of a few students, for the verzamelkaart', () => {
  const year = model.years.at(-1);
  const id = `wi-1-h-t3-inhaal-${year.name}`;
  const made = [...year.records.values()].filter((r) => r.scores[id]).length;
  assert.ok(made >= 3 && made <= 6, `${made}`);
});

test('Berichten: a read thread and an unread one on exams of the docent (decision 39)', () => {
  const gelezen = read('berichten-gelezen/gebr-1630454400002.json').gelezen;
  const threads = fs.readdirSync(path.join(root, 'berichten'));
  assert.equal(threads.length, 2);
  const year = DEMO_YEARS.at(-1);
  for (const t of threads) {
    const examId = t.replace(`toets_${year}_`, '');
    assert.ok(fs.existsSync(path.join(root, year, 'exams', `${examId}.json`)), t);
    const msgs = fs
      .readdirSync(path.join(root, 'berichten', t))
      .map((f) => read(`berichten/${t}/${f}`));
    for (const m of msgs) {
      assert.match(m.id, /^\d{8}T\d{9}Z-[0-9a-f]{8}$/);
      assert.equal([...m.text].filter((c) => c.charCodeAt(0) === 0xfffc).length, m.tags.length);
    }
    const newest = msgs
      .map((m) => m.createdAt)
      .sort()
      .at(-1);
    const unread = !gelezen[t] || gelezen[t] < newest;
    assert.equal(unread, t !== Object.keys(gelezen)[0], t);
  }
});

test('the demo pre-renders match the fixture (npm run demo:renders, review M1.1 m2)', async () => {
  const { createHash } = await import('node:crypto');
  const dir = path.join(import.meta.dirname, '../../ui/src/demo/renders');
  const sources = JSON.parse(fs.readFileSync(path.join(dir, 'sources.json'), 'utf8'));
  const rendered = fs.readdirSync(dir);
  // As the generator (ui/e2e/demo-renders.spec.ts): path, byte length and text of each file.
  const hash = (folder) => {
    const files = [];
    const walk = (rel) => {
      for (const e of fs.readdirSync(path.join(folder, rel), { withFileTypes: true })) {
        const r = rel ? `${rel}/${e.name}` : e.name;
        if (e.isDirectory()) walk(r);
        else files.push(r);
      }
    };
    walk('');
    files.sort();
    const h = createHash('sha256');
    for (const f of files) {
      const text = fs.readFileSync(path.join(folder, f), 'utf8');
      h.update(`${f}\n${Buffer.byteLength(text)}\n${text}`);
    }
    return h.digest('hex');
  };
  const stale = 'run `npm run demo:renders` and commit ui/src/demo/renders/';
  const want = {};
  for (const id of fs.readdirSync(path.join(root, 'opdrachten')))
    want[`opdracht-${id}`] = hash(path.join(root, 'opdrachten', id));
  want.rubric = hash(path.join(root, 'rubrics'));
  assert.deepEqual(Object.keys(sources).sort(), Object.keys(want).sort(), stale);
  for (const [name, h] of Object.entries(want)) {
    assert.equal(sources[name], h, `${name} changed: ${stale}`);
    assert.ok(rendered.includes(`${name}-1.svg`), `${name}-1.svg missing: ${stale}`);
    if (name !== 'rubric' || rendered.includes('rubric.pdf'))
      assert.ok(rendered.includes(`${name}.pdf`), `${name}.pdf missing: ${stale}`);
  }
  // Nothing left over from an opdracht that is gone.
  const samples = ['', '-twee-cijfers', '-obit', '-cesuur', '-po'].map((k) => `rapport${k}`);
  for (const name of samples) assert.ok(rendered.includes(`${name}.pdf`), `${name}: ${stale}`);
  const known = new Set([...Object.keys(want), ...samples, 'opdrachten-genereren']);
  for (const f of rendered) {
    if (f === 'sources.json') continue;
    const name = f.replace(/(-\d+)?\.(svg|pdf)$/, '');
    assert.ok(known.has(name), `${f} belongs to nothing in the fixture: ${stale}`);
  }
});
