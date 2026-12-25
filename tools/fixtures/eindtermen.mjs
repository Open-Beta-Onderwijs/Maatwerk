// SPDX-License-Identifier: AGPL-3.0-or-later
// The lists of eindtermen and the leerlijnen of the `school` fixture (1.5, M5 decisions 104-117):
// natuurkunde for havo and vwo with suggestions that were loaded, wiskunde onderbouw with an own
// domein, and links from one toets and one opdracht. Fixed ids, no random numbers, so the rest of
// the fixture does not depend on it.

import { meta, writeJson } from './common.mjs';
import { WIS_OB } from './vakken.mjs';

const T0 = Date.UTC(2025, 9, 1, 8, 0, 0);
const NAT = 'gebr-1756713600001';
const VWO = ['Vwo', 'Gymnasium'];
const stamp = (by) => ({ _meta: meta(T0, by) });

/** Subdomein C1 (Kracht en beweging) and C2 of the two programmes. */
const HAVO = {
  c1: '23cfbac2-8669-469c-a0b1-143d82e0f022',
  c2: '53735109-a806-469a-899b-1d001412ae11',
};
const VWO_SUB = {
  c1: '8b91af6d-46eb-4c8b-8e03-70413a775905',
  c2: 'c7aad3df-dc48-45ea-bdb5-99538400663c',
};
const ow = (n) => `ow-mg7f2k0${n}-fx000${n}`;

const lijsten = [
  {
    id: '1023_havo',
    vak: '1023',
    schoolsoorten: ['Havo'],
    domeinen: [],
    onderwerpen: [
      { id: ow(1), onder: HAVO.c1, naam: 'Eenparige beweging', bron: 'natuurkunde-havo-023' },
      { id: ow(2), onder: HAVO.c1, naam: 'Tweede wet van Newton', bron: 'natuurkunde-havo-029' },
      { id: ow(3), onder: HAVO.c2, naam: 'Remweg en stopafstand' },
    ],
    afgehandeld: { 'natuurkunde-havo-037': { nieuw: true } },
    ...stamp(NAT),
  },
  {
    id: '1023_vwo',
    vak: '1023',
    schoolsoorten: VWO,
    domeinen: [],
    onderwerpen: [
      { id: ow(4), onder: VWO_SUB.c1, naam: 'Eenparige beweging', bron: 'natuurkunde-vwo-025' },
      { id: ow(5), onder: VWO_SUB.c2, naam: 'Remweg en stopafstand', herkomst: ow(3) },
      { id: ow(6), onder: VWO_SUB.c2, naam: 'Oud onderwerp', archief: true },
    ],
    ...stamp(NAT),
  },
  {
    id: `${WIS_OB}_vwo`,
    vak: WIS_OB,
    schoolsoorten: VWO,
    domeinen: [
      {
        id: 'dom-mg7f2k10-fx0010',
        naam: 'Algebra',
        subdomeinen: [
          { id: 'sub-mg7f2k11-fx0011', naam: 'Rekenen met letters' },
          { id: 'sub-mg7f2k12-fx0012', naam: 'Vergelijkingen' },
        ],
      },
    ],
    onderwerpen: [
      {
        id: ow(7),
        onder: 'sub-mg7f2k11-fx0011',
        naam: 'Haakjes wegwerken',
        // Wiskunde B vwo, B1.
        bereidtVoorOp: ['2d3f4de2-6790-401f-96a2-58abef8bb3be'],
      },
    ],
    ...stamp('admin'),
  },
];

const hoofdstuk = (n, jaarlaag, periodes, items, naam) => ({
  id: `hs-mg7f2k2${n}-fx002${n}`,
  ...(naam ? { naam } : {}),
  jaarlaag,
  periodes,
  items,
});

const leerlijnen = [
  {
    id: '1023_havo_natuurkunde-havo',
    vak: '1023',
    schoolsoorten: ['Havo'],
    programma: 'natuurkunde-havo',
    hoofdstukken: [
      hoofdstuk(1, '4', [1], [ow(1), ow(2)], 'H1 Beweging'),
      hoofdstuk(2, '4', [2, 3], [ow(3)]),
      hoofdstuk(3, '5', [4], [HAVO.c1, ow(3)], 'Examentraining'),
    ],
    ...stamp(NAT),
  },
  {
    id: `${WIS_OB}_vwo_eigen`,
    vak: WIS_OB,
    schoolsoorten: VWO,
    programma: null,
    hoofdstukken: [hoofdstuk(4, '1', [1], [ow(7)], 'H1 Letters')],
    ...stamp('admin'),
  },
];

/** Writes the files of the two folders. */
export function writeEindtermen(root) {
  for (const l of lijsten) writeJson(root, `eindtermen/${l.id}.json`, l);
  for (const l of leerlijnen) writeJson(root, `leerlijn/${l.id}.json`, l);
}

/** Links on one toets (havo and vwo together: a copied onderwerp has the id of both lists). */
export function linkExam(exam) {
  if (exam.id !== 'nat-4-toets-h1-2025-2026') return exam;
  const extra = {
    q1: { type: 'mc', opties: 4, onderwerpen: [ow(1), ow(4)] },
    q2: { onderwerpen: [ow(2), VWO_SUB.c1] },
    q8: { onderwerpen: [ow(3), ow(5)] },
  };
  return { ...exam, questions: exam.questions.map((q) => ({ ...q, ...extra[q.id] })) };
}

export function linkOpdracht(opdracht) {
  if (opdracht.id !== 'opdracht_1756713600200') return opdracht;
  const { _meta, ...o } = opdracht;
  return { ...o, onderwerpen: [ow(1), ow(4)], _meta };
}

/** The settings of 1.5 in `school.json`. */
export function schoolSettings(school) {
  const { wi } = school.secties;
  return {
    ...school,
    minAppVersion: '1.5.0',
    periodes: 4,
    secties: { ...school.secties, wi: { ...wi, onderwerpTelling: 'vol' } },
  };
}
