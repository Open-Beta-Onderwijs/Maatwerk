// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { decodeCsv, parseCSV, studentImportRows, studentsFromCsvRows } from '../../src/domain/csv';
import { goldenCase, inputOf, loadGolden, run } from '../golden';

const golden = loadGolden('csv');

// Cases whose golden pins reference behaviour the port fixes on purpose
// (docs/archive/phase-2/reference/quirks.md, ADR-0002 section 10). Tested separately below.
const FIXED = new Set(['parseCSV-doubled-quotes']);

describe('csv golden', () => {
  for (const c of golden.cases.filter((x) => x.id.startsWith('parseCSV-') && !FIXED.has(x.id))) {
    it(c.id, async () => {
      const { text } = inputOf<{ text: string }>(c);
      expect(await run(() => parseCSV(text))).toEqual(c.output);
    });
  }

  for (const id of ['student-csv', 'student-csv-lowercase-comma']) {
    it(id, async () => {
      const c = goldenCase(golden, id);
      const { text } = inputOf<{ text: string }>(c);
      const rows = parseCSV(text).rows;
      // C8: the same students, with the reference's numeric ids as strings; decision 108
      // (step 44c): the stamklas upper case.
      const expected = c.output as {
        rows: unknown;
        students: { id: unknown; stamklas: string }[];
      };
      const v2 = {
        ...expected,
        students: expected.students.map((st) => ({
          ...st,
          id: String(st.id),
          stamklas: st.stamklas.toUpperCase(),
        })),
      };
      expect(await run(() => ({ rows, students: studentsFromCsvRows(rows) }))).toEqual(v2);
    });
  }
});

describe('studentImportRows (step 44c, decisions 106-108)', () => {
  const text = [
    'Leerlingnummer;Voornaam;Tussenvoegsel;Achternaam;Geslacht;Stamklas;Jaarlaag;Schoolsoort',
    '1;Anna;van der;"Berg; van der";Vrouw;3a;3;Havo',
    '2;Bram;de;de Boer;jongen; 3b ;3;Havo',
    '3;Chris;;Dijk;F;4c;4;Vwo',
    '4;Dana;de;Vries-de Boer;;4c;4;Vwo',
    '5;Eva;;;V;4c;4;Vwo',
  ].join('\n');
  const rows = parseCSV(text).rows;

  it('normalises Geslacht and Stamklas and reports an unknown Geslacht', () => {
    const result = studentImportRows(rows);
    expect(result.map((r) => [r.student.id, r.student.geslacht, r.student.stamklas])).toEqual([
      ['1', 'V', '3A'],
      ['2', 'M', '3B'],
      ['3', '', '4C'],
      ['4', '', '4C'],
    ]);
    expect(result.map((r) => r.geslachtInvalid)).toEqual([undefined, undefined, 'F', undefined]);
  });

  it('keeps the Achternaam unless the strip is switched on', () => {
    expect(studentImportRows(rows).map((r) => r.student.achternaam)).toEqual([
      'Berg; van der',
      'de Boer',
      'Dijk',
      'Vries-de Boer',
    ]);
    expect(studentImportRows(rows).some((r) => r.achternaamWas !== undefined)).toBe(false);
  });

  it('takes the own Tussenvoegsel out when switched on, and says what it was', () => {
    const result = studentImportRows(rows, { stripTussenvoegsel: true });
    expect(
      result.map((r) => [r.student.achternaam, r.student.tussenvoegsel, r.achternaamWas]),
    ).toEqual([
      ['Berg', 'van der', 'Berg; van der'],
      ['Boer', 'de', 'de Boer'],
      ['Dijk', '', undefined],
      ['Vries-de Boer', 'de', undefined],
    ]);
  });

  it('studentsFromCsvRows gives the same students', () => {
    expect(studentsFromCsvRows(rows, { stripTussenvoegsel: true })).toEqual(
      studentImportRows(rows, { stripTussenvoegsel: true }).map((r) => r.student),
    );
  });
});

describe('B22: fixed in the port', () => {
  it('a doubled quote inside quotes is a literal quote (was dropped)', () => {
    const c = goldenCase(golden, 'parseCSV-doubled-quotes');
    expect(c.output).toEqual({
      headers: ['naam', 'quote'],
      rows: [{ naam: 'Piet', quote: 'Hij zei hoi' }],
    });
    expect(parseCSV(inputOf<{ text: string }>(c).text)).toEqual({
      headers: ['naam', 'quote'],
      rows: [{ naam: 'Piet', quote: 'Hij zei "hoi"' }],
    });
  });

  it('quotes around a whole field are still removed, and a quoted "" is empty', () => {
    expect(parseCSV('a;b;c\n"x";"";"""y"""').rows).toEqual([{ a: 'x', b: '', c: '"y"' }]);
  });

  it('an ANSI (Windows-1252) file decodes without U+FFFD', () => {
    // "Chloé;Müller" in Windows-1252
    const ansi = Uint8Array.from([
      0x43, 0x68, 0x6c, 0x6f, 0xe9, 0x3b, 0x4d, 0xfc, 0x6c, 0x6c, 0x65, 0x72,
    ]);
    expect(decodeCsv(ansi)).toBe('Chloé;Müller');
  });

  it('UTF-8 (with or without BOM) still decodes as UTF-8', () => {
    const utf8 = new TextEncoder().encode('Chloé;Müller');
    expect(decodeCsv(utf8)).toBe('Chloé;Müller');
    const bom = Uint8Array.from([0xef, 0xbb, 0xbf, ...utf8]);
    expect(parseCSV(`${decodeCsv(bom)}\n1;2`).headers).toEqual(['Chloé', 'Müller']);
  });
});
