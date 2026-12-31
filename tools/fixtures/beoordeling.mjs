// SPDX-License-Identifier: AGPL-3.0-or-later
// The `beoordeling` fixture (1.6, M6 decisions 71-88; docs/reference/data-files-v3.md, "Beoordeling
// (1.6)"): a small sectie wiskunde in klas 2 with a class havo/vwo, a havo and a vwo class, and a
// toets of every taxonomie and cijferbepaling. A fixture of its own, so `tiny`, `school` and
// `demo` stay as they were. Every name is made up; seeded, so always the same.

import fs from 'node:fs';
import path from 'node:path';
import { examId, groupId, meta, prng, writeJson } from './common.mjs';
import { placeExams, schoolVakken, WIS_OB } from './vakken.mjs';

const YEAR = '2025-2026';
const T0 = Date.UTC(2025, 9, 6, 8, 0, 0);
const DOCENT = 'gebr-1756713700001';
const JAARLAAG = '2';
const SOORTEN = ['Havo', 'Vwo'];

const VOORNAMEN = ['Abel', 'Bente', 'Casper', 'Dora', 'Ezra', 'Fleur', 'Guus', 'Hedda', 'Ivo'];
const ACHTERNAMEN = ['Appelboom', 'Bergsma', 'Cools', 'Dijkgraaf', 'Eshuis', 'Feenstra'];

/** Class, its schoolsoorten and how many students it has. */
const KLASSEN = [
  ['2hv', SOORTEN, 6],
  ['2h', ['Havo'], 4],
  ['2v', ['Vwo'], 4],
];

const RTTI = ['R', 'T1', 'T2', 'I'];
export const NIVEAUS = { obit: ['O', 'B', 'I', 'T'], bloom: ['O', 'B', 'T', 'A', 'E', 'C'] };

/** Eight questions of 5 punten, so `L` is 40, and one bonus question. */
function questions(taxonomie) {
  const levels = NIVEAUS[taxonomie];
  const level = (i) => {
    if (taxonomie === undefined) return { rtti: RTTI[i % 4] };
    // The seventh has no level chosen: it counts in the cijfer only.
    return { rtti: '', ...(levels && i !== 6 ? { niveau: levels[i % levels.length] } : {}) };
  };
  return Array.from({ length: 9 }, (_, i) => ({
    id: `q${i + 1}`,
    section: ['I', 'II', 'III'][Math.floor(i / 3)],
    number: i + 1,
    max_points: i === 8 ? 2 : 5,
    ...level(i),
    kind: i === 8 ? 'bonus' : 'normal',
  }));
}

const cesuur = (percentage) => ({ percentage, cijfer: 5.5 });

/** Title, taxonomie, norm and other fields. */
const TOETSEN = [
  ['H1 Gewoon', undefined, undefined],
  ['H2 OBIT', 'obit', undefined],
  ['H3 Bloom met een cesuur', 'bloom', { methode: 'cesuur', ...cesuur(60) }],
  ['H4 Geen met goed per punt', 'geen', { methode: 'goed', punten: 4 }],
  ['H5 Fout per punt', undefined, { methode: 'fout', punten: 4 }],
  [
    'H6 Twee cijfers',
    undefined,
    { methode: 'cesuur', apart: { havo: cesuur(50), vwo: cesuur(60) } },
  ],
  [
    'H7 Twee cijfers met de N-term',
    'obit',
    { methode: 'nterm', apart: { havo: { n_term: 1.2 }, vwo: { n_term: 0.8 } } },
  ],
  ['H8 Alleen totaal', undefined, { methode: 'goed', punten: 4 }],
];

function makeExams() {
  const exams = TOETSEN.map(([title, taxonomie, norm], i) => {
    const total = title === 'H8 Alleen totaal';
    return {
      id: examId('wi', title, YEAR),
      title,
      subject: 'wi',
      vakken: [WIS_OB],
      jaarlaag: JAARLAAG,
      schoolsoort: SOORTEN,
      kind: 'toets',
      diagnostic: false,
      n_term: 1,
      ...(norm ? { norm } : {}),
      ...(taxonomie ? { taxonomie } : {}),
      weging: i === 5 ? 2 : 1,
      periode: String(1 + Math.floor(i / 2)),
      type: 'regular',
      structureMode: total ? 'total' : 'roman',
      questions: total
        ? [
            { id: 'P', max_points: 40, rtti: '', kind: 'normal' },
            { id: 'B', max_points: 2, rtti: '', kind: 'bonus' },
            { id: 'D', max_points: 0, rtti: '', kind: 'diag' },
          ]
        : questions(taxonomie),
      obs_ids: [],
      _meta: meta(T0 + i * 86_400_000, DOCENT),
    };
  });
  const [, , , , , twee, nterm] = exams;
  twee.opdrachtenCijfer = [
    { id: `cijfer-${T0 + 1}`, onder: 5.5, voor: 'havo', opdrachten: [] },
    { id: `cijfer-${T0 + 2}`, onder: 5.5, voor: 'vwo', opdrachten: [] },
  ];
  // Another number of marks than the original (M6 decision 77), and the same taxonomie.
  const title = `${nterm.title} — HERKANSING`;
  const { norm: _norm, ...rest } = nterm;
  exams.push({
    ...rest,
    id: examId('wi', title, YEAR),
    title,
    description: 'HERKANSING',
    attempt: 2,
    parent_id: nterm.id,
    obs_from_parent: true,
    _meta: meta(T0 + 20 * 86_400_000, DOCENT),
  });
  return exams;
}

function makeScores(r, students, groups, exams) {
  return students.map((s) => {
    const record = { student_id: s.id, scores: {}, observations: {} };
    const own = groups.find((g) => g.student_ids.includes(s.id)).id;
    for (const e of exams) {
      if (!e.groepen.includes(own) || (e.parent_id && !r.chance(0.4))) continue;
      record.scores[e.id] = Object.fromEntries(
        e.questions
          .filter((q) => q.max_points > 0)
          .map((q) => {
            const share = q.id === 'P' ? 0.4 + r.next() * 0.6 : Math.sqrt(r.next());
            return [q.id, r.chance(0.03) ? 'N' : Math.round(share * q.max_points * 2) / 2];
          }),
      );
    }
    return record;
  });
}

export function generateBeoordeling(root) {
  const r = prng(16);
  fs.mkdirSync(root, { recursive: true });
  writeJson(root, 'config.json', { activeYear: YEAR, schema_version: 3, genormaliseerd: true });
  const user = (id, voornaam, achternaam, afkorting, isAdmin) => ({
    id,
    voornaam,
    tussenvoegsel: '',
    achternaam,
    afkorting,
    vakken: ['wi'],
    kleur: '#2e86de',
    foto: null,
    isAdmin,
    actief: true,
  });
  writeJson(root, 'gebruikers/admin.json', user('admin', 'Administrator', '', 'ADM', true));
  writeJson(root, `gebruikers/${DOCENT}.json`, user(DOCENT, 'Docent', 'Som', 'DSO', false));

  const vakken = schoolVakken({
    schoolsoorten: SOORTEN,
    secties: ['wi'],
    combinaties: { wi: { schoolsoorten: [SOORTEN], vakken: [] } },
    extra: { wi: { voorzitter: DOCENT, secretaris: null, gast: false } },
  });
  vakken.secties.wi.combinatiesBevestigd = true;
  vakken.secties.wi.taxonomie = { [WIS_OB]: 'obit', 1025: 'bloom', 1026: 'geen' };
  writeJson(root, 'school.json', {
    naam: 'Synthetische School',
    schoolsoort: SOORTEN,
    minAppVersion: '1.6.0',
    ...vakken,
  });

  const students = KLASSEN.flatMap(([klas, schoolsoort, count]) =>
    Array.from({ length: count }, () => ({ klas, schoolsoort })),
  ).map(({ klas, schoolsoort }, i) => ({
    id: String(916001 + i),
    voornaam: r.pick(VOORNAMEN),
    tussenvoegsel: r.pick(['', '', 'van']),
    achternaam: r.pick(ACHTERNAMEN),
    stamklas: klas,
    geslacht: r.pick(['M', 'V', 'X']),
    jaarlaag: JAARLAAG,
    schoolsoort,
  }));
  const groups = KLASSEN.map(([klas, schoolsoort]) => ({
    id: groupId(`${klas} wis`, YEAR),
    name: `${klas} wis`,
    jaarlaag: JAARLAAG,
    subject: 'wi',
    vak: WIS_OB,
    schoolsoort,
    docenten: [DOCENT],
    student_ids: students.filter((s) => s.stamklas === klas).map((s) => s.id),
    _meta: meta(T0, 'admin'),
  }));
  const exams = makeExams();
  placeExams(exams, groups, vakken.secties);
  const scores = makeScores(r, students, groups, exams);
  const id = (n) => exams[n].id;
  // Overwritten: both ways with one mark and per level (M6 decision 79).
  scores[0].overrides = {
    [id(0)]: { cijfer: 6, berekend: 5.5 },
    [id(5)]: { apart: { havo: { cijfer: 7, berekend: 5.5 } } },
  };
  scores[1].overrides = {
    [id(5)]: {
      apart: { havo: { cijfer: 6.5, berekend: 6.4 }, vwo: { cijfer: 5.5, berekend: null } },
    },
    [id(6)]: { cijfer: 6, berekend: 5.5 },
  };

  writeJson(root, `${YEAR}/students-${YEAR}.json`, { students });
  for (const g of groups) writeJson(root, `${YEAR}/groups/${g.id}.json`, g);
  for (const e of exams) writeJson(root, `${YEAR}/exams/${e.id}.json`, e);
  for (const s of scores) writeJson(root, `${YEAR}/scores/wi/${s.student_id}.json`, s);

  const advies = (n) => ({ laag: `Advies ${n} laag.`, midden: `Advies ${n} midden.`, hoog: '' });
  for (const [taxonomie, levels] of Object.entries(NIVEAUS)) {
    const below = levels.slice(0, -1);
    writeJson(root, `templates/${taxonomie}/${WIS_OB}_${JAARLAAG}.json`, {
      uitleg: Object.fromEntries(levels.map((n) => [n, `Uitleg ${n}.`])),
      leeradvies: Object.fromEntries(below.map((n) => [n, advies(n)])),
      grenswaarden: Object.fromEntries(below.map((n) => [n, { laag_midden: 40, midden_hoog: 70 }])),
    });
  }

  const bericht = '20251007T080000000Z-1a2b3c4d';
  writeJson(root, path.posix.join('berichten', `toets_${YEAR}_${id(1)}`, `${bericht}.json`), {
    id: bericht,
    author: DOCENT,
    createdAt: '2025-10-07T08:00:00.000Z',
    text: `${String.fromCharCode(0xfffc)} was te lang.`,
    tags: [{ kind: 'vraag', id: 'q3', label: '3', maxPoints: 5, niveau: 'I' }],
    deleted: false,
  });
  return root;
}
