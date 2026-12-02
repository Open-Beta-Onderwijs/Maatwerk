// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { isTamperedError, tamperedNotice } from './tampered';

describe('tampered files (ADR-0012 item 7)', () => {
  it('says nothing without files', () => {
    expect(tamperedNotice([], true)).toBe('');
  });

  it('names one file and tells the teacher to ask the admin', () => {
    const text = tamperedNotice(['2025-2026/exams/t1.json'], false);
    expect(text).toContain('1 bestand is gewijzigd buiten Maatwerk (2025-2026/exams/t1.json)');
    expect(text).toContain('Vraag de beheerder');
  });

  it('counts several files and sends the admin to Gegevenscontrole', () => {
    const text = tamperedNotice(['a.json', 'b.json'], true);
    expect(text).toContain('2 bestanden zijn gewijzigd buiten Maatwerk');
    expect(text).toContain('Instellingen › Gegevenscontrole');
  });

  it('recognises the error code', () => {
    expect(isTamperedError({ code: 'tampered', message: 'x' })).toBe(true);
    expect(isTamperedError({ code: 'conflict' })).toBe(false);
    expect(isTamperedError(null)).toBe(false);
  });
});
