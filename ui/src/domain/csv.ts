// SPDX-License-Identifier: AGPL-3.0-or-later

// CSV import (business-rules.md section 9). Ported from utils/csv.js
// (parseCSV) and modals/leerling-import.ts (student rows); pinned by
// tests/golden/logic/csv.json.

import { geslachtFromCsv, normalStamklas, stripTussenvoegsel } from './csv-import';
import type { Student } from './types';
import { normalStudentId } from './v2';

export interface ParsedCsv {
  headers: string[];
  rows: Record<string, string>[];
}

/**
 * Parses CSV text. The delimiter is `;` unless the header line has more `,`.
 * Fields are trimmed; blank lines are skipped; one line is one row (a newline
 * inside quotes is not supported). Fewer than two lines give no headers.
 */
export function parseCSV(text: string): ParsedCsv {
  const lines = text.trim().split(/\r?\n/);
  if (lines.length < 2) return { headers: [], rows: [] };
  const semiCount = (lines[0]!.match(/;/g) || []).length;
  const commaCount = (lines[0]!.match(/,/g) || []).length;
  const delim = semiCount >= commaCount ? ';' : ',';

  // Quotes toggle "inside a field"; they are never part of the value, except
  // `""` inside quotes, which is a literal quote (quirk B22, fixed in the port).
  function parseLine(line: string): string[] {
    const result: string[] = [];
    let cur = '',
      inQ = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i]!;
      if (c === '"') {
        if (inQ && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else {
          inQ = !inQ;
        }
      } else if (c === delim && !inQ) {
        result.push(cur.trim());
        cur = '';
      } else {
        cur += c;
      }
    }
    result.push(cur.trim());
    return result;
  }

  const headers = parseLine(lines[0]!);
  const rows = lines
    .slice(1)
    .filter((l) => l.trim())
    .map((line) => {
      const vals = parseLine(line);
      const obj: Record<string, string> = {};
      headers.forEach((h, i) => {
        obj[h] = vals[i] ?? '';
      });
      return obj;
    });
  return { headers, rows };
}

/**
 * Decodes an uploaded CSV file: UTF-8 (a BOM is dropped) when the bytes are
 * valid UTF-8, else Windows-1252, the "CSV (puntkomma)" export of Excel on
 * Dutch Windows (quirk B22; the reference always decoded UTF-8).
 */
export function decodeCsv(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

export interface StudentImportOptions {
  /** "Tussenvoegsel uit Achternaam halen" (decision 106; off by default). */
  stripTussenvoegsel?: boolean;
}

/** One imported student with what the import changed or could not read, for the preview. */
export interface StudentImportRow {
  student: Student;
  /** The CSV's Achternaam, when the tussenvoegsel strip changed it. */
  achternaamWas?: string;
  /** The CSV's Geslacht, when it is not an accepted value (imported empty, decision 107). */
  geslachtInvalid?: string;
}

/**
 * The students of a student CSV (column names in Title case or lower case) with, per student,
 * what the import changed (decisions 106-108): Stamklas upper case, Geslacht as M/V/X (an
 * unknown value empty and reported), optionally the row's own Tussenvoegsel taken out of the
 * Achternaam. Rows without a number or achternaam are dropped. Ids are strings (ADR-0003 C8), so
 * a re-import matches existing students (quirk B21); which ids are accepted is unchanged
 * (`normalStudentId`).
 */
export function studentImportRows(
  rows: readonly Record<string, string>[],
  options: StudentImportOptions = {},
): StudentImportRow[] {
  const result: StudentImportRow[] = [];
  for (const r of rows) {
    const ssRaw = (r['Schoolsoort'] ?? r['schoolsoort'] ?? '').trim();
    const tussenvoegsel = r['Tussenvoegsel'] ?? r['tussenvoegsel'] ?? '';
    const csvAchternaam = r['Achternaam'] ?? r['achternaam'] ?? '';
    const achternaam = options.stripTussenvoegsel
      ? stripTussenvoegsel(csvAchternaam, tussenvoegsel)
      : csvAchternaam;
    const geslachtRaw = r['Geslacht'] ?? r['geslacht'] ?? '';
    const geslacht = geslachtFromCsv(geslachtRaw);
    const student: Student = {
      id: normalStudentId(r['Leerlingnummer'] ?? r['leerlingnummer']),
      voornaam: r['Voornaam'] ?? r['voornaam'] ?? '',
      tussenvoegsel,
      achternaam,
      geslacht: geslacht.value,
      stamklas: normalStamklas(r['Stamklas'] ?? r['stamklas']),
      jaarlaag: String(r['Jaarlaag'] ?? r['jaarlaag'] ?? '').trim(),
      schoolsoort: ssRaw
        ? ssRaw
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)
        : [],
    };
    if (!student.id || !student.achternaam) continue;
    result.push({
      student,
      ...(achternaam !== csvAchternaam ? { achternaamWas: csvAchternaam } : {}),
      ...(geslacht.invalid ? { geslachtInvalid: geslachtRaw.trim() } : {}),
    });
  }
  return result;
}

/** The students of a student CSV, as {@link studentImportRows} makes them. */
export function studentsFromCsvRows(
  rows: readonly Record<string, string>[],
  options: StudentImportOptions = {},
): Student[] {
  return studentImportRows(rows, options).map((r) => r.student);
}
