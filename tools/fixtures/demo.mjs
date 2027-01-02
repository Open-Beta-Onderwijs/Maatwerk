// SPDX-License-Identifier: AGPL-3.0-or-later
// The `demo` fixture: the made-up wiskunde sectie of the public demo (PLAN.md M1.1, decisions 24
// and 30-37). Six school years, 2021-2022 to the current 2026-2027, built in passes:
//
//   1. the groups of every year (the school's structure is the same every year, decision 31);
//   2. the students, year by year: a new klas 1 each year, the moves of decision 32 driven by the
//      year before's grades, placement in the groups (decision 33);
//   3. the exams and scores of each year (decision 34): every student has an ability that drifts
//      a little per year and an R/T1/T2/I profile, which give the points.
//
// The grade this file computes (`gradeEstimate`) only steers the moves. The app
// computes every grade it shows with `maatwerk-grades` from the points written here. The one
// exception is `berekend` of the overwritten grade (`enterPartly`), which the app compares with its own.
//
// `buildDemo()` returns the model (for the checks in generate.test.mjs); `generateDemo(root)`
// writes it and returns a short summary for the user's check (stop 0).

import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyFile, examId, groupId, meta, prng, writeJson, writeText } from './common.mjs';
import {
  ACHTERNAMEN,
  BOVENBOUW_TOPICS,
  DOCENTEN,
  ONDERBOUW_TOPICS,
  OBSERVATIES,
  OPDRACHTEN,
  PO_OBSERVATIES,
  RTTI_TEMPLATE,
  RUBRIC,
  VOORNAMEN_M,
  VOORNAMEN_V,
  VOORNAMEN_X,
  opdrachtTyp,
} from './demo-content.mjs';
import {
  PERIODES,
  linkQuestions,
  opdrachtOnderwerpen,
  periodeBovenbouw,
  periodeOnderbouw,
  writeOnderwerpen,
} from './demo-onderwerpen.mjs';
import { placeExams, schoolVakken, WIS_OB } from './vakken.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATES = path.join(HERE, '../../crates/maatwerk-core/assets/templates');

export const DEMO_YEARS = [
  '2021-2022',
  '2022-2023',
  '2023-2024',
  '2024-2025',
  '2025-2026',
  '2026-2027',
];
const CURRENT = DEMO_YEARS.length - 1;
/** In the current year only periods up to this one are scored (decision 34: mid-year). */
const CURRENT_LAST_PERIOD = 2;
const SEED = 2050;
/** The observaties have their own numbers: other observaties change no student and no score. */
const SEED_OBS = 2028;
const t0 = (y) => Date.UTC(2021 + y, 8, 1, 8, 0, 0); // 1 September of school year y
const ADMIN = 'admin';

/** Student schoolsoort per level code. */
export const SOORT = {
  H: ['Havo'],
  HV: ['Havo', 'Vwo'],
  V: ['Vwo'],
  G: ['Gymnasium'],
};
const VG = ['Vwo', 'Gymnasium'];

/** Onderbouw classes (decision 31): [prefix, letter] per jaarlaag; the prefix is the level. */
const OB_CLASSES = {
  1: [
    ['H', 'A'],
    ['H', 'B'],
    ['HV', 'C'],
    ['V', 'D'],
    ['V', 'E'],
    ['G', 'F'],
  ],
  2: [
    ['H', 'A'],
    ['H', 'B'],
    ['HV', 'C'],
    ['V', 'D'],
    ['V', 'E'],
    ['G', 'F'],
  ],
  3: [
    ['H', 'A'],
    ['H', 'B'],
    ['V', 'C'],
    ['V', 'D'],
    ['G', 'E'],
  ],
};
/** Bovenbouw stamklas letters per level (decision 37). */
const BB_LETTERS = { H: ['A', 'B', 'C'], V: ['A', 'B'], G: ['A'] };
const LAST_JL = { H: 5, V: 6, G: 6 };

/** Bovenbouw wiskunde groups (decisions 31 and 36): [suffix, wiskunde, number]. */
const BB_GROUPS = {
  H: [
    ['wisa1', 'A', 1],
    ['wisa2', 'A', 2],
    ['wisb3', 'B', 3],
  ],
  VG: [
    ['wisa1', 'A', 1],
    ['wisa2', 'A', 2],
    ['wisb3', 'B', 3],
    ['wisb4', 'B', 4],
    ['wisc5', 'C', 5],
    ['wisd6', 'D', 6],
  ],
};
const WIS_VAK = { A: '1024', B: '1025', C: '1026', D: '1027' };
const SCHOOLSOORTEN = ['Havo', 'Vwo', 'Gymnasium'];
/** Vwo & gymnasium, and wiskunde A & C, take their exams together (M3 decision 76). */
const COMBINATIES = { wi: { schoolsoorten: [VG], vakken: [['1024', '1026']] } };

/** Bovenbouw exam tracks: which wiskunde they serve (decision 33). */
const TRACKS = {
  HA: { side: 'H', wis: ['A'] },
  HB: { side: 'H', wis: ['B'] },
  VAC: { side: 'VG', wis: ['A', 'C'] },
  VB: { side: 'VG', wis: ['B'] },
  VD: { side: 'VG', wis: ['D'] },
};

/**
 * How hard the exams are for the students who take them (logit above their mean ability, M3
 * decision 114): a teacher pitches an exam at the class, and wiskunde gives many onvoldoendes. The
 * group averages come out between about 5,3 and 6,7.
 */
const PITCH = { OB: 0.68, HA: 0.66, HB: 0.7, VAC: 0.66, VB: 0.74, VD: 0.64 };
/** A project gives better grades than a toets. */
const PITCH_PO = 0.12;

const RTTI = ['R', 'T1', 'T2', 'I'];
/**
 * The toetsen of the current year with what 1.6 adds (PLAN.md M6.5 d), by the key of `yearExams`; a resit
 * has the same as its original. Written by `examFile`: the model keeps the RTTI letters, so no student,
 * score or observatie depends on this. The docent of the demo teaches both classes.
 */
const TWEE = (methode, havo, vwo) => ({ norm: { methode, apart: { havo, vwo } } });
const TWEE_NTERM = (havo, vwo) => TWEE('nterm', { n_term: havo }, { n_term: vwo });
const cesuur = (percentage) => ({ percentage, cijfer: 5.5 });
export const BEOORDELING = {
  // The havo/vwo class of klas 2: two marks for every toets of the year.
  '2-hv-t1': TWEE_NTERM(1.3, 0.7),
  '2-hv-t2': TWEE('cesuur', cesuur(45), cesuur(55)),
  '2-hv-t3': TWEE_NTERM(1.3, 0.7),
  '2-hv-t4': TWEE_NTERM(1.2, 0.6),
  '2-hv-t5': TWEE_NTERM(1.3, 0.7),
  '2-hv-t6': TWEE_NTERM(1.3, 0.7),
  // Klas 3 havo: one toets with OBIT, one with a Cesuur.
  '3-h-t2': { taxonomie: 'obit' },
  '3-h-t4': { norm: { methode: 'cesuur', ...cesuur(45) } },
};
/** Both go from easy to hard, in four levels. */
const RTTI_OBIT = { R: 'O', T1: 'B', T2: 'I', I: 'T' };

/** How much harder each RTTI category is (logit shift). */
const RTTI_DIFF = { R: -1.0, T1: -0.25, T2: 0.45, I: 0.95 };

// ── Small maths helpers ─────────────────────────────────────────────────────────────────────────

const sigmoid = (x) => 1 / (1 + Math.exp(-x));
const clamp = (x, lo, hi) => Math.min(hi, Math.max(lo, x));
const round1 = (x) => Math.round(x * 10) / 10;
function gauss(r, mean = 0, sd = 1) {
  const u = Math.max(r.next(), 1e-12);
  const v = r.next();
  return mean + sd * Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}
function binomial(r, n, p) {
  let k = 0;
  for (let i = 0; i < n; i++) if (r.next() < p) k++;
  return k;
}
export function shuffle(r, arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(r.next() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * The generator's own grade estimate (n-term rule without its bounds, PO 10 × points / max):
 * steers the moves only, never written (see the file comment).
 */
export function gradeEstimate(exam, scores) {
  if (exam.kind === 'po') {
    const max = RUBRIC.categories.reduce((s, c) => s + c.max, 0);
    const pts = RUBRIC.categories.reduce((s, c) => s + (scores[c.id] ?? 0), 0);
    return clamp((10 * pts) / max, 1, 10);
  }
  let L = 0;
  let S = 0;
  for (const q of exam.questions) {
    L += q.max_points;
    const v = scores[q.id];
    if (typeof v === 'number') S += v;
  }
  return clamp(1 + (9 * S) / L + (exam.n_term - 1), 1, 10);
}

// ── Pass 1: groups ──────────────────────────────────────────────────────────────────────────────

/** Every group of one year, empty; students are placed in pass 2. */
function yearGroups(y) {
  const year = DEMO_YEARS[y];
  const out = [];
  const add = (name, jl, schoolsoort, vak, extra) =>
    out.push({ name, jl, schoolsoort, vak, year, ...extra, student_ids: [] });
  for (const jl of [1, 2, 3])
    for (const [prefix, letter] of OB_CLASSES[jl])
      add(`${prefix}${jl}${letter}wi`, jl, SOORT[prefix], WIS_OB, {
        kind: 'class',
        level: prefix,
        stamklas: `${prefix}${jl}${letter}`,
      });
  for (const jl of [4, 5])
    for (const [suffix, wis, nr] of BB_GROUPS.H)
      add(`H${jl}${suffix}`, jl, SOORT.H, WIS_VAK[wis], {
        kind: 'bb',
        side: 'H',
        wis,
        nr,
      });
  for (const jl of [4, 5, 6])
    for (const [suffix, wis, nr] of BB_GROUPS.VG)
      add(`VG${jl}${suffix}`, jl, VG, WIS_VAK[wis], {
        kind: 'bb',
        side: 'VG',
        wis,
        nr,
      });
  return out;
}

/** Docenten per group: the eligible active docent with the fewest groups so far that year. */
function assignDocenten(groups, y) {
  const active = DOCENTEN.filter((d) => d.vanaf <= y && y <= d.tot);
  const load = new Map(active.map((d) => [d.id, 0]));
  for (const g of groups) {
    const fits = active.filter((d) => d.schoolsoort.some((s) => g.schoolsoort.includes(s)));
    // Rotate the tie order per year, so docenten change groups between years.
    const order = fits.map((d, i) => [d, (i + y * 2) % fits.length]);
    order.sort((a, b) => load.get(a[0].id) - load.get(b[0].id) || a[1] - b[1]);
    const d = order[0][0];
    load.set(d.id, load.get(d.id) + 1);
    g.docenten = [d.id];
  }
  if (y !== CURRENT) return;
  // The demo starts at Havo: its docent gets havo classes, also of the first toets of the list, so
  // Scores invoeren opens with a group they may fill in (M3 decision 116).
  for (const pair of [
    ['H1Awi', 'H4wisb3'],
    ['H3Bwi', 'V3Cwi'],
  ]) {
    const [a, b] = pair.map((name) => groups.find((g) => g.name === name));
    [a.docenten, b.docenten] = [b.docenten, a.docenten];
  }
}

// ── Pass 2: students ────────────────────────────────────────────────────────────────────────────

const ABILITY_MEAN = { H: -0.55, HV: 0, V: 0.45, G: 0.85 };

export function newStudent(ctx, level, jl, { abilityMean, wis } = {}) {
  const { r } = ctx;
  const x = r.next();
  const geslacht = x < 0.01 ? 'X' : x < 0.505 ? 'V' : 'M';
  const voornaam = r.pick(
    geslacht === 'X' ? VOORNAMEN_X : geslacht === 'V' ? VOORNAMEN_V : VOORNAMEN_M,
  );
  const [tussenvoegsel, achternaam] = r.pick(ACHTERNAMEN);
  // R/T1/T2/I profile: a personal offset per category plus, for half the students, a pattern.
  const rtti = Object.fromEntries(RTTI.map((t) => [t, gauss(r, 0, t === 'I' ? 0.5 : 0.35)]));
  const kind = r.next();
  if (kind < 0.3) {
    rtti.R += 0.5;
    rtti.T1 += 0.2;
    rtti.I -= 0.6;
  } else if (kind < 0.5) {
    rtti.R -= 0.3;
    rtti.T2 += 0.3;
    rtti.I += 0.6;
  }
  const s = {
    id: String(ctx.nextId++),
    voornaam,
    tussenvoegsel,
    achternaam,
    geslacht,
    ability: gauss(r, abilityMean ?? ABILITY_MEAN[level], 0.7),
    rtti,
    habit: (ctx.rObs ?? r).pick(OBSERVATIES).id,
    level,
    jl,
    letter: null,
    wis: wis ?? null,
    d: false,
    nr: null,
    lastRepeat: false,
  };
  return s;
}

/** Wiskunde A/B/C (and D) for students entering the bovenbouw (decision 33). */
function chooseWiskunde(r, students) {
  const havo = students.filter((s) => s.level === 'H');
  const vg = students.filter((s) => s.level !== 'H');
  const ranked = (list) =>
    list.map((s) => [s, s.ability + gauss(r, 0, 0.8)]).sort((a, b) => b[1] - a[1]);
  ranked(havo).forEach(([s], i, all) => {
    s.wis = i < Math.round(all.length * 0.35) ? 'B' : 'A';
  });
  ranked(vg).forEach(([s], i, all) => {
    const n = all.length;
    s.wis = i < Math.round(n * 0.4) ? 'B' : 'A';
    s.d = s.wis === 'B' && r.chance(0.4);
  });
  // C (about 15%) from the others, by preference more than by grades.
  const rest = vg.filter((s) => s.wis === 'A');
  const c = rest.map((s) => [s, s.ability + gauss(r, 0, 1.5)]).sort((a, b) => a[1] - b[1]);
  for (const [s] of c.slice(0, Math.round(vg.length * 0.15))) s.wis = 'C';
}

/** Onderbouw class letter (balanced among the classes of the student's level). */
function placeOnderbouw(year, s) {
  const options = OB_CLASSES[s.jl].filter(([p]) => p === s.level).map(([, l]) => l);
  if (s.letter && options.includes(s.letter)) return;
  const size = (l) =>
    year.students.filter((o) => o.jl === s.jl && o.level === s.level && o.letter === l).length;
  s.letter = options.reduce((a, b) => (size(b) < size(a) ? b : a));
}

function placeBovenbouw(year, s) {
  const letters = BB_LETTERS[s.level];
  if (!(s.letter && letters.includes(s.letter))) {
    const size = (l) =>
      year.students.filter((o) => o.jl === s.jl && o.level === s.level && o.letter === l).length;
    s.letter = letters.reduce((a, b) => (size(b) < size(a) ? b : a));
  }
  if (s.level === 'H') {
    if (s.wis === 'C') s.wis = 'A';
    s.d = false;
  }
  if (s.wis === 'A' || s.wis === 'B') {
    const side = s.level === 'H' ? 'H' : 'VG';
    const nrs = BB_GROUPS[side].filter(([, w]) => w === s.wis).map(([, , nr]) => nr);
    if (!nrs.includes(s.nr)) {
      const size = (nr) =>
        year.students.filter(
          (o) =>
            o.jl === s.jl && (o.level === 'H') === (side === 'H') && o.wis === s.wis && o.nr === nr,
        ).length;
      s.nr = nrs.reduce((a, b) => (size(b) < size(a) ? b : a));
    }
  } else s.nr = null;
}

/**
 * M3 decision 118: the weakest wiskunde B student of H4 goes to wiskunde A after period 1 of the
 * current year. The groups are those of now (A); the toetsen of period 1 were still of B.
 */
const SWITCH_PERIOD = 2;
function switchToA(year) {
  const inB = year.groups.find((g) => g.name === 'H4wisb3');
  const s = year.students
    .filter((o) => inB.student_ids.includes(o.id))
    .reduce((a, b) => (b.ability < a.ability ? b : a));
  const inA = year.groups
    .filter((g) => g.side === 'H' && g.jl === 4 && g.wis === 'A')
    .reduce((a, b) => (b.student_ids.length < a.student_ids.length ? b : a));
  inB.student_ids = inB.student_ids.filter((id) => id !== s.id);
  inA.student_ids = [...inA.student_ids, s.id].sort((a, b) => Number(a) - Number(b));
  s.wis = 'A';
  s.nr = inA.nr;
  year.switched = { id: s.id, from: inB.name, to: inA.name };
}

/** The students of a group when an exam was taken: before the switch, the switcher was in B. */
function membersAt(year, g, exam) {
  const { id, from, to } = year.switched ?? {};
  if (!id || Number(exam.periode) >= SWITCH_PERIOD) return g.student_ids;
  if (g.name === to) return g.student_ids.filter((x) => x !== id);
  return g.name === from ? [...g.student_ids, id] : g.student_ids;
}

/** The stamklas a student has in a year. */
function stamklas(s) {
  return `${s.level}${s.jl}${s.letter}`;
}

/** Puts every student of the year in a stamklas and in their wiskunde groups. */
function placeAll(r, year) {
  const entering = year.students.filter((s) => s.jl >= 4 && !s.wis);
  chooseWiskunde(r, entering);
  // Stable order: students already placed keep their letter; newcomers fill the smallest.
  const order = [...year.students].sort((a, b) => (a.letter ? 0 : 1) - (b.letter ? 0 : 1));
  for (const s of order) {
    if (s.jl <= 3) placeOnderbouw(year, s);
    else placeBovenbouw(year, s);
  }
  for (const g of year.groups) g.student_ids = [];
  for (const s of year.students) {
    s.stamklas = stamklas(s);
    for (const g of groupsOf(year, s)) g.student_ids.push(s.id);
  }
  for (const g of year.groups) g.student_ids.sort((a, b) => Number(a) - Number(b));
}

function groupsOf(year, s) {
  if (s.jl <= 3) return year.groups.filter((g) => g.kind === 'class' && g.stamklas === stamklas(s));
  const side = s.level === 'H' ? 'H' : 'VG';
  return year.groups.filter(
    (g) =>
      g.kind === 'bb' &&
      g.side === side &&
      g.jl === s.jl &&
      ((g.wis === s.wis && (g.nr === s.nr || s.wis === 'C')) || (g.wis === 'D' && s.d)),
  );
}

/** The first year's students: a full school, jaarlaag 1 to 6. */
function initialStudents(ctx) {
  const { r } = ctx;
  const out = [];
  for (const jl of [1, 2, 3])
    for (const [level, letter] of OB_CLASSES[jl]) {
      const n = jl === 3 ? r.int(29, 33) - (level === 'G' ? 4 : 0) : r.int(24, 27);
      for (let i = 0; i < n; i++) {
        const s = newStudent(ctx, level, jl);
        s.letter = letter;
        out.push(s);
      }
    }
  const sizes = { 4: { H: 66, V: 60, G: 25 }, 5: { H: 62, V: 58, G: 24 }, 6: { V: 56, G: 23 } };
  for (const [jl, byLevel] of Object.entries(sizes))
    for (const [level, n] of Object.entries(byLevel))
      for (let i = 0; i < n + r.int(-3, 3); i++) out.push(newStudent(ctx, level, Number(jl)));
  return out;
}

function intake(ctx) {
  const out = [];
  for (const [level, letter] of OB_CLASSES[1])
    for (let i = 0, n = level === 'H' ? ctx.r.int(22, 25) : ctx.r.int(24, 27); i < n; i++) {
      const s = newStudent(ctx, level, 1);
      s.letter = letter;
      out.push(s);
    }
  return out;
}

/**
 * The move of one student from year y to y + 1 (decision 32). `avg` is the year's wiskunde
 * estimate; `hvVwo` says whether a HV2 student is in the upper half of their class.
 */
function decideMove(ctx, s, avg, hvVwo) {
  const { r } = ctx;
  const last = s.jl === LAST_JL[s.level === 'HV' ? 'H' : s.level];
  if (last) {
    if (avg < 4.3 && !s.lastRepeat && r.chance(0.3)) return 'repeat';
    if (s.level === 'H' && avg >= 7.5 && ctx.havoVwo < 3 && r.chance(0.1)) return 'havo-vwo';
    return 'diploma';
  }
  // About 3% repeat, mostly in klas 3 and 4 and mostly with low grades (other vakken count too). A 5
  // for wiskunde is no reason to repeat (M3 decision 114).
  if (!s.lastRepeat && avg < 6.5) {
    const base = s.jl === 3 || s.jl === 4 ? 0.05 : 0.02;
    if (r.chance(avg < 4.3 ? base * 3 : avg < 5 ? base * 1.5 : base * 0.6)) return 'repeat';
  }
  const leave = s.jl === 3 ? 0.04 : s.jl >= 4 ? 0.015 : 0.005;
  if (r.chance(leave)) return 'leave';
  if (s.level === 'HV' && s.jl === 2) return hvVwo ? 'hv-vwo' : 'hv-havo';
  if (s.level === 'H' && s.jl <= 2 && avg >= 7.8 && ctx.havoVwo < 3 && r.chance(0.12))
    return 'havo-vwo';
  if ((s.level === 'V' || s.level === 'G') && avg < 4 && r.chance(0.22)) return 'vwo-havo';
  if (s.level === 'G' && s.jl <= 4 && r.chance(0.025)) return 'gym-vwo';
  return 'up';
}

/** Applies a move: the student's state for the next year, or null when they leave. */
function applyMove(s, kind) {
  const next = { ...s, rtti: { ...s.rtti }, lastRepeat: kind === 'repeat' };
  switch (kind) {
    case 'repeat':
      return next;
    case 'leave':
    case 'diploma':
      return null;
    case 'hv-vwo':
      return { ...next, level: 'V', jl: 3, letter: null };
    case 'hv-havo':
      return { ...next, level: 'H', jl: 3, letter: null };
    case 'havo-vwo':
      // After the havo 5 diploma into V5; in the onderbouw into the next vwo year.
      return { ...next, level: 'V', jl: s.jl === 5 ? 5 : s.jl + 1, letter: null, nr: null };
    case 'vwo-havo':
      return { ...next, level: 'H', jl: Math.min(s.jl + 1, 5), letter: null, nr: null };
    case 'gym-vwo':
      return { ...next, level: 'V', jl: s.jl + 1, letter: null };
    default: {
      const jl = s.jl + 1;
      // Klas 3 has other letters than klas 2 (decision 31): keep H A/B, the rest is placed anew.
      const keep = jl <= 3 ? !(jl === 3 && s.level !== 'H') : s.jl >= 4;
      return { ...next, jl, letter: keep ? s.letter : null };
    }
  }
}

/** New students from elsewhere for a year (decision 32): vmbo-tl into H4, others at any jaarlaag. */
function instroom(ctx) {
  const { r } = ctx;
  const out = [];
  for (let i = 0, n = r.int(2, 4); i < n; i++)
    out.push({ s: newStudent(ctx, 'H', 4, { abilityMean: -0.3 }), kind: 'instroom-vmbo' });
  for (let i = 0, n = r.int(2, 5); i < n; i++) {
    const level = r.pick(['H', 'H', 'V', 'V', 'G']);
    const jl = r.int(1, LAST_JL[level] - (level === 'H' ? 1 : 1));
    const lvl = jl <= 2 && level !== 'G' && r.chance(0.2) ? 'HV' : level;
    out.push({ s: newStudent(ctx, lvl, jl), kind: 'instroom' });
  }
  return out;
}

// ── Pass 3: exams and scores ────────────────────────────────────────────────────────────────────

export function makeQuestions(r, count) {
  const shares = [
    ['R', 0.25],
    ['T1', 0.35],
    ['T2', 0.25],
    ['I', 0.15],
  ];
  const tags = [];
  // At least one question per category; the rest of the count goes to T1.
  for (const [t, f] of shares)
    for (let i = 0; i < Math.max(1, Math.floor(count * f)); i++) tags.push(t);
  while (tags.length < count) tags.push('T1');
  // Roughly R first, I last, with some mixing.
  const order = tags
    .map((t, i) => [t, i + gauss(r, 0, 1.5)])
    .sort((a, b) => a[1] - b[1])
    .map(([t]) => t);
  return order.map((rtti, i) => ({
    id: `q${i + 1}`,
    section: ['I', 'II', 'III'][Math.floor((i * 3) / count)],
    number: i + 1,
    max_points: rtti === 'R' ? r.int(1, 2) : rtti === 'I' ? r.int(3, 5) : r.int(2, 4),
    rtti,
    diff: gauss(r, 0, 0.35),
  }));
}

/**
 * Observaties offered on an exam, of its vakken and jaarlaag: those of its topic, the one for good work,
 * and then in turn one of each category (M3 decision 115, M5 decision 183). Which ones depends on the
 * topic only, so the toets offers the same every year.
 */
const OBS_PER_EXAM = 8;
const OBS_TURNS = ['vakspecifiek', 'metacognitief', 'basis', 'gedrag'];
function examObs(vakken, jl, topic) {
  const fits = OBSERVATIES.filter(
    (o) =>
      o.subjects.some((v) => vakken.includes(v)) &&
      (o.jaarlagen.length === 0 || o.jaarlagen.includes(String(jl))) &&
      (!o.topics || o.topics.includes(topic)) &&
      !o.not?.includes(topic),
  );
  const first = fits.filter((o) => o.topics || o.id === 'obs-demo-netjes');
  // 17 is a start value with a good mix for the first toetsen, the ones in the README.
  const own = prng([...`${jl} ${topic}`].reduce((a, c) => (a * 31 + c.codePointAt(0)) | 0, 17));
  const rest = OBS_TURNS.map((cat) =>
    shuffle(
      own,
      fits.filter((o) => o.cat === cat && !first.includes(o)),
    ),
  );
  const out = [...first];
  for (let i = 0; out.length < OBS_PER_EXAM && rest.some((l) => l.length); i++) {
    const o = rest[i % rest.length].shift();
    if (o) out.push(o);
  }
  return out.slice(0, OBS_PER_EXAM).map((o) => o.id);
}

function examOpdrachten(opdrachten, obsIds, vakken, jl) {
  const out = {};
  for (const obs of obsIds) {
    const ids = opdrachten
      .filter(
        (o) =>
          o.observaties.includes(obs) &&
          o.vakken.some((v) => vakken.includes(v)) &&
          (o.jaarlagen.length === 0 || o.jaarlagen.includes(String(jl))),
      )
      .map((o) => o.id);
    if (ids.length) out[obs] = ids;
  }
  return out;
}

/** The exams of one year, with the takers' group filter on each (`_groups`, not written). */
function yearExams(ctx, y, opdrachten) {
  const { r } = ctx;
  const year = DEMO_YEARS[y];
  const exams = [];
  const beoordeling = y === CURRENT ? BEOORDELING : {};
  const by = (i) => ctx.year.groups[i % ctx.year.groups.length].docenten[0];
  let seq = 0;
  // Ids from a short key, not the title: file names stay under the 64-byte limit.
  const base = (key, title, jl, extra) => {
    seq++;
    return {
      id: examId('wi', key, year),
      title,
      jaarlaag: String(jl),
      subject: 'wi',
      kind: 'toets',
      diagnostic: false,
      ...extra,
      ...(beoordeling[key] && { _beoordeling: beoordeling[key] }),
      _meta: meta(t0(y) + seq * 3_600_000, by(seq)),
    };
  };
  // Onderbouw exams per schoolsoort kind (decision 38): havo, havo/vwo (klas 1-2), vwo with
  // gymnasium.
  const obKinds = (jl) => [
    { key: 'h', soort: SOORT.H, levels: ['H'] },
    ...(jl <= 2 ? [{ key: 'hv', soort: SOORT.HV, levels: ['HV'] }] : []),
    { key: 'vg', soort: VG, levels: ['V', 'G'] },
  ];
  for (const jl of [1, 2, 3]) {
    const topics = ONDERBOUW_TOPICS[jl];
    for (const kind of obKinds(jl))
      topics.forEach((topic, k) => {
        const obs = examObs([WIS_OB], jl, topic);
        const e = base(`${jl}-${kind.key}-t${k + 1}`, `${jl}.${k + 1} ${topic}`, jl, {
          schoolsoort: kind.soort,
          vakken: [WIS_OB],
          n_term: [1, 1.2, 1, 0.9, 1.1, 1][k],
          weging: k % 3 === 2 ? 2 : 1,
          periode: String(periodeOnderbouw(k)),
          type: 'regular',
          structureMode: 'roman',
          questions: makeQuestions(r, r.int(10, 14)),
          obs_ids: obs,
          difficulty: PITCH.OB + gauss(r, 0, 0.16),
          _onderwerpen: { key: jl, topic },
          _toets: k + 1,
          _groups: (g) => g.kind === 'class' && g.jl === jl && kind.levels.includes(g.level),
        });
        exams.push(e);
      });
  }
  for (const [code, track] of Object.entries(TRACKS)) {
    const jls = track.side === 'H' ? [4, 5] : [4, 5, 6];
    const prefix = track.side === 'H' ? 'H' : 'VG';
    for (const jl of jls) {
      const topics = BOVENBOUW_TOPICS[code][jl];
      const vakken = track.wis.map((w) => WIS_VAK[w]);
      const _groups = (g) =>
        g.kind === 'bb' && g.side === track.side && g.jl === jl && track.wis.includes(g.wis);
      topics.slice(0, 4).forEach((topic, k) => {
        const obs = examObs(vakken, jl, topic);
        exams.push(
          base(`${prefix}${jl}-${code.slice(1)}-t${k + 1}`, `T${k + 1} ${topic}`, jl, {
            schoolsoort: track.side === 'H' ? SOORT.H : VG,
            vakken,
            n_term: [1, 1.1, 1, 1][k],
            weging: k === 3 ? 2 : 1,
            weging_se: k === 3 ? 3 : 2,
            periode: String(periodeBovenbouw(k)),
            type: 'pta',
            structureMode: 'roman',
            questions: makeQuestions(r, r.int(12, 16)),
            obs_ids: obs,
            difficulty: PITCH[code] + gauss(r, 0, 0.16),
            _onderwerpen: { key: code, topic },
            _toets: k + 1,
            _groups,
          }),
        );
      });
      exams.push(
        base(`${prefix}${jl}-${code.slice(1)}-po`, `PO ${topics[4]}`, jl, {
          kind: 'po',
          rubric_id: RUBRIC.id,
          schoolsoort: track.side === 'H' ? SOORT.H : VG,
          vakken,
          weging: 1,
          weging_se: 2,
          periode: '2',
          type: 'pta',
          questions: [],
          obs_ids: [],
          projectgroepen: [],
          difficulty: PITCH_PO,
          _groups,
        }),
      );
    }
  }
  for (const e of exams) {
    if (e._onderwerpen)
      e.questions = linkQuestions(e.questions, {
        ...e._onderwerpen,
        vakken: e.vakken,
        schoolsoorten: e.schoolsoort,
        seed: e.id,
      });
    e.difficulty += meanAbility(ctx.year, ctx.year.groups.filter(e._groups));
    const ops = examOpdrachten(opdrachten, e.obs_ids, e.vakken, e.jaarlaag);
    if (Object.keys(ops).length) e.opdrachten = ops;
    if (Number(e.jaarlaag) <= 3 && e._toets === 1) {
      const netjes = opdrachten.find((o) => o.naam.startsWith('Netjes'));
      // With two marks a rule for each, as the app makes them (M6.5 c).
      const niveaus = Object.keys(e._beoordeling?.norm?.apart ?? {});
      e.opdrachtenCijfer = (niveaus.length ? niveaus : [undefined]).map((voor, i) => ({
        id: `cijfer-${t0(y) + Number(e.jaarlaag) + 10 * i}`,
        onder: 5.5,
        ...(voor && { voor }),
        opdrachten: [netjes.id],
      }));
    }
  }
  return exams;
}

/** A resit of `parent`: the same questions, attempt 2 (herkansing) or 3 (inhaal). */
function resit(parent, attempt, y) {
  const label = attempt === 2 ? 'HERKANSING' : 'INHAAL';
  const title = `${parent.title} — ${label}`;
  const e = {
    ...parent,
    id: parent.id.replace(DEMO_YEARS[y], `${label.toLowerCase()}-${DEMO_YEARS[y]}`),
    title,
    description: label,
    attempt,
    parent_id: parent.id,
    obs_from_parent: true,
    questions: parent.questions.map((q) => ({ ...q })),
    _meta: meta(t0(y) + 60 * 86_400_000 + attempt, parent._meta.createdBy),
  };
  delete e.opdrachten;
  delete e.opdrachtenCijfer;
  return e;
}

/** The mean ability of the students of `groups`. */
function meanAbility(year, groups) {
  const ids = new Set(groups.flatMap((g) => g.student_ids));
  const members = year.students.filter((s) => ids.has(s.id));
  return members.reduce((a, s) => a + own(s), 0) / Math.max(1, members.length);
}

/**
 * Per student what the lessons take off the difference between the groups of an exam: a weaker
 * group gets more help with it, so the group averages stay closer together than chance puts them.
 */
function lessons(year, exam) {
  const groups = year.groups.filter(exam._groups);
  const all = meanAbility(year, groups);
  const out = new Map();
  for (const g of groups)
    for (const id of membersAt(year, g, exam)) out.set(id, 0.5 * (meanAbility(year, [g]) - all));
  return out;
}

/**
 * The ability that counts on an exam. Onderbouw exams are made for the schoolsoort (havo,
 * havo/vwo, vwo with gymnasium) and the lessons are pitched to the class, so most of the level
 * difference is taken out.
 */
const own = (s) => s.ability - (s.jl <= 3 ? 0.65 * ABILITY_MEAN[s.level] : 0);

export function scoreToets(r, s, exam) {
  const scores = {};
  for (const q of exam.questions) {
    const x = 1.15 * (own(s) + s.rtti[q.rtti] - RTTI_DIFF[q.rtti] - q.diff - exam.difficulty) + 1.0;
    const p = sigmoid(x);
    if (p < 0.3 && (q.rtti === 'T2' || q.rtti === 'I') && r.chance(0.25)) {
      scores[q.id] = 'N';
      continue;
    }
    scores[q.id] = binomial(r, q.max_points, p);
  }
  return scores;
}

/** How often a student gets observaties: [below 5,5, below 7, else] and the most at once. */
const OBS_CHANCE = {
  // In the onderbouw most of the stof is new, so there is more to note (M3 decision 115).
  onderbouw: { chance: [0.95, 0.75, 0.4], most: 3 },
  bovenbouw: { chance: [0.75, 0.4, 0.12], most: 2 },
};

/** Per RTTI category the share of its points that the student lost. */
function lostPerRtti(exam, scores) {
  const out = Object.fromEntries(RTTI.map((t) => [t, 0]));
  for (const t of RTTI) {
    const qs = exam.questions.filter((q) => q.rtti === t);
    const max = qs.reduce((a, q) => a + q.max_points, 0);
    const got = qs.reduce((a, q) => a + (Number(scores[q.id]) || 0), 0);
    if (max) out[t] = 1 - got / max;
  }
  return out;
}

/** "Tijd niet goed verdeeld" is about the last questions, and only true without points there. */
const LATE = 'obs-demo-tijd';
const lastQuestions = (exam) => exam.questions.slice(-2);

/**
 * The observaties of a student on an exam: those of its topic and of the points they lost. Each must
 * be true for the student (M5 decision 195): good work stands alone, and a skill needs a lost point.
 */
function pickObs(r, s, exam, grade, scores) {
  const { chance, most } = OBS_CHANCE[s.jl <= 3 ? 'onderbouw' : 'bovenbouw'];
  if (!r.chance(chance[grade < 5.5 ? 0 : grade < 7 ? 1 : 2])) return null;
  const offered = OBSERVATIES.filter((o) => exam.obs_ids.includes(o.id));
  const good = offered.filter((o) => o.weak === 0);
  if (good.length && grade >= 7.5 && r.chance(0.6)) return [r.pick(good).id];
  const lost = lostPerRtti(exam, scores);
  const weight = (o) =>
    o.weak *
    (0.15 + lost[o.rtti]) *
    (o.topics || o.id === LATE ? 2.2 : 1) *
    (o.id === s.habit ? 3 : 1);
  const late = lastQuestions(exam).every((q) => !Number(scores[q.id]));
  let pool = offered.filter(
    (o) => o.weak > 0 && (o.cat === 'gedrag' || lost[o.rtti] > 0) && (o.id !== LATE || late),
  );
  const n = grade < 5.5 ? r.int(most - 1, most) : grade < 7 ? r.int(1, most - 1) : 1;
  const out = [];
  while (out.length < n && pool.length) {
    let x = r.next() * pool.reduce((a, o) => a + weight(o), 0);
    const o = pool.find((c) => (x -= weight(c)) <= 0) ?? pool.at(-1);
    out.push(o.id);
    pool = pool.filter((c) => c !== o);
  }
  return out.length ? out.sort() : null;
}

/** Who missed a toets. More for the one with an inhaal, so that it has a few students. */
const ABSENT = 0.03;
const ABSENT_INHAAL = 0.08;

/** Scores the year's exams; returns score records and each student's grade estimates. */
function scoreYear(ctx, y, exams) {
  const { r, year } = ctx;
  const records = new Map();
  const rec = (id) => {
    if (!records.has(id)) records.set(id, { student_id: id, scores: {}, observations: {} });
    return records.get(id);
  };
  const grades = new Map(); // student id -> [{ exam, grade }]
  const addGrade = (id, exam, grade) => {
    if (!grades.has(id)) grades.set(id, []);
    grades.get(id).push({ exam, grade });
  };
  const byId = new Map(year.students.map((s) => [s.id, s]));
  const takersOf = (exam) => {
    const ids = new Set(year.groups.filter(exam._groups).flatMap((g) => membersAt(year, g, exam)));
    return [...ids].sort((a, b) => Number(a) - Number(b)).map((id) => byId.get(id));
  };
  const scored = (exam) => y < CURRENT || Number(exam.periode) <= CURRENT_LAST_PERIOD;
  const absent = new Map(); // exam id -> student ids

  for (const exam of exams) {
    const takers = takersOf(exam);
    if (exam.kind === 'po') {
      // Projectgroepen of two or three within each wiskunde group.
      const groups = year.groups.filter(exam._groups);
      let k = 0;
      for (const g of groups) {
        const ids = shuffle(
          r,
          g.student_ids.filter(
            (id) => !exam.projectgroepen.some((p) => p.student_ids.includes(id)),
          ),
        );
        while (ids.length) {
          const n = ids.length === 4 ? 2 : Math.min(ids.length, r.chance(0.6) ? 2 : 3);
          exam.projectgroepen.push({
            id: `${exam.id}-pg${++k}`,
            student_ids: ids.splice(0, n).sort((a, b) => Number(a) - Number(b)),
          });
        }
      }
      if (!scored(exam)) continue;
      for (const pg of exam.projectgroepen) {
        const members = pg.student_ids.map((id) => byId.get(id));
        const q = members.reduce((a, s) => a + own(s), 0) / members.length + gauss(r, 0, 0.35);
        const cats = Object.fromEntries(
          RUBRIC.categories.map((c) => [
            c.id,
            binomial(r, c.max, sigmoid(1.1 * (q - exam.difficulty) + 0.75)),
          ]),
        );
        const obs = r.chance(0.3) ? [r.pick(RUBRIC.obs_ids)] : [];
        for (const s of members) {
          const record = rec(s.id);
          record.scores[exam.id] = { ...cats };
          if (obs.length) record.observations[exam.id] = obs;
          record.po ??= {};
          record.po[exam.id] = {
            projectgroep: pg.id,
            categoryObs: {},
            categoryComments: {},
            comment: '',
            groupLines: [],
            ownLines: [],
          };
          addGrade(s.id, exam, gradeEstimate(exam, cats));
        }
      }
      continue;
    }
    if (!scored(exam)) continue;
    const away = [];
    const taught = lessons(year, exam);
    for (const s of takers) {
      if (r.chance(exam._toets === 3 && s.jl <= 3 ? ABSENT_INHAAL : ABSENT)) {
        away.push(s.id);
        continue;
      }
      const scores = scoreToets(r, { ...s, ability: s.ability - taught.get(s.id) }, exam);
      const grade = gradeEstimate(exam, scores);
      const record = rec(s.id);
      record.scores[exam.id] = scores;
      const obs = pickObs(ctx.rObs, s, exam, grade, scores);
      if (obs) record.observations[exam.id] = obs;
      // Empty, not wrong: `N` counts as the 0 points that were there, so no grade changes.
      if (obs?.includes(LATE)) for (const q of lastQuestions(exam)) scores[q.id] = 'N';
      addGrade(s.id, exam, grade);
    }
    absent.set(exam.id, away);
  }

  // Resits (decision 34: a few per year): inhaal of toets 3 in each onderbouw jaarlaag for the
  // students who missed it; herkansing of T2 in the exam years (H5, VG6) for some below 5,5. One
  // that nobody has to make is not planned (M3 decision 118).
  const resits = [];
  for (const parent of exams.filter((e) => e.kind === 'toets' && scored(e))) {
    const jl = Number(parent.jaarlaag);
    const missed = absent.get(parent.id) ?? [];
    if (jl <= 3 && parent._toets === 3 && missed.length) {
      const e = resit(parent, 3, y);
      resits.push(e);
      for (const id of missed) {
        const s = byId.get(id);
        const scores = scoreToets(r, s, e);
        rec(id).scores[e.id] = scores;
        addGrade(id, e, gradeEstimate(e, scores));
      }
    }
    if (parent._toets === 2 && (jl === 6 || (jl === 5 && parent.schoolsoort.includes('Havo')))) {
      const again = takersOf(parent).filter((s) => {
        const first = (grades.get(s.id) ?? []).find((g) => g.exam === parent);
        return first && first.grade < 5.5 && r.chance(0.6);
      });
      if (!again.length) continue;
      const e = resit(parent, 2, y);
      resits.push(e);
      for (const s of again) {
        const scores = scoreToets(r, { ...s, ability: s.ability + 0.3 }, e);
        rec(s.id).scores[e.id] = scores;
        addGrade(s.id, e, gradeEstimate(e, scores));
      }
    }
  }

  // Year average estimate: best attempt per exam family, weighted.
  const averages = new Map();
  for (const [id, list] of grades) {
    const best = new Map();
    for (const { exam, grade } of list) {
      const key = exam.parent_id ?? exam.id;
      const w = exams.find((e) => e.id === key)?.weging ?? exam.weging;
      if (!best.has(key) || best.get(key).grade < grade) best.set(key, { grade, w });
    }
    let sw = 0;
    let sg = 0;
    for (const { grade, w } of best.values()) {
      sw += w;
      sg += w * grade;
    }
    if (sw) averages.set(id, sg / sw);
  }
  return { records, resits, averages };
}

/**
 * A toets that its docent is still entering (M5 decision 182): the group's list, by achternaam as in
 * Scores invoeren, is filled for about three quarters, with two empty rows in between. The next
 * row is half filled and below it there is nothing. One grade is overwritten by the docent.
 */
const PARTLY = { exam: '1-h-t4', group: 'H1Awi', filled: 0.75, empty: [0.3, 0.55] };
function enterPartly(year) {
  const exam = year.exams.find((e) => e.id === examId('wi', PARTLY.exam, year.name));
  const group = year.groups.find((g) => g.name === PARTLY.group);
  const nl = (a, b) => a.localeCompare(b, 'nl', { sensitivity: 'base' });
  const rows = year.students
    .filter((s) => group.student_ids.includes(s.id))
    .sort((a, b) => nl(a.achternaam, b.achternaam) || nl(a.voornaam, b.voornaam));
  const record = (s) => year.records.get(s.id);
  const made = (s) => record(s)?.scores[exam.id];
  const from = Math.round(rows.length * PARTLY.filled);
  const active = rows.findIndex((s, i) => i >= from && made(s));
  // Whoever was away has an empty row already; two in all.
  const empty = rows.slice(0, active).flatMap((s, i) => (made(s) ? [] : [i]));
  for (const f of PARTLY.empty) {
    const i = Math.round(rows.length * f);
    if (empty.length < 2 && !empty.includes(i)) empty.push(i);
  }
  rows.forEach((s, i) => {
    if (!made(s) || (i < active && !empty.includes(i))) return;
    const rec = record(s);
    const scores = rec.scores[exam.id];
    delete rec.observations[exam.id];
    delete rec.scores[exam.id];
    if (i !== active) return;
    const done = exam.questions.slice(0, Math.ceil(exam.questions.length / 2));
    rec.scores[exam.id] = Object.fromEntries(done.map((q) => [q.id, scores[q.id]]));
  });
  // Just below 5,5: the docent gives the student the voldoende.
  const grade = (s) => gradeEstimate(exam, made(s));
  const near = rows
    .slice(0, active)
    .filter((s) => made(s) && grade(s) < 5.4)
    .reduce((a, b) => (grade(b) > grade(a) ? b : a));
  record(near).overrides = {
    [exam.id]: { cijfer: 5.5, berekend: round1(grade(near)) },
  };
  year.partly = { exam: exam.id, group: group.name, rows: rows.map((s) => s.id), active, empty };
}

// ── The whole model ─────────────────────────────────────────────────────────────────────────────

/** Builds the demo school in memory (nothing written). */
export function buildDemo() {
  const r = prng(SEED);
  const ctx = { r, rObs: prng(SEED_OBS), nextId: 210001, havoVwo: 0 };

  const opdrachten = OPDRACHTEN.map((o, i) => ({
    id: `opdracht_${t0(0) + 500 + i}`,
    naam: o.naam,
    beschrijving: o.beschrijving,
    schoolsoort: ['Havo', 'Vwo', 'Gymnasium'],
    vakken: o.vakken,
    jaarlagen: o.jaarlagen,
    observaties: o.obs,
    ...(o.onderwerpen.length && { onderwerpen: opdrachtOnderwerpen(o.vakken, o.onderwerpen) }),
    _meta: meta(t0(i % 4) + i * 86_400_000, DOCENTEN[i % 3].id),
    source: o,
  }));

  // Pass 1: the groups of every year.
  const years = DEMO_YEARS.map((name, y) => {
    const groups = yearGroups(y);
    assignDocenten(groups, y);
    return { name, y, groups, students: [], exams: [], records: new Map(), averages: new Map() };
  });

  // Passes 2 and 3, year by year.
  const moves = [];
  let students = initialStudents(ctx);
  for (const year of years) {
    ctx.year = year;
    year.students = students;
    placeAll(r, year);
    if (year.y === CURRENT) switchToA(year);
    year.snapshot = year.students.map((s) => ({
      id: s.id,
      voornaam: s.voornaam,
      tussenvoegsel: s.tussenvoegsel,
      achternaam: s.achternaam,
      stamklas: s.stamklas,
      geslacht: s.geslacht,
      jaarlaag: String(s.jl),
      schoolsoort: SOORT[s.level],
      level: s.level,
      wis: s.jl >= 4 ? s.wis : null,
      d: s.jl >= 4 && s.d,
    }));
    year.exams = yearExams(ctx, year.y, opdrachten);
    const { records, resits, averages } = scoreYear(ctx, year.y, year.exams);
    year.exams.push(...resits);
    placeExams(year.exams, year.groups.map(groupFile), demoSchool().secties);
    year.records = records;
    year.averages = averages;
    if (year.y === CURRENT) {
      enterPartly(year);
      break;
    }

    // Moves into the next year (decision 32).
    const hv2 = year.students.filter((s) => s.level === 'HV' && s.jl === 2);
    const hvRank = [...hv2].sort((a, b) => (averages.get(b.id) ?? 0) - (averages.get(a.id) ?? 0));
    const hvVwo = new Set(hvRank.slice(0, Math.round(hvRank.length / 2)).map((s) => s.id));
    const next = [];
    for (const s of year.students) {
      const avg = averages.get(s.id) ?? 6;
      const kind = decideMove(ctx, s, avg, hvVwo.has(s.id));
      if (kind === 'havo-vwo') ctx.havoVwo++;
      const after = applyMove(s, kind);
      moves.push({
        id: s.id,
        y: year.y,
        kind,
        avg,
        from: { jl: s.jl, level: s.level },
        to: after && { jl: after.jl, level: after.level },
      });
      if (after) {
        after.ability += gauss(r, 0, 0.2); // drift per year (decision 34)
        next.push(after);
      }
    }
    for (const s of intake(ctx)) {
      next.push(s);
      moves.push({
        id: s.id,
        y: year.y,
        kind: 'intake',
        from: null,
        to: { jl: 1, level: s.level },
      });
    }
    for (const { s, kind } of instroom(ctx)) {
      next.push(s);
      moves.push({ id: s.id, y: year.y, kind, from: null, to: { jl: s.jl, level: s.level } });
    }
    students = next;
  }
  return { years, moves, opdrachten };
}

// ── Writing ─────────────────────────────────────────────────────────────────────────────────────

const demoSchool = (extra) =>
  schoolVakken({ schoolsoorten: SCHOOLSOORTEN, secties: ['wi'], combinaties: COMBINATIES, extra });

function users() {
  const admin = {
    id: ADMIN,
    voornaam: 'Beheerder',
    tussenvoegsel: '',
    achternaam: '',
    afkorting: 'BEH',
    vakken: ['wi'],
    kleur: '#c0392b',
    foto: null,
    isAdmin: true,
    actief: true,
  };
  return [
    admin,
    ...DOCENTEN.map((d) => ({
      id: d.id,
      voornaam: d.voornaam,
      tussenvoegsel: d.tussenvoegsel,
      achternaam: d.achternaam,
      afkorting: d.afkorting,
      schoolsoort: d.schoolsoort,
      vakken: ['wi'],
      kleur: d.kleur,
      foto: null,
      isAdmin: false,
      actief: d.tot === CURRENT,
    })),
  ];
}

function groupFile(g) {
  return {
    id: groupId(g.name, g.year),
    name: g.name,
    jaarlaag: String(g.jl),
    subject: 'wi',
    vak: g.vak,
    schoolsoort: g.schoolsoort,
    docenten: g.docenten,
    student_ids: g.student_ids,
    _meta: meta(t0(DEMO_YEARS.indexOf(g.year)), g.docenten[0]),
  };
}

/** One tag mark per tag in a message text (docs/reference/data-files-v3.md, Berichten). */
const MARK = String.fromCharCode(0xfffc);

/**
 * Berichten (decision 39) on two scored exams of the demo docent's first onderbouw group: one
 * thread the docent has read, one with two messages after that. The authors are the voorzitter
 * and the secretaris, who may write in every exam thread of the vak.
 */
export function demoBerichten(model) {
  const docent = DOCENTEN.find((d) => d.rol === 'docent').id;
  const [vz, sec] = ['voorzitter', 'secretaris'].map((rol) => DOCENTEN.find((d) => d.rol === rol));
  const year = model.years[CURRENT];
  const group = year.groups.find((g) => g.kind === 'class' && g.docenten.includes(docent));
  const [read, unread] = year.exams
    .filter((e) => !e.parent_id && e.kind === 'toets' && e.periode === '1' && e._groups(group))
    .sort((a, b) => a.volgnummer - b.volgnummer);
  const fullName = (d) => [d.voornaam, d.tussenvoegsel, d.achternaam].filter(Boolean).join(' ');
  const vraag = (e, i) => {
    const q = e.questions[i];
    return {
      kind: 'vraag',
      id: q.id,
      label: `${q.section}${q.number}`,
      maxPoints: q.max_points,
      rtti: q.rtti,
    };
  };
  const collega = (d) => ({ kind: 'collega', id: d.id, label: fullName(d) });
  const docentD = DOCENTEN.find((d) => d.id === docent);
  const thread = (e) => `toets_${DEMO_YEARS[CURRENT]}_${e.id}`;
  let n = 0;
  const msg = (author, at, text, tags = []) => {
    const id = `${at.replace(/[-:]/g, '').replace('.', '')}-${(0x1a2b3c00 + ++n).toString(16)}`;
    return { id, author: author.id, createdAt: at, text, tags };
  };
  const threads = [
    {
      id: thread(read),
      messages: [
        msg(
          vz,
          '2026-10-08T14:05:00.000Z',
          `Bij ${MARK} rekenden veel leerlingen met de verkeerde eenheid. Geven we daar een half punt voor?`,
          [vraag(read, 2)],
        ),
        msg(
          sec,
          '2026-10-08T15:20:00.000Z',
          'Ik heb het bij mijn groepen zo gedaan, met een observatie erbij.',
        ),
        msg(
          vz,
          '2026-10-09T07:45:00.000Z',
          `Prima. ${MARK}, wil jij het bij je groep ook zo nakijken?`,
          [collega(docentD)],
        ),
      ],
      readAt: '2026-10-09T12:00:00.000Z',
    },
    {
      id: thread(unread),
      messages: [
        msg(
          sec,
          '2026-11-12T09:10:00.000Z',
          `Is ${MARK} niet te lastig voor deze jaarlaag? Bij mij scoorde bijna niemand de volle punten.`,
          [vraag(unread, unread.questions.length - 1)],
        ),
        msg(
          vz,
          '2026-11-12T10:30:00.000Z',
          `Zelfde beeld hier. ${MARK}, hoe ging het bij jouw groep?`,
          [collega(docentD)],
        ),
      ],
      readAt: null,
    },
  ];
  return { docent, threads };
}

function writeBerichten(root, model) {
  const { docent, threads } = demoBerichten(model);
  for (const t of threads)
    for (const m of t.messages) writeJson(root, `berichten/${t.id}/${m.id}.json`, m);
  const gelezen = Object.fromEntries(threads.filter((t) => t.readAt).map((t) => [t.id, t.readAt]));
  writeJson(root, `berichten-gelezen/${docent}.json`, { gelezen });
}

function examFile(e) {
  const { _groups, _toets, _onderwerpen, _beoordeling, difficulty, ...rest } = e;
  const obit = _beoordeling?.taxonomie === 'obit';
  return {
    ...rest,
    ..._beoordeling,
    questions: e.questions.map(({ diff, ...q }) =>
      obit ? { ...q, rtti: '', niveau: RTTI_OBIT[q.rtti] } : q,
    ),
  };
}

/** A short summary for the user's check (stop 0). */
function summarize(model) {
  const lines = ['Demo fixture: students per year (jaarlaag: H / HV / V / G)'];
  for (const year of model.years) {
    const per = [1, 2, 3, 4, 5, 6].map((jl) => {
      const c = (lvl) =>
        year.snapshot.filter((s) => s.jaarlaag === String(jl) && s.level === lvl).length;
      return `${jl}: ${c('H')}/${c('HV')}/${c('V')}/${c('G')}`;
    });
    lines.push(`  ${year.name}  ${String(year.snapshot.length).padStart(4)}  ${per.join('  ')}`);
  }
  const kinds = {};
  for (const m of model.moves) kinds[m.kind] = (kinds[m.kind] ?? 0) + 1;
  lines.push('Moves over five transitions:');
  lines.push(
    '  ' +
      Object.entries(kinds)
        .sort()
        .map(([k, n]) => `${k} ${n}`)
        .join(', '),
  );
  const cur = model.years[CURRENT];
  const sizes = cur.groups.map((g) => `${g.name} ${g.student_ids.length}`);
  lines.push(`Groups ${cur.name}:`);
  for (let i = 0; i < sizes.length; i += 8) lines.push('  ' + sizes.slice(i, i + 8).join(', '));
  const avgBy = (lvl) => {
    const prev = model.years[CURRENT - 1];
    const vals = prev.snapshot
      .filter((s) => s.level === lvl)
      .map((s) => prev.averages.get(s.id))
      .filter((v) => v !== undefined);
    return vals.length ? round1(vals.reduce((a, b) => a + b, 0) / vals.length) : '-';
  };
  lines.push(
    `Mean wiskunde estimate ${DEMO_YEARS[CURRENT - 1]}: H ${avgBy('H')}, HV ${avgBy('HV')}, V ${avgBy('V')}, G ${avgBy('G')}`,
  );
  // One student per kind of path, from the current year's students.
  const kindsOf = (id) => model.moves.filter((m) => m.id === id).map((m) => m.kind);
  const samples = [
    [
      'vwo all the way',
      (s, k) => s.jaarlaag === '6' && k.length === 5 && k.every((x) => x === 'up'),
    ],
    ['HV to vwo', (s, k) => s.jaarlaag === '6' && k.includes('hv-vwo')],
    ['HV to havo', (s, k) => s.jaarlaag === '5' && s.level === 'H' && k.includes('hv-havo')],
    ['repeated a year', (s, k) => s.jaarlaag >= '5' && k.includes('repeat')],
    ['vwo to havo', (s, k) => s.level === 'H' && k.includes('vwo-havo')],
    ['havo to vwo', (s, k) => k.includes('havo-vwo')],
    ['gymnasium to vwo', (s, k) => k.includes('gym-vwo')],
    ['from vmbo-tl', (s, k) => k.includes('instroom-vmbo') && s.jaarlaag === '5'],
  ];
  lines.push('Sample paths (students of the current year):');
  for (const [label, test] of samples) {
    const s = cur.snapshot.find((o) => test(o, kindsOf(o.id)));
    if (!s) {
      lines.push(`  ${label}: none`);
      continue;
    }
    const path = model.years
      .map((y) => y.snapshot.find((o) => o.id === s.id))
      .map((o, i) => (o ? `${DEMO_YEARS[i].slice(2, 4)}:${o.stamklas}` : null))
      .filter(Boolean);
    const name = `${s.voornaam} ${s.tussenvoegsel ? s.tussenvoegsel + ' ' : ''}${s.achternaam}`;
    lines.push(`  ${label}: ${s.id} ${name}: ${path.join(' > ')}`);
  }
  return lines.join('\n');
}

/** Writes the demo data folder into `root`; returns the summary text. */
export function generateDemo(root, model = buildDemo()) {
  writeJson(root, 'config.json', {
    activeYear: DEMO_YEARS[CURRENT],
    schema_version: 3,
    genormaliseerd: true,
  });
  for (const u of users()) writeJson(root, `gebruikers/${u.id}.json`, u);
  const [voorzitter, secretaris] = ['voorzitter', 'secretaris'].map(
    (rol) => DOCENTEN.find((d) => d.rol === rol).id,
  );
  const school = demoSchool({ wi: { voorzitter, secretaris } });
  writeJson(root, 'school.json', {
    naam: 'Demoschool',
    ondertitel: 'Fictieve school met verzonnen gegevens',
    schoolsoort: SCHOOLSOORTEN,
    logo: 'afbeeldingen/school-logo.svg',
    watermerk: 'afbeeldingen/school-watermerk.svg',
    minAppVersion: '1.6.0',
    periodes: PERIODES,
    ...school,
  });
  // Our own drawings (M3 decision 117); the rapport and the app make the black watermark light.
  for (const name of ['logo', 'watermerk'])
    copyFile(
      root,
      path.join(HERE, `assets/demo-school-${name}.svg`),
      `afbeeldingen/school-${name}.svg`,
    );
  const by = DOCENTEN[0].id;
  for (const o of [...OBSERVATIES, ...PO_OBSERVATIES]) {
    const { cat, weak, rtti, topics, not, ...rest } = o;
    writeJson(root, `observaties/${o.id}.json`, { ...rest, _meta: meta(t0(0), by) });
  }
  writeJson(root, `rubrics/${RUBRIC.id}.json`, { ...RUBRIC, _meta: meta(t0(0), by) });
  writeBerichten(root, model);
  writeOnderwerpen(root, by);
  for (const [vak, { jaarlagen }] of Object.entries(school.vakken))
    for (const jaarlaag of jaarlagen)
      writeText(
        root,
        `templates/rtti/${vak}_${jaarlaag}.json`,
        JSON.stringify(RTTI_TEMPLATE, null, 2),
      );
  for (const o of model.opdrachten) {
    const { source, ...file } = o;
    const dir = `opdrachten/${o.id}`;
    writeJson(root, `${dir}/opdracht.json`, file);
    writeText(root, `${dir}/opdracht.typ`, opdrachtTyp(source));
    copyFile(root, path.join(TEMPLATES, 'opdracht-main.typ'), `${dir}/main.typ`);
    copyFile(root, path.join(TEMPLATES, 'lib.typ'), `${dir}/lib.typ`);
  }
  for (const year of model.years) {
    const students = year.snapshot
      .map(({ level, wis, d, ...s }) => s)
      .sort((a, b) => Number(a.id) - Number(b.id));
    writeJson(root, `${year.name}/students-${year.name}.json`, { students });
    for (const g of year.groups) {
      const f = groupFile(g);
      writeJson(root, `${year.name}/groups/${f.id}.json`, f);
    }
    for (const e of year.exams) writeJson(root, `${year.name}/exams/${e.id}.json`, examFile(e));
    for (const [id, record] of year.records)
      writeJson(root, `${year.name}/scores/wi/${id}.json`, record);
  }
  return { root, summary: summarize(model) };
}
