// SPDX-License-Identifier: AGPL-3.0-or-later
// The `school` fixture (tools/fixtures/generate.mjs): a whole made-up school in two school years,
// with five secties. Everything is drawn from a fixed seed; no real people.
//
//   - klas 1-3: a (havo), b (havo/vwo, in klas 3 havo), c (vwo), d (gymnasium), all vakken together;
//     klas 4-6: groups per vak, by what each student chose. Havo stops after klas 5.
//   - natuurkunde and wiskunde combine havo and vwo, with gymnasium on its own; biologie combines vwo
//     and gymnasium; scheikunde all three. So the app has every kind of category to show.
//   - the active year runs until March: the toetsen of periode 3 are planned and empty.
//   - last year has the same students one klas lower, and those who left since.
//
// The odd cases are few and each has a name: `cases` below, listed in docs/testing.md.

import { examId, groupId, meta, prng } from './common.mjs';
import { gradeEstimate, makeQuestions, newStudent, scoreToets, shuffle } from './demo.mjs';
import { RUBRICS } from './rubrics.mjs';
import { KT_OB, placeExams, WIS_OB } from './vakken.mjs';

const YEAR = '2025-2026';
const PREV_YEAR = '2024-2025';
const SEED = 2026;
const DAY = 86_400_000;
const start = (year) => Date.UTC(Number(year.slice(0, 4)), 8, 1, 8, 0, 0);

const H = ['Havo'];
const HV = ['Havo', 'Vwo'];
const V = ['Vwo'];
const G = ['Gymnasium'];
const VG = ['Vwo', 'Gymnasium'];
const ALL = ['Havo', 'Vwo', 'Gymnasium'];
const SOORT = { H, HV, V, G };

export const SCHOOL_COMBINATIES = {
  nat: { schoolsoorten: [HV] },
  bio: { schoolsoorten: [VG] },
  schk: { schoolsoorten: [ALL] },
  wi: { schoolsoorten: [HV], vakken: [['1024', '1026']] },
};

// ── Docenten ────────────────────────────────────────────────────────────────────────────────────

const id = (n) => `gebr-175671360000${n}`;
const NATUUR = id(1);
const LEVEN = id(2);
/** No longer active: had groups last year. */
const SOM = id(3);
const OUDHEID = id(4);
const KRACHT = id(5);
const BLAD = id(6);
const STOF = id(7);
const GETAL = id(8);
const HOEK = id(9);

/** The docenten besides the first three, which `tiny` has as well. */
export const SCHOOL_DOCENTEN = [
  [OUDHEID, '', 'Oudheid', 'DOU', G, 'kt', '#d35400'],
  [KRACHT, '', 'Kracht', 'DKR', VG, 'nat', '#16a085'],
  [BLAD, 'van', 'Blad', 'DBL', ALL, 'bio', '#7f8c8d'],
  [STOF, '', 'Stof', 'DST', ALL, 'schk', '#c0392b'],
  [GETAL, '', 'Getal', 'DGE', HV, 'wi', '#2980b9'],
  [HOEK, 'van der', 'Hoek', 'DHO', ALL, 'wi', '#b8860b'],
].map(([key, tussenvoegsel, achternaam, afkorting, schoolsoort, vak, kleur]) => ({
  id: key,
  voornaam: 'Docent',
  tussenvoegsel,
  achternaam,
  afkorting,
  schoolsoort,
  vakken: [vak],
  kleur,
  foto: null,
  isAdmin: false,
  actief: true,
}));

/** The docent of a group: one takes havo and havo/vwo, the other vwo and gymnasium. */
function docent(sectie, soort, year) {
  const havo = soort.includes('Havo');
  if (sectie === 'nat') return havo ? NATUUR : KRACHT;
  if (sectie === 'bio') return havo && soort.length === 1 ? LEVEN : BLAD;
  if (sectie === 'schk') return havo ? NATUUR : STOF;
  if (sectie === 'kt') return OUDHEID;
  if (year === PREV_YEAR && soort.length === 1 && soort[0] === 'Vwo') return SOM;
  return havo ? GETAL : HOEK;
}

// ── Observaties of the bovenbouw ────────────────────────────────────────────────────────────────

/** Besides those of `makeObservaties`, which are for klas 1-3 (one per vak for every klas). */
export const SCHOOL_OBSERVATIES = [
  ['nat', ['1023'], ['Krachten niet ontbonden', 'Formule verkeerd omgeschreven']],
  ['bio', ['1018'], ['Oorzaak en gevolg verwisseld', 'Grafiek verkeerd afgelezen']],
  ['schk', ['1028'], ['Reactievergelijking klopt niet', 'Molverhouding vergeten']],
  ['wi', ['1024', '1026'], ['Kansen opgeteld in plaats van vermenigvuldigd', 'Afronden te vroeg']],
  ['wi', ['1025', '1027'], ['Kettingregel vergeten', 'Bewijs niet volledig']],
  ['kt', ['1110', '1111'], ['Naamval niet herkend', 'Vertaling te letterlijk']],
].flatMap(([sectie, subjects, namen], i) =>
  namen.map((naam, k) => ({
    id: `obs-${start(YEAR) + 150 + i * 2 + k}`,
    naam,
    icon: ['🧭', '🔁'][k],
    uitleg: `Uitleg bij "${naam.toLowerCase()}".`,
    leeradvies: `Leeradvies bij "${naam.toLowerCase()}".`,
    schoolsoort: sectie === 'kt' ? G : ALL,
    subjects,
    jaarlagen: ['4', '5', '6'],
    _meta: meta(start(YEAR), docent(sectie, sectie === 'kt' ? G : HV, YEAR)),
    toetstypes: ['toets'],
  })),
);

// ── Students ────────────────────────────────────────────────────────────────────────────────────

/** Class sizes of the active year. 3a starts at 900201 and 3b at 900226: the catalogue uses them. */
const SIZES = {
  1: { a: 26, b: 24, c: 27, d: 23 },
  2: { a: 25, b: 26, c: 27, d: 22 },
  3: { a: 25, b: 26, c: 27, d: 22 },
  4: { a: 24, b: 25, c: 27, d: 21 },
  5: { a: 22, b: 23, c: 26, d: 20 },
  6: { c: 25, d: 19 },
};
const LEFT = [
  [5, 'a', 22],
  [5, 'b', 24],
  [6, 'c', 24],
  [6, 'd', 20],
];
const levelOf = (jl, letter) => ({ a: 'H', b: jl <= 2 ? 'HV' : 'H', c: 'V', d: 'G' })[letter];

/** What a student takes in klas 4-6. */
function choose(r, s) {
  const havo = s.level === 'H';
  const natuur = r.chance(havo ? 0.45 : 0.55);
  const x = r.next();
  s.wis = natuur && x < 0.7 ? 'b' : s.level === 'V' && !natuur && x < 0.65 ? 'c' : 'a';
  s.d = s.wis === 'b' && s.level !== 'G' && r.chance(0.45);
  s.nat = natuur;
  s.schk = natuur;
  s.bio = r.chance(natuur ? 0.7 : 0.25);
  const y = r.next();
  s.kt = y < 0.3 ? ['latijn', 'grieks'] : y < 0.75 ? ['latijn'] : ['grieks'];
}

/** Every student with the place in each year: `at[year] = { jl, letter }`. */
function makeStudents(r, specialNames) {
  const ctx = { r, nextId: 900001 };
  const all = [];
  const add = (jl, letter, year) => {
    const s = newStudent(ctx, levelOf(jl, letter), jl);
    // Whoever came to klas 1-3 with a level keeps the strength within it (`scoreToets`).
    s.at = { [year]: { jl, letter } };
    choose(r, s);
    all.push(s);
    return s;
  };
  for (const [jl, classes] of Object.entries(SIZES))
    for (const [letter, size] of Object.entries(classes))
      for (let i = 0; i < size; i++) {
        const s = add(Number(jl), letter, YEAR);
        if (jl > 1) s.at[PREV_YEAR] = { jl: jl - 1, letter };
        // Names that stress escaping and layout, two in each of 3a, 3b and 3c.
        if (jl === '3' && letter !== 'd' && (i === 4 || i === 5))
          Object.assign(s, specialNames['abc'.indexOf(letter) * 2 + i - 4]);
      }
  ctx.nextId = 900901;
  for (const [jl, letter, size] of LEFT) for (let i = 0; i < size; i++) add(jl, letter, PREV_YEAR);
  return all;
}

const levelIn = (s, year) => levelOf(s.at[year].jl, s.at[year].letter);

function studentFile(s, year) {
  const { jl, letter } = s.at[year];
  return {
    id: s.id,
    voornaam: s.voornaam,
    tussenvoegsel: s.tussenvoegsel,
    achternaam: s.achternaam,
    stamklas: `${jl}${letter}`,
    geslacht: s.geslacht,
    jaarlaag: String(jl),
    schoolsoort: SOORT[levelIn(s, year)],
  };
}

// ── Groups ──────────────────────────────────────────────────────────────────────────────────────

const LABEL = { nat: 'nat', bio: 'biol', schk: 'schk', wi: 'wi', kt: 'kt' };
const WIS = { a: '1024', b: '1025', c: '1026', d: '1027' };
/** The klas in which a sectie starts. */
const FROM = { nat: 2, bio: 1, schk: 3, wi: 1, kt: 1 };
const VAK = { nat: '1023', bio: '1018', schk: '1028', wi: WIS_OB, kt: KT_OB };
/** At most this many students in one group of klas 4-6; more make two groups. */
const FULL = 28;

function makeGroups(students, year) {
  const groups = [];
  const add = (name, jl, subject, vak, schoolsoort, members, docenten) =>
    groups.push({
      id: groupId(name, year),
      name,
      jaarlaag: String(jl),
      subject,
      ...(vak ? { vak } : {}),
      schoolsoort,
      docenten: docenten ?? [docent(subject, schoolsoort, year)],
      student_ids: members.map((s) => s.id),
      _meta: meta(start(year), docent(subject, schoolsoort, year)),
    });
  const split = (prefix, label, jl, subject, vak, soort, members) => {
    const n = Math.ceil(members.length / FULL);
    for (let i = 0; i < n; i++)
      add(
        `${jl}${prefix} ${label}${i + 1}`,
        jl,
        subject,
        vak,
        soort,
        members.filter((_, k) => k % n === i),
      );
  };
  const inJaarlaag = (jl) => students.filter((s) => s.at[year].jl === jl);
  for (const subject of ['nat', 'bio', 'schk', 'wi', 'kt']) {
    for (let jl = FROM[subject]; jl <= 3; jl++)
      for (const letter of subject === 'kt' ? ['d'] : ['a', 'b', 'c', 'd'])
        add(
          `${jl}${letter} ${LABEL[subject]}`,
          jl,
          subject,
          VAK[subject],
          SOORT[levelOf(jl, letter)],
          inJaarlaag(jl).filter((s) => s.at[year].letter === letter),
        );
    for (const jl of [4, 5, 6]) {
      const of = (levels, takes) =>
        inJaarlaag(jl).filter((s) => levels.includes(levelIn(s, year)) && takes(s));
      const vak = (prefix, soort, levels, takes, label = LABEL[subject], key = VAK[subject]) =>
        split(prefix, label, jl, subject, key, soort, of(levels, takes));
      if (subject === 'nat')
        for (const [prefix, soort, level] of [
          ['h', H, 'H'],
          ['v', V, 'V'],
          ['g', G, 'G'],
        ])
          vak(prefix, soort, [level], (s) => s.nat);
      if (subject === 'bio' || subject === 'schk') {
        vak('h', H, ['H'], (s) => s[subject]);
        vak('vg', VG, ['V', 'G'], (s) => s[subject]);
      }
      if (subject === 'wi') {
        for (const [prefix, soort, level] of [
          ['h', H, 'H'],
          ['v', V, 'V'],
          ['g', G, 'G'],
        ])
          for (const w of ['a', 'b', 'c'])
            vak(prefix, soort, [level], (s) => s.wis === w, `wis${w}`, WIS[w]);
        // Wiskunde D is for havo and vwo together: too few for a group each.
        vak(jl === 6 ? 'v' : 'hv', jl === 6 ? V : HV, ['H', 'V'], (s) => s.d, 'wisd', WIS.d);
      }
      if (subject === 'kt')
        for (const [label, key] of [
          ['latijn', '1110'],
          ['grieks', '1111'],
        ])
          vak('g', G, ['G'], (s) => s.kt.includes(label), label, key);
    }
  }
  // Two cluster groups, whose students are also in their own group. The name of the one of
  // wiskunde does not say which wiskunde it has: no vak (M3 decision 63).
  const third = (takes) => inJaarlaag(6).filter((s) => levelIn(s, year) === 'V' && takes(s));
  for (const [subject, vak, takes] of [
    ['nat', VAK.nat, (s) => s.nat],
    ['wi', undefined, () => true],
  ])
    add(
      `6 ${subject} cluster`,
      6,
      subject,
      vak,
      V,
      third(takes).filter((_, i) => i % 3 === 0),
      [],
    );
  return groups;
}

// ── Toetsen ─────────────────────────────────────────────────────────────────────────────────────

/** Four chapters for klas 1-3 and four for klas 4-6. */
const TOPICS = {
  nat: [
    ['Krachten & Énergie', 'Elektriciteit', 'Licht en beeld', 'Geluid'],
    ['Beweging', 'Krachten', 'Elektrische schakelingen', 'Trillingen en golven'],
  ],
  bio: [
    ['Cellen', 'Planten', 'Voeding en vertering', 'Bloedsomloop'],
    ['Erfelijkheid', 'Ecologie', 'Hormonen en zenuwen', 'Evolutie'],
  ],
  schk: [
    ['Stoffen en mengsels', 'Verbranding', 'Atomen en moleculen', 'Reacties'],
    ['Zouten', 'Reactiesnelheid', 'Zuren en basen', 'Koolstofchemie'],
  ],
  wi: [
    ['Getallen', 'Vergelijkingen', 'Oppervlakte en inhoud', 'Grafieken'],
    ['Functies', 'Statistiek', 'Veranderingen', 'Kansrekening'],
  ],
  kt: [
    ['Mythen en taal', 'Woorden en naamvallen'],
    ['Vertalen', 'Cultuur'],
  ],
};

/** The categories of a sectie in a jaarlaag: a short key for the id, schoolsoorten, vakken. */
function categories(subject, jl) {
  const upper = jl >= 4;
  switch (subject) {
    case 'nat':
      return [
        ['', HV, ['1023']],
        ['g', G, ['1023']],
      ];
    case 'bio':
      return [
        ...(jl <= 5 ? [['h', H, ['1018']]] : []),
        ...(jl <= 2 ? [['hv', HV, ['1018']]] : []),
        ['vg', VG, ['1018']],
      ];
    case 'schk':
      return [['', ALL, ['1028']]];
    case 'wi':
      return upper
        ? [
            ['ac', HV, ['1024', '1026']],
            ['b', HV, ['1025']],
            ['d', HV, ['1027']],
            ['g-a', G, ['1024']],
            ['g-b', G, ['1025']],
          ]
        : [
            ['', HV, [WIS_OB]],
            ['g', G, [WIS_OB]],
          ];
    default:
      return upper
        ? [
            ['latijn', G, ['1110']],
            ['grieks', G, ['1111']],
          ]
        : [['', G, [KT_OB]]];
  }
}

const fits = (o, soort, vakken, jl) =>
  soort.every((x) => o.schoolsoort.includes(x)) &&
  (o.subjects ?? o.vakken).some((v) => vakken.includes(v)) &&
  (!o.jaarlagen.length || o.jaarlagen.includes(String(jl)));

function makeExams(r, year, observaties, opdrachten) {
  const exams = [];
  const add = (key, title, jl, subject, soort, vakken, fields) => {
    const e = {
      id: examId(subject, key, year),
      title,
      jaarlaag: String(jl),
      schoolsoort: soort,
      n_term: 1,
      weging: 1,
      periode: '1',
      type: 'regular',
      structureMode: 'roman',
      questions: [],
      obs_ids: [],
      subject,
      vakken,
      kind: 'toets',
      diagnostic: false,
      _meta: meta(start(year) + (exams.length % 60) * DAY, docent(subject, soort, year)),
      ...fields,
    };
    exams.push(e);
    return e;
  };
  for (const subject of ['nat', 'bio', 'schk', 'wi', 'kt'])
    for (let jl = FROM[subject]; jl <= 6; jl++)
      for (const [cat, soort, vakken] of categories(subject, jl)) {
        const topics = TOPICS[subject][jl >= 4 ? 1 : 0];
        const obs = observaties.filter(
          (o) => o.toetstypes.includes('toets') && fits(o, soort, vakken, jl),
        );
        topics.forEach((topic, k) => {
          const last = k === topics.length - 1;
          // Natuurkunde klas 3 has the ids of `tiny`: the e2e tests use them.
          const place = subject === 'nat' && jl === 3 && !cat ? [] : [jl, cat];
          const e = add(
            [...place, 'toets', `h${k + 1}`].filter(Boolean).join(' '),
            `Toets H${k + 1} ${topic}`,
            jl,
            subject,
            soort,
            vakken,
            {
              n_term: [1, 1.2, 1, 0.9][k],
              weging: last ? 2 : 1,
              // Klas 5 and 6, and the last toets of klas 4, count for the school exam.
              ...(jl >= 5 || (jl === 4 && last) ? { type: 'pta', weging_se: last ? 3 : 2 } : {}),
              periode: String([1, 1, 2, 3][k]),
              questions: makeQuestions(r, r.int(7, 11)),
              obs_ids: obs.slice(0, 4).map((o) => o.id),
              difficulty: jl >= 4 ? ({ b: 0.6, d: 0.6 }[cat] ?? 0.35) : 0.3,
            },
          );
          const op = opdrachten.find((o) => fits(o, soort, vakken, jl));
          if (k === 0 && op && obs.length) {
            e.opdrachten = { [obs[0].id]: [op.id] };
            e.opdrachtenCijfer = [
              { id: `cijfer-${start(year) + exams.length}`, onder: 5.5, opdrachten: [op.id] },
            ];
          }
        });
      }
  return { exams, add };
}

/** A resit of `parent`: its questions, observaties and category; `questions` for other ones. */
function resit(parent, attempt, year, questions) {
  const label = attempt === 2 ? 'HERKANSING' : 'INHAAL';
  const { opdrachten: _, opdrachtenCijfer: __, ...own } = structuredClone(parent);
  return {
    ...own,
    id: parent.id.replace(year, `${label.toLowerCase()}-${year}`),
    title: `${parent.title} — ${label}`,
    description: label,
    attempt,
    parent_id: parent.id,
    obs_from_parent: true,
    ...(questions ? { questions } : {}),
    _meta: meta(start(year) + 90 * DAY, parent._meta.createdBy),
  };
}

// ── One school year ─────────────────────────────────────────────────────────────────────────────

function makeYear(r, year, all, observaties, opdrachten, secties) {
  const now = year === YEAR;
  const students = all.filter((s) => s.at[year]);
  const byId = new Map(students.map((s) => [s.id, s]));
  const groups = makeGroups(students, year);
  const { exams, add } = makeExams(r, year, observaties, opdrachten);
  const group = (name) => groups.find((g) => g.name === name);
  const exam = (key) => exams.find((e) => e.id === `${key}-${year}`);
  const move = (sid, from, to) => {
    from.student_ids = from.student_ids.filter((x) => x !== sid);
    if (!to.student_ids.includes(sid)) to.student_ids.push(sid);
  };

  // Odd toetsen, one of each.
  add('lege toets', 'Lege toets', 2, 'nat', HV, ['1023'], { questions: makeQuestions(r, 3) });
  add('toets één leerling', 'Toets één leerling', 2, 'nat', HV, ['1023'], {
    structureMode: 'alpha',
    questions: makeQuestions(r, 4),
  });
  add('diagnostische toets', 'Diagnostische toets Licht', 2, 'nat', HV, ['1023'], {
    diagnostic: true,
    weging: 0,
    questions: makeQuestions(r, 6),
  });
  add('puntentoets', 'Puntentoets', 3, 'nat', HV, ['1023'], {
    structureMode: 'total',
    periode: '2',
    questions: [
      { id: 'P', max_points: 40, rtti: '', kind: 'normal' },
      { id: 'B', max_points: 4, rtti: '', kind: 'bonus' },
      { id: 'D', max_points: 6, rtti: '', kind: 'diag' },
    ],
  });
  const rubric = RUBRICS.find((x) => x.id === 'rubric-onderzoek');
  const po = add('4 po onderzoek', 'PO Eigen onderzoek', 4, 'nat', HV, ['1023'], {
    kind: 'po',
    rubric_id: rubric.id,
    periode: '2',
    n_term: undefined,
    structureMode: undefined,
    projectgroepen: [],
  });
  const h1 = exam('nat-toets-h1');
  const bonus = { section: 'III', max_points: 2, rtti: 'T2', kind: 'bonus', diff: 0 };
  const diag = { section: 'III', max_points: 1, rtti: 'I', kind: 'diag', diff: 0 };
  const n = h1.questions.length;
  h1.questions.push({ id: `q${n + 1}`, number: n + 1, ...bonus });
  h1.questions.push({ id: `q${n + 2}`, number: n + 2, ...diag });
  // A link to an opdracht that was deleted, and an observatie without any opdracht.
  h1.opdrachten[h1.obs_ids[1]] = [];
  h1.opdrachten[h1.obs_ids[2]] = ['opdracht_0000000000000'];
  exam('bio-2-h-toets-h3').weging = 0;
  exam('schk-3-toets-h2').n_term = 0;
  exam('schk-3-toets-h3').n_term = 2.5;
  // For only some of its groups: wiskunde A of klas 5, not C (badge `HV5A02`).
  if (now) exam('wi-5-ac-toets-h2').vakken = ['1024'];
  // One vak in a higher year: a student of 4a takes natuurkunde with klas 5.
  if (now) {
    const from = group('4h nat1');
    move(from.student_ids[0], from, group('5h nat1'));
  }
  // Data from before the rule: a student in both vakken of a combination (last year only).
  if (!now) group('5v wisc1').student_ids.push(group('5v wisa1').student_ids[0]);
  placeExams(exams, groups, secties);

  // Scores.
  const records = new Map();
  const rec = (subject, sid) => {
    const key = `${subject}/${sid}`;
    if (!records.has(key)) records.set(key, { student_id: sid, scores: {}, observations: {} });
    return records.get(key);
  };
  const takersOf = (e) => {
    const ids = e.groepen.flatMap((g) => {
      const found = groups.find((x) => x.id === g);
      return found.vak ? found.student_ids : [];
    });
    return [...new Set(ids)].sort().map((sid) => byId.get(sid));
  };
  const score = (e, s, better = 0) => {
    const { jl } = s.at[year];
    const as = { ...s, jl, level: levelIn(s, year), ability: s.ability + better };
    const scores = scoreToets(r, as, e);
    const record = rec(e.subject, s.id);
    record.scores[e.id] = scores;
    const grade = gradeEstimate(e, scores);
    if (e.obs_ids.length && r.chance(grade < 5.5 ? 0.65 : grade < 7 ? 0.3 : 0.07))
      record.observations[e.id] = [r.pick(e.obs_ids)];
    return grade;
  };
  const absent = new Map();
  const failed = new Map();
  for (const e of exams) {
    if (e.title === 'Lege toets' || (now && e.periode === '3')) continue;
    if (e.kind === 'po') continue;
    let takers = takersOf(e);
    if (e.title === 'Toets één leerling') takers = takers.slice(0, 1);
    for (const s of takers) {
      if (e.structureMode === 'total') {
        rec(e.subject, s.id).scores[e.id] = { P: r.int(14, 38), B: r.int(0, 4), D: r.int(1, 6) };
        continue;
      }
      if (takers.length > 1 && r.chance(0.04)) {
        absent.set(e.id, [...(absent.get(e.id) ?? []), s]);
        continue;
      }
      if (score(e, s) < 5.5) failed.set(e.id, [...(failed.get(e.id) ?? []), s]);
    }
  }
  // The PO: projectgroepen of two or three within a group, graded with the rubric.
  for (const g of groups.filter((x) => po.groepen.includes(x.id))) {
    const ids = shuffle(r, g.student_ids);
    while (ids.length) {
      const size = ids.length === 4 ? 2 : Math.min(ids.length, 3);
      const members = ids.splice(0, size).sort();
      const pg = { id: `${po.id}-pg${po.projectgroepen.length + 1}`, student_ids: members };
      po.projectgroepen.push(pg);
      const points = Object.fromEntries(
        rubric.categories.map((c) => [c.id, r.int(Math.ceil(c.max * 0.4), c.max)]),
      );
      for (const sid of members) {
        const record = rec('nat', sid);
        record.scores[po.id] = { ...points };
        record.po = { [po.id]: { projectgroep: pg.id } };
      }
    }
  }

  // Resits: inhaal for who was absent, herkansing for some who failed. The one of klas 3 has other
  // questions than its original (a deliberate case).
  const again = (e, attempt, takers, questions) => {
    const next = resit(e, attempt, year, questions);
    exams.push(next);
    for (const s of takers) score(next, s, attempt === 2 ? 0.4 : 0);
  };
  const away = (e) => absent.get(e.id) ?? [];
  again(h1, 3, away(h1), makeQuestions(r, 5));
  // In wiskunde and biologie: of the toets of klas 1-3 that most students missed.
  for (const subject of ['wi', 'bio']) {
    const lower = exams.filter((e) => e.subject === subject && Number(e.jaarlaag) <= 3);
    const [most] = lower.sort((a, b) => away(b).length - away(a).length);
    again(most, 3, away(most));
  }
  for (const key of ['nat-5-toets-h1', 'wi-5-ac-toets-h1', 'schk-6-toets-h1'])
    again(exam(key), 2, (failed.get(exam(key).id) ?? []).slice(0, 8));
  placeExams(exams, groups, secties);

  // The two odd toetsen have no difficulty, so the loop above gave them only zeros. Their scores come
  // from random numbers of their own: the rest of the data does not depend on them.
  const oddR = prng(SEED + 1);
  for (const key of ['nat-toets-n-leerling', 'nat-diagnostische-toets']) {
    const e = { ...exam(key), difficulty: 0.3 };
    for (const s of takersOf(e)) {
      const record = rec('nat', s.id);
      if (record.scores[e.id])
        record.scores[e.id] = scoreToets(oddR, { ...s, ...s.at[year], level: levelIn(s, year) }, e);
    }
  }

  // Wrongly typed scores, a grade that the docent changed, and a score that was not entered.
  const typed = takersOf(exam('nat-toets-h3')).map((s) => rec('nat', s.id));
  const h3 = exam('nat-toets-h3');
  const [q1, q2] = h3.questions;
  const made = typed.filter((x) => x.scores[h3.id]);
  made[1].scores[h3.id][q1.id] = 'abc';
  made[2].scores[h3.id][q1.id] = String(q1.max_points + 2);
  made[3].scores[h3.id][q2.id] = '1,5,0';
  delete made[4].scores[h3.id][q2.id];
  made[5].overrides = { [h3.id]: { cijfer: 7.5, berekend: 7.1 } };

  if (now) casesAfterScores({ group, groups, move, byId });
  const files = students.map((s) => studentFile(s, year));
  // Without a group: a new student of klas 2, in no group of any sectie yet.
  if (now)
    files.push({
      id: '901101',
      voornaam: 'Nieuw',
      tussenvoegsel: '',
      achternaam: 'Zonder-Groep',
      stamklas: '2b',
      geslacht: 'X',
      jaarlaag: '2',
      schoolsoort: HV,
    });
  return {
    year,
    students: files,
    groups,
    exams: exams.map(({ difficulty: _, questions, ...e }) => ({
      ...JSON.parse(JSON.stringify(e)),
      questions: questions.map(({ diff: __, ...q }) => q),
    })),
    scores: [...records],
  };
}

/** What happened in the groups after the toetsen of the active year. */
function casesAfterScores({ group, groups, move, byId }) {
  // Changed group: a student without wiskunde D goes from wiskunde B to A in klas 5. The scores of
  // the wiskunde B toetsen stay.
  const wisB = group('5h wisb1');
  move(
    wisB.student_ids.find((sid) => !byId.get(sid).d),
    wisB,
    group('5h wisa1'),
  );
  // A group made after the toetsen: no toets names it (M3 decision 72). Four students of 2a and of
  // 2c moved to it, and keep their scores.
  const later = {
    ...structuredClone(group('2a nat')),
    id: groupId('2e nat', YEAR),
    name: '2e nat',
    schoolsoort: HV,
    student_ids: [],
    _meta: meta(start(YEAR) + 120 * DAY, 'admin'),
  };
  for (const from of [group('2a nat'), group('2c nat')])
    for (const sid of from.student_ids.slice(-4)) move(sid, from, later);
  groups.push(later);
}

/** Both school years, ready to be written. */
export function buildSchool({ observaties, opdrachten, secties, specialNames }) {
  const r = prng(SEED);
  const all = makeStudents(r, specialNames);
  const last = (jl, letter, i) =>
    all.filter((s) => s.at[YEAR]?.jl === jl && s.at[YEAR].letter === letter)[i];
  // Stayed down a year, and went from vwo to havo after klas 3.
  last(4, 'b', 3).at[PREV_YEAR] = { jl: 4, letter: 'b' };
  last(4, 'a', 3).at[PREV_YEAR] = { jl: 3, letter: 'c' };
  return [PREV_YEAR, YEAR].map((year) => makeYear(r, year, all, observaties, opdrachten, secties));
}
