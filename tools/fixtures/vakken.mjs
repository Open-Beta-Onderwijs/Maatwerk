// SPDX-License-Identifier: AGPL-3.0-or-later
// The 1.3 part of the fixtures (docs/reference/data-files-v3.md): the vakken and secties of
// `school.json`, and per exam its groups and its number within the category (M3 decisions 41, 47,
// 58, 68, 77). What `maatwerk_core::migrate_13` makes of a 1.2 school, and a sectie Klassieke
// talen (M3 decision 79).

const ONDERBOUW = ['1', '2', '3'];
const BOVENBOUW = ['4', '5', '6'];
const VWO = ['Vwo', 'Gymnasium'];
const GYM = ['Gymnasium'];

export const WIS_OB = 'x-wisob';
export const KT_OB = 'x-klasob';

/** key: [sectie, naam, jaarlagen, csv, letter, schoolsoorten (absent: all)] */
const VAKKEN = {
  1023: ['nat', 'Natuurkunde', [...ONDERBOUW, ...BOVENBOUW], ['nat', 'na', 'nk']],
  1018: ['bio', 'Biologie', [...ONDERBOUW, ...BOVENBOUW], ['biol', 'bio', 'bi']],
  1028: ['schk', 'Scheikunde', [...ONDERBOUW, ...BOVENBOUW], ['schk', 'sk', 'sch']],
  [WIS_OB]: ['wi', 'Wiskunde onderbouw', ONDERBOUW, ['wiskunde', 'wis', 'wi']],
  1024: ['wi', 'Wiskunde A', BOVENBOUW, ['wa', 'wia', 'wisa'], 'A'],
  1025: ['wi', 'Wiskunde B', BOVENBOUW, ['wb', 'wib', 'wisb'], 'B'],
  1026: ['wi', 'Wiskunde C', BOVENBOUW, ['wc', 'wic', 'wisc'], 'C', VWO],
  1027: ['wi', 'Wiskunde D', BOVENBOUW, ['wd', 'wid', 'wisd'], 'D'],
  [KT_OB]: ['kt', 'Klassieke talen onderbouw', ONDERBOUW, ['kt'], undefined, GYM],
  1110: ['kt', 'Latijnse taal en cultuur', BOVENBOUW, ['ltc', 'latijn'], 'L', GYM],
  1111: ['kt', 'Griekse taal en cultuur', BOVENBOUW, ['gtc', 'grieks'], 'G', GYM],
};
/** In the order of each sectie's list. */
const ORDER = {
  bio: ['Biologie', '🌱', ['1018']],
  nat: ['Natuurkunde', '⚡', ['1023']],
  schk: ['Scheikunde', '⚗️', ['1028']],
  wi: ['Wiskunde', '📐', [WIS_OB, '1024', '1025', '1026', '1027']],
  kt: ['Klassieke talen', '🏛️', [KT_OB, '1110', '1111']],
};

/**
 * `vakken` and `secties` of a school. `secties`: which it has; `combinaties` per sectie; `extra`
 * more fields per sectie (voorzitter, secretaris).
 */
export function schoolVakken({ schoolsoorten, secties, combinaties = {}, extra = {} }) {
  const out = { vakken: {}, secties: {} };
  for (const key of secties) {
    const [naam, emoji, vakken] = ORDER[key];
    for (const vak of vakken) {
      const [, vakNaam, jaarlagen, csv, letter, only] = VAKKEN[vak];
      out.vakken[vak] = {
        naam: vakNaam,
        ...(vak.startsWith('x-') ? {} : { codes: { havoVwo: vak } }),
        jaarlagen,
        schoolsoorten: schoolsoorten.filter((s) => !only || only.includes(s)),
        ...(letter ? { letter } : {}),
        csv,
      };
    }
    out.secties[key] = {
      ...extra[key],
      naam,
      emoji,
      vakken,
      combinaties: { schoolsoorten: [], vakken: [], ...combinaties[key] },
    };
  }
  return out;
}

const combined = (sets, items) => sets.find((set) => items.every((i) => set.includes(i))) ?? items;
const same = (a, b) => [...a].sort().join('+') === [...b].sort().join('+');

/**
 * Gives every exam of one year its `groepen` (the groups of its category) and its `volgnummer`:
 * per category from 1, by periode and then in the order of the list. A resit has the groups and
 * the number of its original.
 */
export function placeExams(exams, groups, secties) {
  const byId = new Map(exams.map((e) => [e.id, e]));
  const next = new Map();
  const place = (e) => {
    const sets = secties[e.subject].combinaties;
    const soorten = (item) => combined(sets.schoolsoorten, item.schoolsoort);
    const near = groups.filter(
      (g) =>
        g.subject === e.subject &&
        g.jaarlaag === e.jaarlaag &&
        g.schoolsoort.some((s) => e.schoolsoort.includes(s)) &&
        (!g.vak || e.vakken.includes(g.vak)),
    );
    const own = near.filter((g) => same(soorten(g), soorten(e)));
    e.groepen = (own.length ? own : near).map((g) => g.id);
    const key = [
      e.subject,
      e.jaarlaag,
      // The schoolsoorten of its groups, as the app and the migration (`migrate_13/exams.rs`).
      [...soorten(own[0] ?? near[0] ?? e)].sort().join('+'),
      [...combined(sets.vakken, e.vakken)].sort().join('+'),
    ].join('|');
    next.set(key, (next.get(key) ?? 0) + 1);
    e.volgnummer = Number(e.jaarlaag) * 100 + next.get(key);
  };
  exams
    .filter((e) => !e.parent_id)
    .map((e, i) => [e, i])
    .sort((a, b) => Number(a[0].periode) - Number(b[0].periode) || a[1] - b[1])
    .forEach(([e]) => place(e));
  for (const e of exams) {
    const parent = byId.get(e.parent_id);
    if (parent) Object.assign(e, { groepen: parent.groepen, volgnummer: parent.volgnummer });
  }
}
