// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  METHODE_KEUZES,
  metWaarde,
  nTermVeld,
  normKeuze,
  normKort,
  normNaam,
  normRegel,
  normUitleg,
  normVeld,
  VELDEN,
  type Methode,
  type NormPlek,
} from '../../src/domain/norm-keuze';
import { normVoorbeeld } from '../../src/domain/norm-voorbeeld';
import type { Exam, Niveau } from '../../src/domain/types';

type Norm = Exam['norm'];
const cesuur = (percentage: number, cijfer = 5.5) => ({ percentage, cijfer });

describe('the norm of the file, read and written', () => {
  const normen: Norm[] = [
    undefined,
    { methode: 'cesuur', ...cesuur(60) },
    { methode: 'goed', punten: 4 },
    { methode: 'fout', punten: 2.5 },
    { methode: 'cesuur', apart: { havo: cesuur(50), vwo: cesuur(60) } },
    { methode: 'nterm', apart: { vmbo: { n_term: 1.2 }, havo: { n_term: 0.8 } } },
  ];
  it.each(normen)('comes back the same: %j', (norm) => {
    const keuze = normKeuze({ norm, n_term: 1.3 });
    expect(normVeld(keuze, norm)).toEqual(norm);
    expect(nTermVeld(keuze, 1.3)).toBe(1.3);
  });

  it.each([
    'cesuur',
    {},
    { methode: 'nterm', n_term: 1 },
    { methode: 'cesuur', percentage: 100, cijfer: 5.5 },
    { methode: 'goed', punten: 0 },
    { methode: 'goed', punten: 4, apart: null },
    { methode: 'goed', apart: { vwo: { punten: 4 } } },
    { methode: 'goed', apart: { vmbo: { punten: 4 }, vwo: { punten: 4 } } },
    { methode: 'goed', apart: { havo: { punten: 4 }, vwo: {} } },
  ])('stays as it is when it is damaged: %j', (kapot) => {
    const norm = kapot as unknown as Norm;
    const keuze = normKeuze({ norm, n_term: 1 });
    expect(keuze.methode).toBeNull();
    expect(normVeld(keuze, norm)).toBe(norm);
  });

  it('keeps n_term beside another cijferbepaling (M6 decision 85)', () => {
    const keuze = normKeuze({ n_term: 1.4 });
    keuze.een.n_term = 2;
    expect(nTermVeld(keuze, 1.4)).toBe(2);
    expect(nTermVeld({ ...keuze, methode: 'cesuur' }, 1.4)).toBe(1.4);
    expect(nTermVeld({ ...keuze, apart: ['havo', 'vwo'] }, 1.4)).toBe(1.4);
  });
});

describe('what a norm comes to', () => {
  const uitleg = (norm: Parameters<typeof normUitleg>[0]) => normUitleg(norm, 37);
  it('says it with the points, without bonus (decisions 48, 49, 56 and 74)', () => {
    expect(uitleg({ methode: 'nterm', n_term: 1 })).toBe('Voldoende vanaf 18,5 van 37 punten');
    expect(uitleg({ methode: 'cesuur', ...cesuur(60) })).toBe(
      '22,2 van 37 punten · voldoende vanaf 22 punten',
    );
    expect(uitleg({ methode: 'goed', punten: 5 })).toBe(
      'Voldoende vanaf 27,5 van 37 punten · hoogste cijfer 7,4',
    );
    expect(uitleg({ methode: 'goed', punten: 9 })).toBe(
      'Geen voldoende mogelijk · hoogste cijfer 4,1',
    );
    expect(uitleg({ methode: 'fout', punten: 5 })).toMatch(/ · laagste cijfer 2,6$/);
  });

  it('says in step 1 that the questions are not there yet (decision 60)', () => {
    expect(normUitleg({ methode: 'nterm', n_term: 1 }, null)).toBe('');
    expect(normUitleg({ methode: 'cesuur', ...cesuur(60) }, null)).toContain('(stap 2)');
    expect(normUitleg({ methode: 'fout', punten: 2 }, null)).toContain('(stap 2)');
  });

  it('has a line per mark in the footer', () => {
    expect(normNaam({ methode: 'goed', punten: 2 })).toBe('Goed per punt 2,0');
    expect(normRegel(normKeuze({ n_term: 1 }), 40)).toBe(
      'N-term 1,0 · voldoende vanaf 20 van 40 punten',
    );
    const twee = normKeuze({
      norm: { methode: 'cesuur', apart: { havo: cesuur(50), vwo: cesuur(60) } },
    });
    expect(normRegel(twee, 40).split('\n')).toEqual([
      'Havo: Cesuur 50% geeft 5,5 · voldoende vanaf 20 van 40 punten',
      'Vwo: Cesuur 60% geeft 5,5 · voldoende vanaf 24 van 40 punten',
    ]);
    // No normal points: no cijfer, so nothing to say about it (decision 73).
    expect(normRegel(normKeuze({ n_term: 1 }), 0)).toBe('N-term 1,0');
  });
});

describe('one value of a stored norm (M6.3 f)', () => {
  const havo = cesuur(50);
  const vwo = cesuur(60);
  const plek = (methode: Methode, niveau: Niveau | null, waarde: NormPlek['waarde']) => ({
    methode,
    niveau,
    waarde,
  });

  it('changes that value only', () => {
    expect(metWaarde({}, plek('nterm', null, 'n_term'), 1.2)).toEqual({ n_term: 1.2 });
    const fout = { norm: { methode: 'fout', punten: 4 } } as Pick<Exam, 'norm'>;
    expect(metWaarde(fout, plek('fout', null, 'fout'), 3)).toEqual({
      norm: { methode: 'fout', punten: 3 },
    });
    const twee = { norm: { methode: 'cesuur', apart: { havo, vwo } } } as Pick<Exam, 'norm'>;
    expect(metWaarde(twee, plek('cesuur', 'vwo', 'cijfer'), 6)).toEqual({
      norm: { methode: 'cesuur', apart: { havo, vwo: cesuur(60, 6) } },
    });
    expect(twee.norm).toEqual({ methode: 'cesuur', apart: { havo, vwo } });
  });

  it('is nothing when the toets has another cijferbepaling or other marks by now', () => {
    const een = { norm: { methode: 'cesuur', ...havo } } as Pick<Exam, 'norm'>;
    const twee = { norm: { methode: 'cesuur', apart: { havo, vwo } } } as Pick<Exam, 'norm'>;
    expect(metWaarde(een, plek('nterm', null, 'n_term'), 1)).toBeNull();
    expect(metWaarde({}, plek('goed', null, 'goed'), 4)).toBeNull();
    expect(metWaarde({}, plek('nterm', 'havo', 'n_term'), 1)).toBeNull();
    expect(metWaarde(een, plek('cesuur', 'havo', 'percentage'), 40)).toBeNull();
    expect(metWaarde(twee, plek('cesuur', null, 'percentage'), 40)).toBeNull();
    expect(metWaarde(twee, plek('cesuur', 'vmbo', 'percentage'), 40)).toBeNull();
  });

  it.each([
    [{ methode: 'cesuur', apart: { havo, vwo } }, 'Cesuur: havo 50% · vwo 60%'],
    [{ methode: 'cesuur', ...vwo }, 'Cesuur: 60% geeft 5,5'],
    [
      { methode: 'nterm', apart: { havo: { n_term: 1.2 }, vwo: { n_term: 0.8 } } },
      'N-term: havo 1,2 · vwo 0,8',
    ],
    [{ methode: 'goed', punten: 4 }, 'Goed per punt: 4,0'],
    [{ methode: 'cesuur' }, 'Cijferbepaling beschadigd'],
  ])('in short: %j', (norm, tekst) => {
    expect(normKort(normKeuze({ norm } as unknown as Exam))).toBe(tekst);
  });
});

const lees = (pad: string) => readFileSync(new URL(`../../../${pad}`, import.meta.url), 'utf8');

it('the fields have the limits of the rules (M6 decision 71)', () => {
  const rust = lees('crates/maatwerk-grades/src/norm.rs');
  const grens = (wat: string) => {
    const m = new RegExp(`\\(([\\d.]+)\\.\\.=([\\d.]+)\\)\\.contains\\(&${wat}\\)`).exec(rust)!;
    return { min: Number(m[1]), max: Number(m[2]) };
  };
  expect(VELDEN.nterm[0]).toMatchObject(grens('n_term'));
  expect(VELDEN.cesuur[0]).toMatchObject(grens('percentage'));
  expect(VELDEN.cesuur[1]).toMatchObject(grens('cijfer'));
  expect(VELDEN.goed[0]).toMatchObject(grens('punten'));
  expect(VELDEN.fout[0]).toMatchObject(grens('punten'));
});

describe('the tooltips (M6 decision 58)', () => {
  const notitie = lees('docs/notes/M6-tooltips.md');

  it('have the grades of the second table of the note', () => {
    const tabel = [
      ...notitie.matchAll(/^\| (N-term|Cesuur|Goed|Fout)[^|]*\|((?: [\d,]+ +\|){4})$/gm),
    ].map((m) =>
      m[2]!
        .split('|')
        .map((c) => c.trim())
        .filter(Boolean),
    );
    expect(tabel).toHaveLength(12);
    const app = METHODE_KEUZES.flatMap((m) => normVoorbeeld(m).regels.map((r) => r.cijfers));
    expect(app).toEqual(tabel);
  });

  it('have the texts of the note, and a graph up to all points', () => {
    for (const m of METHODE_KEUZES) {
      const { uitleg, regels } = normVoorbeeld(m);
      expect(notitie).toContain(uitleg.replace(/\.$/, ''));
      for (const { lijn } of regels) expect([lijn[0]![0], lijn.at(-1)![0]]).toEqual([0, 20]);
    }
  });
});
