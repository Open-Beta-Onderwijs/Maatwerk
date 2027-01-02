// SPDX-License-Identifier: AGPL-3.0-or-later

// The rapport of a toets with the choices of 1.6 (M6.5 b): what `buildRapportData` adds, and that it
// adds nothing for a toets with RTTI, the N-term and one mark. The Rust test renders the goldens;
// MAATWERK_WRITE_NIVEAUS_CASES writes their data.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { calcResults } from '../../src/domain/grades';
import { legeTeksten, zonderBestand } from '../../src/domain/niveau-teksten';
import { niveauTekstenFile, normaliseForTypst } from '../../src/domain/rapport';
import { rapportBins } from '../../src/domain/statistics';
import type { Exam } from '../../src/domain/types';
import { loadAdviesData } from '../../src/services/rapport';
import { cesuur, GOLDENS, rapport, toets, TWEE } from './rapport-niveaus.fixture';

const map = (id: string) =>
  fileURLToPath(new URL(`../../../tests/golden/typst/${id}/`, import.meta.url));

describe.each(Object.entries(GOLDENS))('%s', (id, { rule, data }) => {
  it('is the data of its Typst golden', () => {
    const { studentData, examInfo } = data();
    const args = normaliseForTypst(['niv', studentData, examInfo]);
    const file = `${map(id)}case.json`;
    if (process.env.MAATWERK_WRITE_NIVEAUS_CASES) {
      mkdirSync(map(id), { recursive: true });
      const old = existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
      const kase = {
        ...{ format: 1, id, path: 'A' },
        rule: `Step M6.5: ${rule} (ui/tests/domain/rapport-niveaus.test.ts)`,
        reference: { typst: '0.14.2', ppi: 50 },
        call: { channel: 'renderRapportPdf', args },
        result: { success: true },
        ...(old.port ? { port: old.port, pdf: old.pdf, png: old.png } : {}),
      };
      writeFileSync(file, `${JSON.stringify(kase, null, 2)}\n`);
    }
    expect(JSON.parse(readFileSync(file, 'utf8')).call.args).toEqual(args);
  });
});

describe('the data of a toets with a choice of 1.6', () => {
  const nieuw = ['taxonomie', 'niveaus', 'uitleg', 'norm', 'norms', 'grade_bins_per'];

  it('has none of the new fields for RTTI, the N-term and one mark', () => {
    const { studentData, examInfo } = rapport(toets());
    expect(Object.keys(examInfo).filter((k) => nieuw.includes(k))).toEqual([]);
    for (const k of ['cijfers', 'niveau_points', 'uitleg'])
      expect(studentData[0]).not.toHaveProperty(k);
    expect(studentData[0]!.leeradvies_rows.map((r) => r.cat)).toEqual(['R', 'T1', 'T2', 'I', '±']);
  });

  it('has the levels of Bloom, and a leeradvies for all but the highest (M6 decision 55)', () => {
    const { studentData, examInfo } = rapport(toets({ taxonomie: 'bloom' }));
    expect(examInfo).toMatchObject({ taxonomie: 'Bloom' });
    expect(examInfo).not.toHaveProperty('uitleg_rtti');
    const s = studentData[0]!;
    expect(s.vragen.map((v) => v.rtti).join('')).toBe('OBTAECOBT');
    expect(s.leeradvies_rows.map((r) => r.cat)).toEqual(['O', 'B', 'T', 'A', 'E', '±']);
    expect(s.leeradvies_rows[0]!.advies).toMatch(/Onthouden/);
    expect(Object.keys(s.niveau_points!)).toHaveLength(6);
  });

  it('has no levels for Geen: only the observaties give a leeradvies', () => {
    const { studentData, examInfo } = rapport(toets({ taxonomie: 'geen' }));
    expect(examInfo).toMatchObject({ niveaus: [] });
    expect(studentData.map((s) => s.leeradvies_rows.map((r) => r.cat))).toEqual([['±'], []]);
  });

  it('a damaged norm gives no cijfer and no sentence about it', () => {
    const { studentData, examInfo } = rapport(toets({ norm: { methode: 'cesuur' } as never }));
    expect(examInfo).toMatchObject({ norm: { methode: 'onbekend' } });
    expect(studentData[0]!.grade).toBe('—');
  });

  it('two marks: both for the mixed class, one for the vwo class, the class results per mark', () => {
    const exam = toets(TWEE);
    const alle = Array.from({ length: 12 }, (_, i) => i);
    const { studentData, examInfo } = rapport(exam, alle);
    const levels = studentData.map((s) => s.cijfers!.map((c) => c.niveau).join('+'));
    expect(levels).toEqual([...Array<string>(10).fill('havo+vwo'), 'vwo', 'vwo']);
    // Decision 83: ten students get the havo cijfer, all twelve the vwo one.
    const van = (n: string) =>
      studentData.flatMap((s) => s.cijfers!.filter((c) => c.niveau === n).map((c) => c.grade_num!));
    const bins = (examInfo as { grade_bins_per: Record<string, number[]> }).grade_bins_per;
    expect(bins).toEqual({ havo: rapportBins(van('havo')), vwo: rapportBins(van('vwo')) });
    expect(van('havo')).toHaveLength(10);
    expect(van('vwo')).toHaveLength(12);
    // The one mark of a vwo student is that of vwo, also where the template reads one grade.
    const vwo = studentData.at(-1)!;
    const scores = { q1: 5, q2: 5, q3: 5, q4: 5 };
    const los = calcResults(
      { ...exam, norm: { methode: 'cesuur', ...cesuur(60) } } as Exam,
      scores,
    );
    expect(calcResults(exam, scores).cijfers![1].grade).toBe(los.grade);
    expect(vwo.grade_num).toBe(vwo.cijfers![0]!.grade_num);
  });

  it('two marks of which one is damaged: the other stays as it was (M6 decision 75)', () => {
    const kapot = { methode: 'cesuur', apart: { havo: cesuur(50), vwo: {} } };
    const alle = Array.from({ length: 12 }, (_, i) => i);
    const goed = rapport(toets(TWEE), alle);
    const { studentData, examInfo } = rapport(toets({ norm: kapot as never }), alle);
    expect(examInfo).toMatchObject({
      norms: { havo: { methode: 'cesuur', ...cesuur(50) }, vwo: { methode: 'onbekend' } },
      grade_bins_per: {
        havo: (goed.examInfo as { grade_bins_per: Record<string, number[]> }).grade_bins_per.havo,
        vwo: null,
      },
    });
    expect(studentData[0]!.cijfers![0]).toEqual(goed.studentData[0]!.cijfers![0]);
    expect(studentData[0]!.cijfers![1]!.grade).toBe('—');
  });

  it('only an overwritten cijfer: a rapport for who gets that mark', () => {
    const scores = { overrides: { niv: { apart: { havo: { cijfer: 7 } } } }, scores: {} };
    const { studentData } = rapport(toets(TWEE), [2, 10], { '900403': scores, '900411': scores });
    expect(studentData.map((s) => s.student_nr)).toEqual(['900403']);
    expect(studentData[0]!.grade_only).toBe(true);
    expect(studentData[0]!.cijfers!.map((c) => [c.grade, c.grade_overridden])).toEqual([
      ['7,0', true],
      ['—', false],
    ]);
  });
});

describe('the texts per level', () => {
  const lees = (exam: Exam, file: unknown = null) => {
    const paden: string[] = [];
    const readJson = async (p: string) => (paden.push(p), file);
    return loadAdviesData(exam, { readJson } as never).then((data) => ({ data, paden }));
  };

  it('come from the file of the taxonomie, else from the defaults', async () => {
    const obit = toets({ taxonomie: 'obit' });
    expect(await lees(obit)).toEqual({
      data: zonderBestand('obit'),
      paden: ['templates/obit/1024_2.json'],
    });
    const eigen = legeTeksten('obit');
    expect((await lees(obit, eigen)).data).toBe(eigen);
    expect((await lees(toets())).data).toEqual(legeTeksten('rtti'));
  });

  it('are not read for Geen', async () => {
    expect((await lees(toets({ taxonomie: 'geen' }))).paden).toEqual([]);
    expect(niveauTekstenFile(toets({ taxonomie: 'geen' }))).toBeNull();
  });
});
