// SPDX-License-Identifier: AGPL-3.0-or-later
// Deterministic generator of synthetic `data/` folders in the current format
// (docs/reference/data-files-v3.md). No real student data: every name is
// assembled from the lists below with a seeded PRNG.
//
//   node tools/fixtures/generate.mjs <tiny|school|demo|beoordeling> <outDir> [--format 1.2]
//
// `--format 1.2` writes the format before the vakcodes (old-format.mjs), for the migration tests.
// The same name always produces byte-identical files (tools/fixtures/manifest.json). `demo` is
// the public demo's school (tools/fixtures/demo.mjs, PLAN.md M1.1), `school` a whole school with five
// secties (tools/fixtures/school.mjs), `beoordeling` a class havo/vwo with every taxonomie and cijferbepaling
// (tools/fixtures/beoordeling.mjs); the years of `tiny` are made here.

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { generateBeoordeling } from './beoordeling.mjs';
import { copyFile, examId, groupId, meta, prng, writeJson, writeText } from './common.mjs';
import { generateDemo } from './demo.mjs';
import { linkExam, linkOpdracht, schoolSettings, writeEindtermen } from './eindtermen.mjs';
import { toOldFormat } from './old-format.mjs';
import { PO_OBSERVATIES, RUBRICS } from './rubrics.mjs';
import { buildSchool, SCHOOL_COMBINATIES, SCHOOL_DOCENTEN, SCHOOL_OBSERVATIES } from './school.mjs';
import { placeExams, schoolVakken, WIS_OB } from './vakken.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES = path.join(HERE, '../../crates/maatwerk-core/assets/templates');
const YEAR = '2025-2026';
const SUBJECTS = ['nat', 'bio', 'schk', 'wi'];
/** The vak of a sectie with one. */
const VAK = { nat: '1023', bio: '1018', schk: '1028' };
const WIS_ALL = [WIS_OB, '1024', '1025', '1026', '1027'];
const T0 = Date.UTC(2025, 8, 1, 8, 0, 0); // 2025-09-01T08:00:00Z, base for ids and _meta

const VOORNAMEN = [
  'Anna',
  'Bram',
  'Chloé',
  'Daan',
  'Emma',
  'Finn',
  'Gijs',
  'Hanna',
  'Iris',
  'Jesse',
  'Kiki',
  'Lars',
  'Mila',
  'Noah',
  'Olivia',
  'Pim',
  'Roos',
  'Sem',
  'Tess',
  'Vera',
  'Wout',
  'Yara',
  'Zoë',
  'Anaïs',
  'Björn',
  'Ömer',
  'Saša',
  'José',
];
const ACHTERNAMEN = [
  'Bakker',
  'Visser',
  'Smit',
  'Meijer',
  'Mulder',
  'Bos',
  'Vos',
  'Peters',
  'Hendriks',
  'Dekker',
  'Brouwer',
  'Kok',
  'Jacobs',
  'Willems',
  'Schouten',
  'Kramer',
  'Prins',
  'Postma',
  'Kuipers',
  'Veenstra',
  'Çelik',
  'Ðorđević',
  'Østergaard',
];
const TUSSENVOEGSELS = ['', '', '', '', 'van', 'de', 'van der', 'van den', "'t", 'in het', 'ter'];
// Names that stress escaping and layout (docs/archive/phase-2/reference/quirks.md, Typst strings).
const SPECIAL_NAMES = [
  { voornaam: "D'Angelo", tussenvoegsel: '', achternaam: "O'Neill" },
  { voornaam: 'Marie-Claire', tussenvoegsel: "'t", achternaam: 'Hart' },
  {
    voornaam: 'Maximiliaan Alexander Constantijn',
    tussenvoegsel: 'van der',
    achternaam: 'Wiel-Brandsma de Clercq-Zubli van Hoogstraten',
  },
  { voornaam: 'Hash#Tag', tussenvoegsel: '', achternaam: 'Dollar$ "Quote" \\Back' },
  { voornaam: '@At', tussenvoegsel: '', achternaam: '<Angle> *ster* _under_' },
  { voornaam: 'Ëlla', tussenvoegsel: 'de', achternaam: 'Ruïne' },
];
const OBS_ICONS = ['📏', '🧮', '✏️', '⚠️', '🔬', '👩‍🔬', '🇳🇱', '❌', '✅', '💡'];
const OBS_NAMEN = [
  'Eenheden vergeten',
  'Rekenfout',
  'Formule niet genoteerd',
  'Significantie',
  'Begrippen door elkaar',
  'Grafiek onvolledig',
  'Antwoord niet onderbouwd',
  'Leesfout in de vraag',
];

const copyAsset = (root, asset, rel) => copyFile(root, path.join(HERE, 'assets', asset), rel);

const PROFILES = {
  tiny: {
    seed: 1,
    subjects: ['nat'],
    schoolsoort: ['Havo', 'Vwo'],
    secties: ['nat', 'bio', 'schk', 'wi'],
    combinaties: {},
  },
  school: {
    subjects: SUBJECTS,
    schoolsoort: ['Havo', 'Vwo', 'Gymnasium'],
    secties: ['nat', 'bio', 'schk', 'wi', 'kt'],
    combinaties: SCHOOL_COMBINATIES,
  },
};
/** The one class of `tiny`: klas 3a, eight students, three toetsen of natuurkunde. */
const JAARLAAG = '3';
const KLAS = '3a';
const SOORTEN = ['Havo', 'Vwo'];
const SECTIE = 'nat';
const TEACHER = 'gebr-1756713600001';

function makeUsers(p) {
  const users = [
    {
      id: 'admin',
      voornaam: 'Administrator',
      tussenvoegsel: '',
      achternaam: '',
      afkorting: 'ADM',
      vakken: p.secties.includes('kt') ? [...SUBJECTS, 'kt'] : SUBJECTS,
      kleur: '#c0392b',
      foto: null,
      isAdmin: true,
      actief: true,
    },
    {
      id: 'gebr-1756713600001',
      voornaam: 'Docent',
      tussenvoegsel: 'van',
      achternaam: 'Natuur',
      afkorting: 'DVN',
      schoolsoort: ['Havo', 'Vwo'],
      vakken: ['nat', 'schk'],
      kleur: '#2e86de',
      foto: 'afbeeldingen/gebr-1756713600001.png',
      isAdmin: false,
      actief: true,
    },
    {
      id: 'gebr-1756713600002',
      voornaam: 'Docent',
      tussenvoegsel: '',
      achternaam: 'Leven',
      afkorting: 'DLE',
      schoolsoort: ['Havo'],
      vakken: ['bio'],
      kleur: '#27ae60',
      foto: null,
      isAdmin: false,
      actief: true,
    },
    {
      id: 'gebr-1756713600003',
      voornaam: 'Docent',
      tussenvoegsel: 'de',
      achternaam: 'Som',
      afkorting: 'DDS',
      schoolsoort: ['Vwo'],
      vakken: ['wi'],
      kleur: '#8e44ad',
      foto: null,
      isAdmin: false,
      actief: false,
    },
  ];
  if (p.secties.includes('kt')) users.push(...SCHOOL_DOCENTEN);
  return users;
}

function makeStudents(r) {
  return Array.from({ length: 8 }, (_, i) => {
    const name = SPECIAL_NAMES[i < 2 ? i : -1] ?? {
      voornaam: r.pick(VOORNAMEN),
      tussenvoegsel: r.pick(TUSSENVOEGSELS),
      achternaam: r.pick(ACHTERNAMEN),
    };
    return {
      id: String(900001 + i),
      ...name,
      stamklas: KLAS,
      geslacht: r.pick(['M', 'V', 'X']),
      jaarlaag: JAARLAAG,
      schoolsoort: SOORTEN,
    };
  });
}

function makeGroups(students) {
  const group = (name, docenten, by, members) => ({
    id: groupId(name, YEAR),
    name,
    jaarlaag: JAARLAAG,
    subject: SECTIE,
    vak: VAK[SECTIE],
    schoolsoort: SOORTEN,
    docenten,
    student_ids: members.map((s) => s.id),
    _meta: meta(T0, by),
  });
  return [
    group(`${KLAS} nat`, [TEACHER], TEACHER, students),
    // A cluster group: its students are also in their stamklas group (students in several groups).
    group(
      `${JAARLAAG} nat cluster`,
      [],
      'admin',
      students.filter((_, i) => i % 3 === 0),
    ),
  ];
}

/** The jaarlagen of most observaties and opdrachten: klas 1-3, as far as the fixture has them. */
const onderbouw = (p) => (p === PROFILES.tiny ? [JAARLAAG] : ['1', '2', '3']);

function makeObservaties(p) {
  const out = [];
  let n = 0;
  for (const subject of p.subjects) {
    for (let i = 0; i < 4; i++) {
      const id = `obs-${T0 + 100 + n}`;
      const subjects =
        subject === 'wi'
          ? i === 3
            ? [WIS_OB, '1025']
            : WIS_ALL
          : i === 3
            ? [...new Set([VAK[subject], VAK.schk])]
            : [VAK[subject]];
      out.push({
        id,
        naam: OBS_NAMEN[n % OBS_NAMEN.length],
        icon: OBS_ICONS[n % OBS_ICONS.length],
        uitleg: `Uitleg bij observatie ${n + 1}.`,
        leeradvies: i === 2 ? '' : `Leeradvies bij observatie ${n + 1}.`,
        schoolsoort: i === 1 ? ['Vwo'] : p.schoolsoort,
        subjects,
        jaarlagen: i === 0 ? [] : onderbouw(p),
        _meta: meta(T0, 'gebr-1756713600001', 2),
        toetstypes: ['toets'],
      });
      n++;
    }
  }
  return out;
}

// Opdracht Typst sources covering the cases listed in docs/archive/phase-1/PLAN.md Step 2a.
function opdrachtTyp(kind, id) {
  const head = '#import "lib.typ": *\n\n#let setup_extra() = []\n\n';
  const uitleg = (body) => `#let render_uitleg() = [\n${body}\n]\n\n`;
  const filler = (n) =>
    Array.from(
      { length: n },
      (_, i) => `  Alinea ${i + 1}. ${'Dit is opvultekst om de pagina te vullen. '.repeat(12)}\n`,
    ).join('\n');
  switch (kind) {
    case 'images':
      return (
        head +
        uitleg(
          `  Uitleg met drie figuren.\n\n  #figure(image("images/figuur.png", width: 60%), caption: [Een PNG.]) <fig-png>\n  #figure(image("images/foto.jpg", width: 40%), caption: [Een JPG.])\n  #figure(image("images/schema.svg", width: 50%), caption: [Een SVG.])`,
        ) +
        `#let render_opgaven() = [\n  #opgave(titel: "Figuren")[\n    Zie @fig-png.\n\n    #vraag(punten: 2, antwoord: [Een rechte lijn.])[Wat zie je in de figuur?]\n    #vraag(punten: 1.5, antwoord: [$v = s / t$])[Geef de formule.]\n  ]\n]\n`
      );
    case 'zero-vragen':
      return (
        head +
        uitleg('  Alleen uitleg, geen vragen.') +
        '#let render_opgaven() = [\n  #opgave(titel: "Lezen")[\n    Lees de tekst hierboven.\n  ]\n]\n'
      );
    case 'grid':
      return (
        head +
        uitleg(
          '  #formule_blok(name: [Snelheid])[$v = s / t$]\n  #belangrijk_blok[Let op de eenheden: #quan("3.5 m/s").]',
        ) +
        `#let render_opgaven() = [\n  #opgave(titel: "Opgave met een figuur")[\n    #grid(columns: (3fr, 2fr), gutter: 1em,\n      [\n        Tekst naast de figuur.\n\n        #vraag(punten: 1, antwoord: [Het antwoord.])[De vraag in een grid.]\n      ],\n      rect(width: 100%, height: 3cm, stroke: luma(160))[#align(center + horizon)[Figuur]],\n    )\n  ]\n  #opgave(titel: "Vraag in een figuur")[\n    #figure(kind: "voorbeeld", supplement: "Voorbeeld", caption: [In een figuur])[\n      #vraag(punten: 2, antwoord: [#num[1234.5]])[Schrijf als getal.]\n    ]\n    #vraag(antwoord: none)[Vraag zonder punten en zonder antwoord.]\n  ]\n]\n`
      );
    case 'long-odd':
    case 'long-even': {
      // Page counts differ so batches mix odd and even (duplex blank pages):
      // long-odd = 2 pages uitleg + 1 page opgaven, long-even = 2 + 2.
      const odd = kind === 'long-odd';
      return (
        head +
        uitleg(filler(14)) +
        `#let render_opgaven() = [\n  #opgave(titel: "Lang")[\n${filler(odd ? 1 : 14)}\n    #vraag(punten: 3, antwoord: [Lang antwoord.])[Een vraag na veel tekst.]\n  ]\n]\n`
      );
    }
    case 'lib':
      // lib.typ features (typst-contract.md section 10, case 5).
      return (
        head +
        uitleg(
          '  #voorbeeld_blok(name: [Remweg])[Een auto remt af.] <vb>\n  #context_blok[Context zonder naam.]\n  #figure(table(columns: 2, [Grootheid], [Eenheid], [$v$], [m/s]), caption: [Eenheden.]) <tab>\n  Zie @vb, @tab en @opg-twee. Een vraag buiten een opgave:\n  #vraag(punten: 1, antwoord: [Buiten.])[Losse vraag.]',
        ) +
        `#let render_opgaven() = [\n  #opgave(titel: "Eén vraag")[\n    #vraag(punten: 1.5, antwoord: [#quan("3.5 m/s")])[Enige vraag, zonder letter.]\n  ]\n  #opgave(titel: "Over de paginagrens")[\n    #lorem(500)\n\n    #vraag(punten: 2, antwoord: [A.])[Na de grens.]\n    #vraag(punten: 2)[Zonder antwoord.]\n  ] <opg-twee>\n]\n`
      );
    default:
      return (
        head +
        uitleg('  Plaats hier de uitleg...') +
        '#let render_opgaven() = [\n  #opgave(titel: "Oefening")[\n    #vraag(punten: 2, antwoord: [Antwoord a.])[Eerste vraag.]\n    #vraag(punten: 1, antwoord: [Antwoord b.])[Tweede vraag.]\n  ]\n]\n'
      );
  }
}

const SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="120" height="60" viewBox="0 0 120 60"><rect x="1" y="1" width="118" height="58" fill="#eef" stroke="#235"/><path d="M10 50 L60 10 L110 50" fill="none" stroke="#a23" stroke-width="3"/><text x="60" y="55" font-size="10" text-anchor="middle">schema</text></svg>\n';

function makeOpdrachten(p, observaties, root) {
  const kinds = ['images', 'zero-vragen', 'grid', 'long-odd', 'long-even', 'plain', 'lib'];
  const out = [];
  let n = 0;
  for (const subject of p.subjects) {
    const own = subject === 'wi' ? WIS_ALL : [VAK[subject]];
    const obs = observaties.filter((o) => o.subjects.some((s) => own.includes(s)));
    const count = subject === p.subjects[0] ? kinds.length : 2;
    for (let i = 0; i < count; i++) {
      const id = `opdracht_${T0 + 200 + n}`;
      const kind = subject === p.subjects[0] ? kinds[i] : 'plain';
      out.push({
        id,
        naam: `Opdracht ${subject} ${i + 1} (${kind})`,
        beschrijving: `Synthetische opdracht, soort ${kind}.`,
        schoolsoort: p.schoolsoort,
        vakken: own,
        jaarlagen: i === 1 ? [] : onderbouw(p),
        observaties: obs.slice(0, 1 + (i % 2)).map((o) => o.id),
        _meta: meta(T0, 'gebr-1756713600001'),
      });
      const dir = `opdrachten/${id}`;
      writeText(root, `${dir}/opdracht.typ`, opdrachtTyp(kind, id));
      copyFile(root, path.join(TEMPLATES, 'opdracht-main.typ'), `${dir}/main.typ`);
      copyFile(root, path.join(TEMPLATES, 'lib.typ'), `${dir}/lib.typ`);
      if (kind === 'images') {
        copyAsset(root, 'figuur.png', `${dir}/images/figuur.png`);
        copyAsset(root, 'foto.jpg', `${dir}/images/foto.jpg`);
        writeText(root, `${dir}/images/schema.svg`, SVG);
      }
      n++;
    }
  }
  return out;
}

const RTTI = ['R', 'T1', 'T2', 'I'];

function makeQuestions(r, count, { bonus = false, diag = false } = {}) {
  const qs = [];
  for (let i = 0; i < count; i++) {
    qs.push({
      id: `q${i + 1}`,
      section: ['I', 'II', 'III'][Math.floor((i * 3) / count)],
      number: i + 1,
      max_points: r.int(1, 5),
      rtti: RTTI[i % 4],
    });
  }
  if (bonus)
    qs.push({
      id: `q${count + 1}`,
      section: 'III',
      number: count + 1,
      max_points: 2,
      rtti: 'T2',
      kind: 'bonus',
    });
  if (diag)
    qs.push({
      id: `q${count + 2}`,
      section: 'III',
      number: count + 2,
      max_points: 1,
      rtti: 'I',
      kind: 'diag',
    });
  return qs;
}

function scoreFor(r, q) {
  const x = r.next();
  if (x < 0.04) return 'N';
  if (x < 0.05) return r.pick(['abc', String(q.max_points + 2), '1,5,0']); // invalid input kept as typed
  if (x < 0.08) return undefined; // not entered
  return Math.round(r.next() * q.max_points * 2) / 2;
}

/** The toetsen of `tiny`, all natuurkunde of klas 3. */
function makeExams(r, observaties, opdrachten) {
  const exam = (title, fields) => ({
    id: examId(SECTIE, title, YEAR),
    title,
    jaarlaag: JAARLAAG,
    schoolsoort: ['Havo'],
    n_term: 1,
    weging: 1,
    weging_se: 1,
    periode: '2',
    type: 'regular',
    structureMode: 'roman',
    questions: [],
    obs_ids: [],
    subject: SECTIE,
    vakken: [VAK[SECTIE]],
    _meta: meta(T0, 'admin'),
    ...fields,
  });
  const obs = observaties.filter((o) => o.subjects.includes(VAK[SECTIE]));
  const ops = opdrachten.filter((o) => o.vakken.includes(VAK[SECTIE]));
  const exams = [0, 1, 2].map((e) =>
    exam(e === 0 ? 'Toets H1 Krachten & Énergie' : `Toets H${e + 1}`, {
      schoolsoort: SOORTEN,
      n_term: [1, 0, 2.5][e],
      weging: [1, 2, 0.5][e],
      weging_se: [1, undefined, 0.5][e],
      periode: String(1 + e),
      type: e === 1 ? 'pta' : 'regular',
      questions: makeQuestions(r, 6 + e * 4, { bonus: e % 2 === 0, diag: e === 2 }),
      obs_ids: obs.slice(0, 3).map((o) => o.id),
      _meta: meta(T0 + e * 86_400_000, TEACHER, 1 + e),
    }),
  );
  const [parent] = exams;
  // Saved coupling: one observatie explicitly empty, one with a deleted opdracht id.
  parent.opdrachten = {
    [obs[0].id]: ops.slice(0, 2).map((o) => o.id),
    [obs[1].id]: [],
    [obs[2].id]: [ops[0].id, 'opdracht_0000000000000'],
  };
  parent.opdrachtenCijfer = [{ id: `cijfer-${T0 + 300}`, onder: 5.5, opdrachten: [ops[0].id] }];
  // Empty exam: no scores at all. One-student exam: a single student has scores.
  exams.push(exam('Lege toets', { questions: makeQuestions(r, 3) }));
  exams.push(
    exam('Toets één leerling', {
      structureMode: 'alpha',
      questions: makeQuestions(r, 4, { bonus: true }),
    }),
  );
  // Resit chain on the first exam: herkansing (attempt 2) and inhaal (attempt 3).
  for (const [attempt, label] of [
    [2, 'HERKANSING'],
    [3, 'INHAAL'],
  ]) {
    const title = `${parent.title} — ${label}`;
    exams.push({
      ...structuredClone(parent),
      id: examId(SECTIE, title, YEAR),
      title,
      description: label,
      attempt,
      parent_id: parent.id,
      questions: attempt === 3 ? makeQuestions(r, 5) : structuredClone(parent.questions),
      n_term: attempt === 3 ? 2 : parent.n_term,
      opdrachten: undefined,
      _meta: meta(T0 + 30 * 86_400_000, TEACHER),
    });
  }
  // "Alleen puntentotaal" (step 47b, decision 99): P, B, D without RTTI. Appended last and scored
  // from its own PRNG (makeScores), so no other exam or score changes.
  exams.push(
    exam('Puntentoets', {
      schoolsoort: SOORTEN,
      periode: '3',
      structureMode: 'total',
      questions: [
        { id: 'P', max_points: 40, rtti: '', kind: 'normal' },
        { id: 'B', max_points: 4, rtti: '', kind: 'bonus' },
        { id: 'D', max_points: 6, rtti: '', kind: 'diag' },
      ],
      obs_ids: parent.obs_ids.slice(0, 2),
      _meta: meta(T0 + 40 * 86_400_000, TEACHER),
    }),
  );
  // Every exam a test, none diagnostic; resits keep the original's observaties, locked (the
  // same ones here).
  return exams.map((e) =>
    JSON.parse(
      JSON.stringify({
        ...e,
        kind: 'toets',
        diagnostic: false,
        ...(e.parent_id ? { obs_from_parent: true } : {}),
      }),
    ),
  );
}

function makeScores(p, rMain, students, exams) {
  const records = new Map(); // student id -> record
  const rec = (sid) => {
    if (!records.has(sid)) records.set(sid, { student_id: sid, scores: {}, observations: {} });
    return records.get(sid);
  };
  // The total exam draws from its own PRNG: adding it moved no other score (step 47b).
  const totalR = prng(p.seed + 47);
  for (const exam of exams) {
    if (exam.title === 'Lege toets') continue;
    const r = exam.structureMode === 'total' ? totalR : rMain;
    let takers = students;
    if (exam.title === 'Toets één leerling') takers = takers.slice(0, 1);
    if (exam.parent_id) takers = takers.filter((_, i) => i % (exam.attempt === 2 ? 4 : 7) === 0);
    takers.forEach((s, idx) => {
      if (!exam.parent_id && r.chance(0.05)) return; // absent
      const qs = {};
      for (const q of exam.questions) {
        const v = scoreFor(r, q);
        if (v !== undefined) qs[q.id] = v;
      }
      const record = rec(s.id);
      record.scores[exam.id] = qs;
      if (exam.obs_ids.length && r.chance(0.4)) {
        record.observations[exam.id] = exam.obs_ids.filter(() => r.chance(0.5));
      }
      if (idx % 11 === 3) {
        record.overrides ??= {};
        record.overrides[exam.id] = {
          cijfer: Math.round((4 + r.next() * 5) * 10) / 10,
          berekend: Math.round((3 + r.next() * 6) * 10) / 10,
        };
      }
    });
  }
  return records;
}

/** The one school year of `tiny`. */
function tinyYear(p, r, observaties, opdrachten, secties) {
  const students = makeStudents(r);
  const groups = makeGroups(students);
  const exams = makeExams(r, observaties, opdrachten);
  const scores = [...makeScores(p, r, students, exams)].map(([sid, record]) => [
    `${SECTIE}/${sid}`,
    record,
  ]);
  placeExams(exams, groups, secties);
  return { year: YEAR, students, groups, exams, scores };
}

export function generate(name, root) {
  if (name === 'demo') return generateDemo(root).root;
  if (name === 'beoordeling') return generateBeoordeling(root);
  const p = PROFILES[name];
  if (!p)
    throw new Error(
      `unknown fixture '${name}' (expected ${[...Object.keys(PROFILES), 'demo', 'beoordeling'].join(', ')})`,
    );
  const r = prng(p.seed);
  fs.mkdirSync(root, { recursive: true });

  // The 0.47 marker (decision 209): the fixture has the current shape, so `encrypt` seals it.
  writeJson(root, 'config.json', { activeYear: YEAR, schema_version: 3, genormaliseerd: true });
  for (const user of makeUsers(p)) writeJson(root, `gebruikers/${user.id}.json`, user);
  const school = {
    naam: 'Synthetische School',
    ondertitel: 'Testomgeving & co',
    motto: 'Leren #door $doen',
    schoolsoort: p.schoolsoort,
    logo: 'afbeeldingen/school-logo.png',
    watermerk: 'afbeeldingen/school-watermerk.svg',
    minAppVersion: '1.3.0',
    ...schoolVakken({
      schoolsoorten: p.schoolsoort,
      secties: p.secties,
      combinaties: p.combinaties,
    }),
  };
  // What 1.5 adds is in `school` only.
  const whole = name === 'school';
  writeJson(root, 'school.json', whole ? schoolSettings(school) : school);
  if (whole) writeEindtermen(root);
  copyAsset(root, 'figuur.png', 'afbeeldingen/school-logo.png');
  copyAsset(root, 'figuur.png', 'afbeeldingen/gebr-1756713600001.png');
  writeText(root, 'afbeeldingen/school-watermerk.svg', SVG);

  const observaties = makeObservaties(p);
  if (name === 'school') observaties.push(...SCHOOL_OBSERVATIES);
  for (const o of observaties) writeJson(root, `observaties/${o.id}.json`, o);
  // Natuurkunde rubrics and PO observaties (step 21); the PO ones are not offered on tests.
  for (const o of PO_OBSERVATIES) writeJson(root, `observaties/${o.id}.json`, o);
  for (const r of RUBRICS) writeJson(root, `rubrics/${r.id}.json`, r);
  const opdrachten = makeOpdrachten(p, observaties, root);
  for (const o of opdrachten)
    writeJson(root, `opdrachten/${o.id}/opdracht.json`, whole ? linkOpdracht(o) : o);

  const { secties } = schoolVakken({
    schoolsoorten: p.schoolsoort,
    secties: p.secties,
    combinaties: p.combinaties,
  });
  const years =
    name === 'school'
      ? buildSchool({ observaties, opdrachten, secties, specialNames: SPECIAL_NAMES })
      : [tinyYear(p, r, observaties, opdrachten, secties)];
  for (const { year, students, groups, exams, scores } of years) {
    writeJson(root, `${year}/students-${year}.json`, { students });
    for (const g of groups) writeJson(root, `${year}/groups/${g.id}.json`, g);
    for (const e of exams) writeJson(root, `${year}/exams/${e.id}.json`, whole ? linkExam(e) : e);
    for (const subj of p.secties)
      fs.mkdirSync(path.join(root, year, 'scores', subj), { recursive: true });
    for (const [key, record] of scores) {
      writeJson(root, `${year}/scores/${key}.json`, record);
    }
  }
  writeText(
    root,
    `templates/rtti/${VAK[p.subjects[0]]}_3.json`,
    JSON.stringify(rttiTemplate(), null, 2),
  );
  return root;
}

function rttiTemplate() {
  const adv = (t) => ({ laag: `Advies ${t} laag.`, midden: `Advies ${t} midden.`, hoog: '' });
  const grens = { laag_midden: 40, midden_hoog: 70 };
  return {
    uitleg: Object.fromEntries(RTTI.map((t) => [t, `Uitleg ${t}.`])),
    leeradvies: Object.fromEntries(RTTI.map((t) => [t, adv(t)])),
    grenswaarden: Object.fromEntries(RTTI.map((t) => [t, grens])),
  };
}

/** sha256 per file (posix relative paths, sorted) and one hash over the list. */
export function treeHash(root) {
  const files = [];
  const walk = (dir) => {
    for (const e of fs
      .readdirSync(dir, { withFileTypes: true })
      .sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const abs = path.join(dir, e.name);
      if (e.isDirectory()) walk(abs);
      else
        files.push([
          path.relative(root, abs).split(path.sep).join('/'),
          crypto.createHash('sha256').update(fs.readFileSync(abs)).digest('hex'),
        ]);
    }
  };
  walk(root);
  const hash = crypto
    .createHash('sha256')
    .update(files.map(([f, h]) => `${h}  ${f}\n`).join(''))
    .digest('hex');
  return { files: files.length, hash };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [name, out, option, format] = process.argv.slice(2);
  if (!name || !out || (option && (option !== '--format' || format !== '1.2'))) {
    console.error(
      'usage: node tools/fixtures/generate.mjs <tiny|school|demo|beoordeling> <outDir> [--format 1.2]',
    );
    process.exit(2);
  }
  if (fs.existsSync(out) && fs.readdirSync(out).length) {
    console.error(`refusing to write into non-empty ${out}`);
    process.exit(1);
  }
  if (name === 'demo') console.log(generateDemo(out).summary);
  else generate(name, out);
  if (option) toOldFormat(out);
  console.log(JSON.stringify({ [name]: treeHash(out) }));
}
