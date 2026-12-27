// SPDX-License-Identifier: AGPL-3.0-or-later

// The block Onderwerpen of the rapport (step M5.10; M5 decisions 57, 68, 158 to 162). The numbers are
// `rapport_topics` (tests/golden/logic/onderwerpen-rapport.json); here which lines a student gets. The
// expected points were calculated by hand in fractions.

import { describe, expect, it } from 'vitest';
import type { Exam, Question, Student } from '../../src/domain/types';
import { bron, EXAM, HAVO, rapport, SCORES, VWO } from './rapport-onderwerpen.fixture';

const blokVan = (r: ReturnType<typeof rapport>, id: string) =>
  r.studentData.find((s) => s.student_nr === id)!.onderwerpen;
const regels = (r: ReturnType<typeof rapport>, id: string) =>
  blokVan(r, id)?.rijen.map((o) => [
    ...[o.naam, o.vragen, o.score, o.max, o.pct, o.class_avg, o.class_pct],
  ]);
const [ANNA, BRAM, CLEO, DAAN] = ['900301', '900302', '900303', '900304'] as const;
const met = (questions: Partial<Question>[]) => ({ exam: { ...EXAM, questions } as Exam });

const zonder = (o: object, key: string) =>
  Object.fromEntries(Object.entries(o).filter(([k]) => k !== key));

describe('block Onderwerpen of the rapport', () => {
  it('Verdeelde punten: the own list, empty and N as 0, a bonus question left out', () => {
    const r = rapport();
    expect(regels(r, ANNA)).toEqual([
      ['Raaklijnen', '1', 1.5, 2, 75, 1.3, 67],
      ['Optimaliseren', '2', 0, 3, 0, 1.7, 56],
      ['Kettingregel', '1, 3, 4', 2.5, 5.5, 45, 3.6, 65],
      // A whole subdomein has its own name.
      ['Technieken', '3', 1, 2.5, 40, 1.5, 60],
    ]);
    // Vwo: other parts of the same questions, and the names of that list. Both have C2.
    expect(regels(r, BRAM)).toEqual([
      ['Optimaliseren en buigpunten', '2', 3, 3, 100, 1.7, 56],
      ['Kettingregel', '1, 3, 4', 6.3, 6.7, 95, 4.4, 66],
      ['Goniometrische functies', '3', 1.3, 1.7, 80, 1, 60],
      ['Technieken', '3', 1.3, 1.7, 80, 1, 60],
    ]);
    expect(blokVan(r, ANNA)!.verdeeld).toBe(true);
  });

  it('Volle punten: the whole question for each, without the line about parts', () => {
    const r = rapport('vol');
    expect(regels(r, ANNA)).toEqual([
      ['Raaklijnen', '1', 3, 4, 75, 2.7, 67],
      ['Optimaliseren', '2', 0, 3, 0, 1.7, 56],
      ['Kettingregel', '1, 3, 4', 5, 11, 45, 7.2, 65],
      ['Technieken', '3', 2, 5, 40, 3, 60],
    ]);
    expect(blokVan(r, ANNA)!.verdeeld).toBe(false);
  });

  // M5 decision 168. The Scoretabel keeps the whole label.
  describe('the column Vragen', () => {
    const vragen = (structureMode: string | undefined, nummers: [string, number | string][]) => {
      const questions = nummers.map(([section, number], i) => ({
        ...EXAM.questions[i]!,
        ...{ section, number },
      }));
      const r = rapport('verdeeld', { exam: { ...EXAM, questions, structureMode } as Exam });
      const anna = r.studentData.find((s) => s.student_nr === ANNA)!;
      const ketting = anna.onderwerpen!.rijen.find((o) => o.naam === 'Kettingregel')!;
      return [ketting.vragen, anna.vragen.map((q) => q.label).join(', ')];
    };
    const door: [string, number][] = [
      ['I', 1],
      ['II', 2],
      ['II', 3],
      ['III', 4],
    ];
    const letters: [string, number][] = [
      ['A', 1],
      ['A', 2],
      ['B', 3],
      ['C', 4],
    ];

    it('I1 II2 II3 and A1 A2 B3: only the number', () => {
      expect(vragen('roman', door)).toEqual(['1, 3, 4', 'I1, II2, II3, III4']);
      expect(vragen(undefined, door)[0]).toBe('1, 3, 4');
      expect(vragen('alpha2', letters)).toEqual(['1, 3, 4', 'A1, A2, B3, C4']);
    });

    it('1a 1b and 1 2 3 as they are', () => {
      const opgaven: [string, string][] = [
        ['1', 'a'],
        ['1', 'b'],
        ['2', 'a'],
        ['2', 'b'],
      ];
      expect(vragen('alpha', opgaven)[0]).toBe('1a, 2a, 2b');
      expect(vragen('seq', door)[0]).toBe('1, 3, 4');
    });
  });

  it('the line about parts is only there when a question of the student is divided', () => {
    const r = rapport('verdeeld', met([{ ...EXAM.questions[0]!, onderwerpen: ['h-ke', 'v-ke'] }]));
    expect(blokVan(r, ANNA)).toMatchObject({ verdeeld: false, rijen: [{ naam: 'Kettingregel' }] });
    // Two for havo, one for vwo.
    const q1 = rapport('verdeeld', met([EXAM.questions[0]!]));
    expect([ANNA, BRAM].map((id) => blokVan(q1, id)!.verdeeld)).toEqual([true, false]);
  });

  it('"—" while one of the questions has no result of the class', () => {
    const leeg = Object.fromEntries(
      Object.entries(SCORES).map(([id, rec]) => {
        const ow = zonder(rec.scores?.ow ?? {}, 'q4');
        return [id, rec.scores ? { ...rec, scores: { ow } } : rec];
      }),
    ) as typeof SCORES;
    const r = rapport('verdeeld', { recordOf: (s) => leeg[String(s.id)] });
    expect(regels(r, BRAM)).toEqual([
      ['Optimaliseren en buigpunten', '2', 3, 3, 100, 1.7, 56],
      ['Kettingregel', '1, 3, 4', 5.3, 6.7, 80, null, null],
      ['Goniometrische functies', '3', 1.3, 1.7, 80, 1, 60],
      ['Technieken', '3', 1.3, 1.7, 80, 1, 60],
    ]);
  });

  it('the colour of a line is that of a question with these points', () => {
    const kleur = (id: string, i: number) => blokVan(rapport(), id)!.rijen[i]!.dot_color;
    expect([kleur(ANNA, 1), kleur(BRAM, 0)]).toEqual(['#e57373', '#66bb6a']);
  });

  it('an archived onderwerp gives way to the name that is offered now', () => {
    const oud = { ...HAVO.lijst.onderwerpen[2]!, id: 'h-oud', naam: 'kettingregel', archief: true };
    const havo = {
      ...HAVO,
      lijst: { ...HAVO.lijst, onderwerpen: [oud, ...HAVO.lijst.onderwerpen] },
    };
    const vraag = met([{ ...EXAM.questions[0]!, onderwerpen: ['h-oud'] }]);
    expect(regels(rapport('vol', vraag, [havo, VWO]), ANNA)![0]![0]).toBe('Kettingregel');
  });

  it('a student with both schoolsoorten has the havo name, also of an archived one (M5 decision 164)', () => {
    const namen = (havo: typeof HAVO, schoolsoort: string[]) => {
      const student = {
        id: '900302',
        voornaam: 'Bram',
        achternaam: 'Smit',
        stamklas: '4a',
        schoolsoort,
      } as Student;
      const r = rapport('vol', { ...met([EXAM.questions[1]!]), students: [student] }, [havo, VWO]);
      return regels(r, BRAM)!.map(([naam]) => naam);
    };
    const archief = HAVO.lijst.onderwerpen.map((o) => ({ ...o, archief: true }));
    const oud = { ...HAVO, lijst: { ...HAVO.lijst, onderwerpen: archief } };
    for (const havo of [HAVO, oud]) {
      expect(namen(havo, ['Havo', 'Vwo'])).toEqual(['Optimaliseren']);
      expect(namen(havo, ['Vwo'])).toEqual(['Optimaliseren en buigpunten']);
    }
  });

  it('a student whose vak is not known has the vak behind the name', () => {
    const wisA = bron('a', 'Vwo', [{ id: 'a-ke', onder: 'ac2', naam: 'Kettingregel' }], '1024');
    const r = rapport(
      'vol',
      { ...met([{ ...EXAM.questions[0]!, onderwerpen: ['v-ke', 'a-ke'] }]), groups: [] },
      [VWO, wisA],
    );
    expect(regels(r, CLEO)!.map(([naam]) => naam)).toEqual([
      'Kettingregel (Wiskunde B)',
      'Kettingregel (Wiskunde A)',
    ]);
  });

  it('no block: only a grade, no links, only unknown ones, "Alleen totaal", an unread list', () => {
    expect(blokVan(rapport(), DAAN)).toBeUndefined();
    const zonder = [
      rapport('verdeeld', met([EXAM.questions[5]!])),
      rapport('verdeeld', met([{ ...EXAM.questions[0]!, onderwerpen: ['weg'] }])),
      rapport('verdeeld', { exam: { ...EXAM, structureMode: 'total' } as Exam }),
      rapport('verdeeld', { onderwerpen: null }),
    ];
    for (const r of zonder)
      for (const s of r.studentData) expect(Object.keys(s)).not.toContain('onderwerpen');
  });

  it('changes nothing else of the rapport', () => {
    const { studentData, examInfo } = rapport();
    const kaal = rapport('verdeeld', { onderwerpen: null });
    expect(examInfo).toEqual(kaal.examInfo);
    expect(studentData.map((s) => zonder(s, 'onderwerpen'))).toEqual(kaal.studentData);
  });
});
