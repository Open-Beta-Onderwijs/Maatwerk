// SPDX-License-Identifier: AGPL-3.0-or-later

import { readdirSync, readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { questionSummary } from '../../src/domain/exam-info';
import { blankQuestions } from '../../src/domain/question-structure';
import { rapportNiveaus } from '../../src/domain/statistics';
import {
  metNiveau,
  niveausVan,
  opgeslagen,
  TAXONOMIE_KEUZES,
  TAXONOMIEEN,
  taxonomieVan,
  taxonomieVoorop,
} from '../../src/domain/taxonomie';
import { beoordelingOpen } from '../../vite/modes';

const letters = (t: (typeof TAXONOMIE_KEUZES)[number]) => niveausVan(t).map((n) => n.letter);

it('has the levels of the rules, from low to high', () => {
  for (const t of TAXONOMIE_KEUZES) {
    const exam = { id: 'x', taxonomie: opgeslagen(t), questions: blankQuestions(1, t) };
    expect(rapportNiveaus(exam, {}).map((n) => n.niveau)).toEqual(letters(t));
  }
});

it('explains them with the texts of the note (M6 decision 58)', () => {
  const notitie = readFileSync(
    new URL('../../../docs/notes/M6-tooltips.md', import.meta.url),
    'utf8',
  );
  for (const t of TAXONOMIE_KEUZES)
    for (const n of TAXONOMIEEN[t].niveaus)
      expect(notitie).toContain(`**${n.letter}** ${n.naam}: ${n.uitleg}`);
});

it('a new question has T1, or the second level; Geen has none', () => {
  const eerste = (t: (typeof TAXONOMIE_KEUZES)[number]) => blankQuestions(1, t)[0]!;
  expect(eerste('rtti')).toEqual({ id: 'q1', section: 'I', number: 1, max_points: 2, rtti: 'T1' });
  expect(eerste('obit')).toMatchObject({ rtti: '', niveau: 'B' });
  expect(eerste('bloom')).toMatchObject({ rtti: '', niveau: 'B' });
  expect(eerste('geen')).toEqual({ ...eerste('rtti'), rtti: '' });
});

it('a level goes where its taxonomie has it, and leaves nothing behind', () => {
  const q = { id: 'q1', max_points: 2, rtti: 'T1' as const, onderwerpen: ['o-a'] };
  const obit = metNiveau(q, 'obit', 'I');
  expect(obit).toEqual({ ...q, rtti: '', niveau: 'I' });
  expect(metNiveau(obit, 'rtti', 'R')).toEqual({ ...q, rtti: 'R' });
  expect(metNiveau(obit, 'bloom', '')).toEqual({ ...q, rtti: '' });
});

it('an unknown taxonomie is none of the four', () => {
  expect(taxonomieVan({})).toBe('rtti');
  expect(taxonomieVan({ taxonomie: 'solo' as never })).toBeNull();
  expect(taxonomieVan({ taxonomie: 'toString' as never })).toBeNull();
  expect(niveausVan(null)).toEqual([]);
});

it('"Staat voorop" of the vakken; RTTI when they differ (M6 decision 54)', () => {
  const keuzes = { 1: 'obit', 2: 'obit', 3: 'bloom', 4: 'solo' };
  expect(taxonomieVoorop(keuzes, ['1', '2'])).toBe('obit');
  expect(taxonomieVoorop(keuzes, ['1', '3'])).toBe('rtti');
  expect(taxonomieVoorop(keuzes, ['1', '9'])).toBe('rtti');
  expect(taxonomieVoorop(keuzes, ['4'])).toBe('rtti');
  expect(taxonomieVoorop(undefined, ['1'])).toBe('rtti');
  expect(taxonomieVoorop(keuzes, [])).toBe('rtti');
});

it('the footer counts per level, and the questions without one', () => {
  const [a, b] = blankQuestions(2, 'obit');
  expect(questionSummary([a!, metNiveau(b!, 'obit', '')], false, 'obit')).toBe(
    '2 vragen · 4 punten · O: 0 (0%) · B: 2 (100%) · I: 0 (0%) · T: 0 (0%) · 1 vraag zonder niveau',
  );
  expect(questionSummary(blankQuestions(2, 'geen'), false, 'geen')).toBe('2 vragen · 4 punten');
});

it('only a build that asks for it has the new choices open, never the demo (M6 decision 66)', () => {
  for (const mode of ['production', 'development', 'mock', 'demo'])
    expect(beoordelingOpen(mode, {})).toBe(false);
  expect(beoordelingOpen('production', { MAATWERK_BEOORDELING: 'open' })).toBe(true);
  expect(beoordelingOpen('demo', { MAATWERK_BEOORDELING: 'open' })).toBe(false);
  expect(__MAATWERK_BEOORDELING__).toBe(false);
});

it('no workflow, package script or build config opens the choices (M6 decision 66)', () => {
  const root = new URL('../../../', import.meta.url);
  const workflows = readdirSync(new URL('.github/workflows/', root));
  expect(workflows.length).toBeGreaterThan(0);
  const files = [
    ...workflows.map((f) => `.github/workflows/${f}`),
    'package.json',
    'ui/package.json',
    'src-tauri/tauri.conf.json',
  ];
  for (const f of files)
    expect(readFileSync(new URL(f, root), 'utf8'), f).not.toContain('MAATWERK_BEOORDELING');
});
