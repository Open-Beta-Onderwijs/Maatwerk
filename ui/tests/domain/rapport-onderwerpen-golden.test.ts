// SPDX-License-Identifier: AGPL-3.0-or-later

// The Typst golden `rapport-onderwerpen` has the data that `buildRapportData` gives (the Rust test
// renders it). MAATWERK_WRITE_ONDERWERPEN_CASE writes it.

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { normaliseForTypst } from '../../src/domain/rapport';
import { rapport } from './rapport-onderwerpen.fixture';

const CASE_DIR = fileURLToPath(
  new URL('../../../tests/golden/typst/rapport-onderwerpen/', import.meta.url),
);

it('is the data of the rapport-onderwerpen Typst golden', () => {
  const { studentData, examInfo } = rapport();
  const args = normaliseForTypst(['ow', studentData, examInfo]);
  if (process.env.MAATWERK_WRITE_ONDERWERPEN_CASE) {
    mkdirSync(CASE_DIR, { recursive: true });
    const old = existsSync(`${CASE_DIR}case.json`)
      ? JSON.parse(readFileSync(`${CASE_DIR}case.json`, 'utf8'))
      : {};
    const kase = {
      ...{ format: 1, id: 'rapport-onderwerpen', path: 'A' },
      rule: 'Step M5.10: the block Onderwerpen (ui/tests/domain/rapport-onderwerpen-golden.test.ts), a havo and two vwo students of one toets, one with only a grade',
      reference: { typst: '0.14.2', ppi: 50 },
      call: { channel: 'renderRapportPdf', args },
      result: { success: true },
      ...(old.port ? { port: old.port, pdf: old.pdf, png: old.png } : {}),
    };
    writeFileSync(`${CASE_DIR}case.json`, `${JSON.stringify(kase, null, 2)}\n`);
  }
  expect(JSON.parse(readFileSync(`${CASE_DIR}case.json`, 'utf8')).call.args).toEqual(args);
});
