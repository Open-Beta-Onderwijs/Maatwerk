// SPDX-License-Identifier: AGPL-3.0-or-later

// One of something is singular: "1 punt", "1 leerling" (M5 decision 200, step M6.1).

import { expect, it, vi } from 'vitest';

// The Store is only needed by the loaders; these tests use the pure parts.
vi.mock('../../src/store', () => ({ Store: {} }));

import { questionSummary } from '../../src/domain/exam-info';
import { countText } from '../../src/domain/format';
import type { Exam, Observatie, Question } from '../../src/domain/types';
import { vraagHtml } from '../../src/modals/exam-overview/charts';
import type { ExamOverviewData } from '../../src/modals/exam-overview/data';
import { obsBarsHtml } from '../../src/overview/obs-bars';
import { checkText } from '../../src/screens/migration';
import { shownOfText } from '../../src/screens/cards/category-section';
import { countOfText } from '../../src/screens/cards/item-card';

const questions: Question[] = [
  { id: 'q1', max_points: 1, rtti: 'R' },
  { id: 'q2', max_points: 2, rtti: 'I' },
];
const exam: Exam = { id: 'e', subject: 'nat', jaarlaag: '3', n_term: 1, questions };

it('Vraaganalyse: "1 punt" for a question of one point', () => {
  const data = {
    exam,
    attempts: [{ exam, questionScores: { q1: 1, q2: 1 }, grade: 6 }],
    groups: [],
  } as unknown as ExamOverviewData;
  const html = vraagHtml(data);
  expect(html).toContain('>1 punt<');
  expect(html).toContain('>2 punten<');
  expect(html).not.toContain('1 punten');
});

it('the footer of the question editor', () => {
  expect(questionSummary(questions.slice(0, 1))).toMatch(/^1 vraag · 1 punt · /);
  expect(questionSummary(questions)).toMatch(/^2 vragen · 3 punten · /);
});

it('the counts of the lists, also while a filter hides some', () => {
  expect(countOfText(1, 8, 'opdracht', 'opdrachten')).toBe('1 opdracht van 8');
  expect(countOfText(0, 1, 'opdracht', 'opdrachten')).toBe('0 opdrachten van 1');
  expect(countOfText(3, 8, 'opdracht', 'opdrachten')).toBe('3 opdrachten van 8');
  expect(shownOfText(0, 1, 'toets', 'toetsen')).toBe('0 van 1 toets');
});

it('leerlingen and bestanden', () => {
  const obs = { id: 'o', naam: 'Slordig', icon: '✏️' } as Observatie;
  expect(obsBarsHtml([{ obs, n: 1, of: 1 }])).toContain('"1 van 1 leerling"');
  expect(checkText({ filesChecked: 1, issues: [] } as never)).toBe(
    '1 bestand gecontroleerd, 0 meldingen.',
  );
});

it('writes a decimal comma', () => {
  expect(countText(1.5, 'punt', 'punten')).toBe('1,5 punten');
});
