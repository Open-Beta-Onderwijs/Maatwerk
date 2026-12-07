// SPDX-License-Identifier: AGPL-3.0-or-later

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { normaliseForTypst } from '../../src/domain/rapport';
import { buildRubricPrintData, rubricPrintName } from '../../src/domain/rubric-print';
import { RUBRIC } from './po-rapport.fixture';

/** The Typst golden of the empty rubric: its data is this builder's output for the fixture. */
const CASE_DIR = fileURLToPath(
  new URL('../../../tests/golden/typst/rubric-blank/', import.meta.url),
);

describe('buildRubricPrintData', () => {
  const data = buildRubricPrintData(RUBRIC);

  it('has the PO rapport heading parts: vak, name, schoolsoort and jaarlagen', () => {
    expect(data).toMatchObject({
      name: 'Onderzoek valbeweging',
      subject_display: 'Natuurkunde',
      meta: 'vwo · jaarlaag 5',
    });
    expect(buildRubricPrintData({ ...RUBRIC, schoolsoort: [], jaarlagen: [] }).meta).toBe('');
  });

  it('keeps every category in order with its soort, max and levels, and nothing else', () => {
    expect(data.categories.map((c) => [c.name, c.soort, c.max])).toEqual(
      RUBRIC.categories.map((c) => [c.naam, c.soort, c.max]),
    );
    const intro = data.categories[0]!;
    expect(Object.keys(intro).sort()).toEqual(['levels', 'max', 'name', 'soort']);
    expect(intro.levels[0]).toEqual({
      min: RUBRIC.categories[0]!.niveaus[0]!.min,
      max: RUBRIC.categories[0]!.niveaus[0]!.max,
      title: RUBRIC.categories[0]!.niveaus[0]!.titel?.trim() ?? '',
      text: RUBRIC.categories[0]!.niveaus[0]!.uitleg,
    });
  });

  it('is the data of the rubric-blank Typst golden', () => {
    const args = normaliseForTypst([data]);
    if (process.env.MAATWERK_WRITE_RUBRIC_CASE) {
      mkdirSync(CASE_DIR, { recursive: true });
      const old = existsSync(`${CASE_DIR}case.json`)
        ? JSON.parse(readFileSync(`${CASE_DIR}case.json`, 'utf8'))
        : {};
      const kase = {
        format: 1,
        id: 'rubric-blank',
        path: 'A',
        rule: 'Step 51: the empty rubric (ui/tests/domain/po-rapport.fixture.ts RUBRIC), the categories part of the PO rapport without scores',
        reference: { typst: '0.15.1', ppi: 50 },
        call: { channel: 'renderRubricPdf', args },
        result: { success: true },
        ...(old.port ? { port: old.port, pdf: old.pdf, png: old.png } : {}),
      };
      writeFileSync(`${CASE_DIR}case.json`, `${JSON.stringify(kase, null, 2)}\n`);
    }
    const kase = JSON.parse(readFileSync(`${CASE_DIR}case.json`, 'utf8'));
    expect(kase.call.args).toEqual(args);
  });
});

describe('rubricPrintName', () => {
  it('names the copy after the vak and the rubric, without a groep', () => {
    expect(rubricPrintName(RUBRIC, '2025-2026')).toEqual({
      schooljaar: '2025-2026',
      soort: 'Rubric',
      vak: 'nat',
      groep: '',
      toets: 'Onderzoek valbeweging',
    });
  });
});
