// SPDX-License-Identifier: AGPL-3.0-or-later
// Deterministic generator of synthetic `data/` folders in the current format
// (docs/reference/data-files-v3.md). No real student data: every name is
// assembled from the lists below with a seeded PRNG.
//
//   node tools/fixtures/generate.mjs <tiny|school|demo> <outDir> [--format 1.2]
//
// `--format 1.2` writes the format before the vakcodes (old-format.mjs), for the migration tests.
// The same name always produces byte-identical files (tools/fixtures/manifest.json). `demo` is
// the public demo's school (tools/fixtures/demo.mjs, PLAN.md M1.1).

import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyFile, examId, groupId, meta, prng, writeJson, writeText } from './common.mjs';
import { generateDemo } from './demo.mjs';
import { toOldFormat } from './old-format.mjs';
import { PO_OBSERVATIES, RUBRICS } from './rubrics.mjs';
import { KT_OB, placeExams, schoolVakken, WIS_OB } from './vakken.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES = path.join(HERE, '../../crates/maatwerk-core/assets/templates');
const YEAR = '2025-2026';
const PREV_YEAR = '2024-2025';
const SUBJECTS = ['nat', 'bio', 'schk', 'wi'];
const SUBJECT_LABEL = { nat: 'nat', bio: 'biol', schk: 'schk', wi: 'wi' };
/** The vak of a sectie with one. */
const VAK = { nat: '1023', bio: '1018', schk: '1028' };
const WIS_ALL = [WIS_OB, '1024', '1025', '1026', '1027'];
/** Wiskunde in the bovenbouw: the vak of each class (a, b, c, d) and of each toets (T1-T4). */
const WIS_CLASS = [
  // a (vwo) and b (havo) share the A + C exams: what makes havo and vwo combined for wiskunde.
  ['1024', 'wisa'],
  ['1024', 'wisa'],
  ['1026', 'wisc'],
  ['1025', 'wisb'],
];
const WIS_EXAM = [['1024', '1026'], ['1025'], ['1024', '1026'], ['1027']];
const fits = (group, exam) => !group.vak || exam.vakken.includes(group.vak);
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
    jaarlagen: ['3'],
    klassenPerJaar: 1,
    perKlas: 8,
    subjects: ['nat'],
    examsPerVak: 3,
    prevYear: false,
    schoolsoort: ['Havo', 'Vwo'],
    secties: ['nat', 'bio', 'schk', 'wi'],
    combinaties: {},
  },
  school: {
    seed: 2026,
    jaarlagen: ['1', '2', '3', '4', '5', '6'],
    klassenPerJaar: 4,
    perKlas: 25,
    subjects: SUBJECTS,
    examsPerVak: 4,
    prevYear: true,
    schoolsoort: ['Havo', 'Vwo', 'Gymnasium'],
    secties: ['nat', 'bio', 'schk', 'wi', 'kt'],
    // Havo and vwo share the bovenbouw exams.
    combinaties: {
      nat: { schoolsoorten: [['Havo', 'Vwo']] },
      bio: { schoolsoorten: [['Havo', 'Vwo']] },
      schk: { schoolsoorten: [['Havo', 'Vwo']] },
      wi: { schoolsoorten: [['Havo', 'Vwo']], vakken: [['1024', '1026']] },
    },
  },
};

function schoolsoortFor(jaarlaag, klasIdx) {
  if (Number(jaarlaag) <= 3) return klasIdx % 2 === 0 ? ['Havo', 'Vwo'] : ['Havo'];
  return [klasIdx % 2 === 0 ? 'Vwo' : 'Havo'];
}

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
  if (p.secties.includes('kt'))
    users.push({
      id: 'gebr-1756713600004',
      voornaam: 'Docent',
      tussenvoegsel: '',
      achternaam: 'Oudheid',
      afkorting: 'DOU',
      schoolsoort: ['Gymnasium'],
      vakken: ['kt'],
      kleur: '#d35400',
      foto: null,
      isAdmin: false,
      actief: true,
    });
  return users;
}

/** The classes of a jaarlaag: a and c are vwo in the bovenbouw, b and d havo, which has no klas 6. */
const klassen = (p, jl) =>
  Array.from({ length: p.klassenPerJaar }, (_, k) => k).filter((k) => jl !== '6' || k % 2 === 0);

function makeStudents(p, r) {
  const students = [];
  let nr = 900001;
  let special = 0;
  for (const jl of p.jaarlagen) {
    for (const k of klassen(p, jl)) {
      const stamklas = `${jl}${String.fromCharCode(97 + k)}`;
      for (let i = 0; i < p.perKlas; i++) {
        const name =
          i < 2 && special < SPECIAL_NAMES.length
            ? SPECIAL_NAMES[special++]
            : {
                voornaam: r.pick(VOORNAMEN),
                tussenvoegsel: r.pick(TUSSENVOEGSELS),
                achternaam: r.pick(ACHTERNAMEN),
              };
        students.push({
          id: String(nr++),
          ...name,
          stamklas,
          geslacht: r.pick(['M', 'V', 'X']),
          jaarlaag: jl,
          // Class a takes Klassieke talen (makeKlassiek), so its students are gymnasium too.
          schoolsoort:
            p.secties.includes('kt') && k === 0 ? ['Vwo', 'Gymnasium'] : schoolsoortFor(jl, k),
        });
      }
    }
  }
  return students;
}

/** Last year: the students of `now` one class lower; who left since then has a number from 900901. */
function lastYear(p, r, now) {
  let left = 900901;
  const seen = {};
  return makeStudents(p, r).map((s) => {
    const next = `${Number(s.jaarlaag) + 1}${s.stamklas[1]}`;
    const i = (seen[next] = (seen[next] ?? -1) + 1);
    const same = now.filter((n) => n.stamklas === next)[i];
    if (!same) return { ...s, id: String(left++) };
    const { stamklas, jaarlaag, schoolsoort } = s;
    return { ...same, stamklas, jaarlaag, schoolsoort };
  });
}

function makeGroups(p, students) {
  const groups = [];
  for (const subject of p.subjects) {
    for (const jl of p.jaarlagen) {
      for (const k of klassen(p, jl)) {
        const stamklas = `${jl}${String.fromCharCode(97 + k)}`;
        const [vak, label] =
          subject !== 'wi'
            ? [VAK[subject], SUBJECT_LABEL[subject]]
            : Number(jl) <= 3
              ? [WIS_OB, 'wi']
              : WIS_CLASS[k];
        const name = `${stamklas} ${label}`;
        const ids = students.filter((s) => s.stamklas === stamklas).map((s) => s.id);
        groups.push({
          id: groupId(name, YEAR),
          name,
          jaarlaag: jl,
          subject,
          vak,
          schoolsoort: schoolsoortFor(jl, k),
          docenten: ['gebr-1756713600001'],
          student_ids: ids,
          _meta: meta(T0, 'gebr-1756713600001'),
        });
      }
    }
    // Half of class d (wiskunde B) takes wiskunde D as well: a student in two vakken.
    if (subject === 'wi')
      for (const jl of p.jaarlagen.filter((j) => j === '4' || j === '5')) {
        const name = `${jl}d wisd`;
        groups.push({
          id: groupId(name, YEAR),
          name,
          jaarlaag: jl,
          subject,
          vak: '1027',
          schoolsoort: ['Havo'],
          docenten: ['gebr-1756713600001'],
          student_ids: students
            .filter((s) => s.stamklas === `${jl}d`)
            .filter((_, i) => i % 2 === 0)
            .map((s) => s.id),
          _meta: meta(T0, 'gebr-1756713600001'),
        });
      }
    // A cluster group: its students are also in their stamklas group (students in several groups).
    // Its name does not say which wiskunde it has: no vak (M3 decision 63).
    const jl = p.jaarlagen[p.jaarlagen.length - 1];
    const cluster = students
      .filter((s) => s.jaarlaag === jl)
      .filter((_, i) => i % 3 === 0)
      .map((s) => s.id);
    const name = `${jl} ${SUBJECT_LABEL[subject]} cluster`;
    groups.push({
      id: groupId(name, YEAR),
      name,
      jaarlaag: jl,
      subject,
      ...(VAK[subject] ? { vak: VAK[subject] } : {}),
      schoolsoort: ['Havo', 'Vwo'],
      docenten: [],
      student_ids: cluster,
      _meta: meta(T0, 'admin'),
    });
  }
  return groups;
}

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
        schoolsoort: i === 1 ? ['Vwo'] : ['Havo', 'Vwo'],
        subjects,
        jaarlagen: i === 0 ? [] : p.jaarlagen.slice(0, 3),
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
        schoolsoort: ['Havo', 'Vwo'],
        vakken: own,
        jaarlagen: i === 1 ? [] : p.jaarlagen.slice(0, 3),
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

function makeExams(p, r, observaties, opdrachten, year) {
  const exams = [];
  for (const subject of p.subjects) {
    for (const jl of p.jaarlagen) {
      for (let e = 0; e < p.examsPerVak; e++) {
        const title = e === 0 ? `Toets H${e + 1} Krachten & Énergie` : `Toets H${e + 1}`;
        // The jaarlaag is in the id: without it the toetsen of klas 1-6 overwrote each other.
        // Not for klas 3, so that `tiny` and `school` share the ids that the e2e tests use.
        const id = examId(subject, jl === '3' ? title : `${jl} ${title}`, year);
        const vakken =
          subject !== 'wi' ? [VAK[subject]] : Number(jl) <= 3 ? [WIS_OB] : WIS_EXAM[e % 4];
        const fitsVak = (list) => list.some((v) => vakken.includes(v));
        const obs = observaties.filter((o) => fitsVak(o.subjects));
        const exam = {
          id,
          title,
          jaarlaag: jl,
          schoolsoort: ['Havo', 'Vwo'],
          n_term: [1, 0, 2.5, 1.3][e % 4],
          weging: [1, 2, 0.5, 0][e % 4],
          ...(e === 1 ? {} : { weging_se: [1, 2, 0.5, 3][e % 4] }),
          periode: String(1 + (e % 3)),
          type: e === 1 ? 'pta' : 'regular',
          structureMode: 'roman',
          questions: makeQuestions(r, 6 + (e % 3) * 4, { bonus: e % 2 === 0, diag: e === 2 }),
          obs_ids: obs.slice(0, 3).map((o) => o.id),
          subject,
          vakken,
          _meta: meta(T0 + e * 86_400_000, 'gebr-1756713600001', 1 + e),
        };
        const ops = opdrachten.filter((o) => fitsVak(o.vakken));
        if (e === 0 && ops.length) {
          // Saved coupling: one observatie explicitly empty, one with a deleted opdracht id.
          exam.opdrachten = {
            [obs[0].id]: ops.slice(0, 2).map((o) => o.id),
            [obs[1].id]: [],
            [obs[2].id]: [ops[0].id, 'opdracht_0000000000000'],
          };
          exam.opdrachtenCijfer = [
            { id: `cijfer-${T0 + 300}`, onder: 5.5, opdrachten: [ops[0].id] },
          ];
        }
        exams.push(exam);
      }
      // Empty exam: no scores at all. One-student exam: a single student has scores.
      const subjectJl = `${subject}-${jl}`;
      if (subjectJl === `${p.subjects[0]}-${p.jaarlagen[0]}`) {
        exams.push({
          id: examId(subject, 'Lege toets', year),
          title: 'Lege toets',
          jaarlaag: jl,
          schoolsoort: ['Havo'],
          n_term: 1,
          weging: 1,
          weging_se: 1,
          periode: '2',
          type: 'regular',
          structureMode: 'roman',
          questions: makeQuestions(r, 3),
          obs_ids: [],
          subject,
          vakken: [VAK[subject]],
          _meta: meta(T0, 'admin'),
        });
        exams.push({
          id: examId(subject, 'Toets één leerling', year),
          title: 'Toets één leerling',
          jaarlaag: jl,
          schoolsoort: ['Havo'],
          n_term: 1,
          weging: 1,
          weging_se: 1,
          periode: '2',
          type: 'regular',
          structureMode: 'alpha',
          questions: makeQuestions(r, 4, { bonus: true }),
          obs_ids: [],
          subject,
          vakken: [VAK[subject]],
          _meta: meta(T0, 'admin'),
        });
      }
    }
  }
  // Resit chain on the first exam: herkansing (attempt 2) and inhaal (attempt 3).
  const parent = exams[0];
  for (const [attempt, label] of [
    [2, 'HERKANSING'],
    [3, 'INHAAL'],
  ]) {
    const title = `${parent.title} — ${label}`;
    exams.push({
      ...structuredClone(parent),
      id: examId(parent.subject, title, year),
      title,
      description: label,
      attempt,
      parent_id: parent.id,
      questions: attempt === 3 ? makeQuestions(r, 5) : structuredClone(parent.questions),
      n_term: attempt === 3 ? 2 : parent.n_term,
      opdrachten: undefined,
      _meta: meta(T0 + 30 * 86_400_000, 'gebr-1756713600001'),
    });
  }
  // "Alleen puntentotaal" (step 47b, decision 99): P, B, D without RTTI on the first vak and
  // jaarlaag of the active year. Appended last and scored from its own PRNG (makeScores), so no
  // other exam or score changes.
  if (year === YEAR) {
    const subject = p.subjects[0];
    const jl = p.jaarlagen[0];
    const title = 'Puntentoets';
    exams.push({
      id: examId(subject, title, year),
      title,
      jaarlaag: jl,
      schoolsoort: ['Havo', 'Vwo'],
      n_term: 1,
      weging: 1,
      weging_se: 1,
      periode: '3',
      type: 'regular',
      structureMode: 'total',
      questions: [
        { id: 'P', max_points: 40, rtti: '', kind: 'normal' },
        { id: 'B', max_points: 4, rtti: '', kind: 'bonus' },
        { id: 'D', max_points: 6, rtti: '', kind: 'diag' },
      ],
      obs_ids: exams[0].obs_ids.slice(0, 2),
      subject,
      vakken: [VAK[subject]],
      _meta: meta(T0 + 40 * 86_400_000, 'gebr-1756713600001'),
    });
  }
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

function makeScores(p, rMain, students, groups, exams, observaties) {
  const records = new Map(); // `${subject}/${id}` -> record
  const rec = (subject, sid) => {
    const key = `${subject}/${sid}`;
    if (!records.has(key)) records.set(key, { student_id: sid, scores: {}, observations: {} });
    return records.get(key);
  };
  // The total exam draws from its own PRNG: adding it moved no other score (step 47b).
  const totalR = prng(p.seed + 47);
  for (const exam of exams) {
    if (exam.title === 'Lege toets') continue;
    const r = exam.structureMode === 'total' ? totalR : rMain;
    let takers = students.filter(
      (s) =>
        s.jaarlaag === exam.jaarlaag &&
        groups.some((g) => g.subject === exam.subject && g.student_ids.includes(s.id)),
    );
    if (exam.title === 'Toets één leerling') takers = takers.slice(0, 1);
    if (exam.parent_id) takers = takers.filter((_, i) => i % (exam.attempt === 2 ? 4 : 7) === 0);
    takers.forEach((s, idx) => {
      if (!exam.parent_id && r.chance(0.05)) return; // absent
      const qs = {};
      for (const q of exam.questions) {
        const v = scoreFor(r, q);
        if (v !== undefined) qs[q.id] = v;
      }
      // A student without this vak draws as well and is not written: the numbers of the other
      // vakken do not depend on who takes which wiskunde.
      const takes = takesExam(groups, s.id, exam);
      const record = takes ? rec(exam.subject, s.id) : { scores: {}, observations: {} };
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

/** Whether a student takes an exam: by the vak of their groups of that sectie and jaarlaag. */
const takesExam = (groups, studentId, exam) =>
  groups.some(
    (g) =>
      g.subject === exam.subject &&
      g.jaarlaag === exam.jaarlaag &&
      g.student_ids.includes(studentId) &&
      fits(g, exam),
  );

/**
 * The sectie Klassieke talen of one year (M3 decision 79): class a has the onderbouw vak, then
 * Latijn, and half of it Grieks as well. Drawn from its own PRNG.
 */
function makeKlassiek(p, r, students, year) {
  const docent = 'gebr-1756713600004';
  const groups = [];
  const exams = [];
  const add = (jl, vak, label, ids, titles) => {
    const name = `${jl}a ${label}`;
    groups.push({
      id: groupId(name, year),
      name,
      jaarlaag: jl,
      subject: 'kt',
      vak,
      schoolsoort: ['Gymnasium'],
      docenten: [docent],
      student_ids: ids,
      _meta: meta(T0, docent),
    });
    titles.forEach((title, e) =>
      exams.push({
        id: examId('kt', `${jl} ${title}`, year),
        title,
        jaarlaag: jl,
        schoolsoort: ['Gymnasium'],
        n_term: 1,
        weging: 1 + e,
        weging_se: 1,
        periode: String(1 + e),
        type: 'regular',
        structureMode: 'roman',
        questions: makeQuestions(r, 8),
        obs_ids: [],
        subject: 'kt',
        vakken: [vak],
        _meta: meta(T0 + e * 86_400_000, docent),
        kind: 'toets',
        diagnostic: false,
      }),
    );
  };
  for (const jl of p.jaarlagen) {
    const ids = students.filter((s) => s.stamklas === `${jl}a`).map((s) => s.id);
    if (Number(jl) <= 3) {
      add(jl, KT_OB, 'kt', ids, ['Mythen en taal', 'Woorden en naamvallen']);
      continue;
    }
    add(jl, '1110', 'latijn', ids, ['Latijn vertalen', 'Latijn cultuur']);
    const half = ids.filter((_, i) => i % 2 === 0);
    add(jl, '1111', 'grieks', half, ['Grieks vertalen', 'Grieks cultuur']);
  }
  return { groups, exams };
}

/**
 * The cases that a teacher meets during the year, one of each, in the active year of `school`. They are
 * made after the draws (the last one draws from its own PRNG), so no other student or score moves.
 */
const schoolCases = {
  /** A toets for only some of its groups: wiskunde A of klas 5, not C (badge `HV5A02`). */
  beforeScores(exams) {
    exams.find((e) => e.id === `wi-5-toets-h3-${YEAR}`).vakken = ['1024'];
  },

  afterScores({ students, groups, exams, scores }) {
    const group = (name) => groups.find((g) => g.name === name);
    const move = (id, from, to) => {
      from.student_ids = from.student_ids.filter((s) => s !== id);
      to.student_ids.push(id);
    };

    // Changed group: a student without wiskunde D goes from 5d wisb to 5b wisa. The scores of the
    // wiskunde B toetsen stay.
    const wisB = group('5d wisb');
    const wisD = group('5d wisd').student_ids;
    move(
      wisB.student_ids.find((id) => !wisD.includes(id)),
      wisB,
      group('5b wisa'),
    );

    // Without a group: a new student of klas 2, in no group of any sectie yet.
    students.push({
      id: '901101',
      voornaam: 'Nieuw',
      tussenvoegsel: '',
      achternaam: 'Zonder-Groep',
      stamklas: '2b',
      geslacht: 'X',
      jaarlaag: '2',
      schoolsoort: ['Havo'],
    });

    // A group made after the toetsen: no toets names it (M3 decision 72). Four students of 2b and
    // of 2d moved to it, and keep their scores.
    const later = {
      ...structuredClone(group('2b nat')),
      id: groupId('2e nat', YEAR),
      name: '2e nat',
      student_ids: [],
      _meta: meta(T0 + 120 * 86_400_000, 'admin'),
    };
    for (const from of [group('2b nat'), group('2d nat')])
      for (const id of from.student_ids.slice(-4)) move(id, from, later);
    groups.push(later);

    // One vak in a higher year: a student of 4b takes natuurkunde with 5b, and has only the scores
    // of the klas 5 toetsen.
    const [early] = group('4b nat').student_ids;
    move(early, group('4b nat'), group('5b nat'));
    const nat5 = exams.filter((e) => e.subject === 'nat' && e.jaarlaag === '5');
    const r = prng(59);
    scores.find(([key]) => key === `nat/${early}`)[1] = {
      student_id: early,
      scores: Object.fromEntries(
        nat5.map((e) => [
          e.id,
          Object.fromEntries(
            e.questions.map((q) => [q.id, Math.round((0.5 + r.next() / 2) * q.max_points)]),
          ),
        ]),
      ),
      observations: {},
    };
  },
};

export function generate(name, root) {
  if (name === 'demo') return generateDemo(root).root;
  const p = PROFILES[name];
  if (!p)
    throw new Error(
      `unknown fixture '${name}' (expected ${[...Object.keys(PROFILES), 'demo'].join(', ')})`,
    );
  const r = prng(p.seed);
  fs.mkdirSync(root, { recursive: true });

  // The 0.47 marker (decision 209): the fixture has the current shape, so `encrypt` seals it.
  writeJson(root, 'config.json', { activeYear: YEAR, schema_version: 3, genormaliseerd: true });
  for (const user of makeUsers(p)) writeJson(root, `gebruikers/${user.id}.json`, user);
  writeJson(root, 'school.json', {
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
  });
  copyAsset(root, 'figuur.png', 'afbeeldingen/school-logo.png');
  copyAsset(root, 'figuur.png', 'afbeeldingen/gebr-1756713600001.png');
  writeText(root, 'afbeeldingen/school-watermerk.svg', SVG);

  const observaties = makeObservaties(p);
  for (const o of observaties) writeJson(root, `observaties/${o.id}.json`, o);
  // Natuurkunde rubrics and PO observaties (step 21); the PO ones are not offered on tests.
  for (const o of PO_OBSERVATIES) writeJson(root, `observaties/${o.id}.json`, o);
  for (const r of RUBRICS) writeJson(root, `rubrics/${r.id}.json`, r);
  const opdrachten = makeOpdrachten(p, observaties, root);
  for (const o of opdrachten) writeJson(root, `opdrachten/${o.id}/opdracht.json`, o);

  const { secties } = schoolVakken({
    schoolsoorten: p.schoolsoort,
    secties: p.secties,
    combinaties: p.combinaties,
  });
  const years = p.prevYear ? [PREV_YEAR, YEAR] : [YEAR];
  const now = makeStudents(p, r);
  for (const year of years) {
    const students = year === PREV_YEAR ? lastYear(p, r, now) : now;
    const groups = makeGroups(p, students).map((g) => ({ ...g, id: g.id.replace(YEAR, year) }));
    const exams = makeExams(p, r, observaties, opdrachten, year);
    const cases = name === 'school' && year === YEAR ? schoolCases : undefined;
    cases?.beforeScores(exams);
    const scores = [...makeScores(p, r, students, groups, exams, observaties)];
    if (p.secties.includes('kt')) {
      const kt = makeKlassiek(p, prng(p.seed + Number(year.slice(0, 4))), students, year);
      const rKt = prng(p.seed + 79);
      scores.push(...makeScores(p, rKt, students, kt.groups, kt.exams, []));
      groups.push(...kt.groups);
      exams.push(...kt.exams);
    }
    placeExams(exams, groups, secties);
    cases?.afterScores({ students, groups, exams, scores });
    writeJson(root, `${year}/students-${year}.json`, { students });
    for (const g of groups) writeJson(root, `${year}/groups/${g.id}.json`, g);
    for (const e of exams) writeJson(root, `${year}/exams/${e.id}.json`, e);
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
      'usage: node tools/fixtures/generate.mjs <tiny|school|demo> <outDir> [--format 1.2]',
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
