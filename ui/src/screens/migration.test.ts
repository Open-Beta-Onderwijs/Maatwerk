// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { issueCounts, needsAttention, sortedIssues } from './instellingen/gegevens';
import { migrationSummary } from './migration';

describe('migration and data check texts', () => {
  it('summarises a migration in Dutch', () => {
    const lines = migrationSummary({
      fromVersion: 3,
      toVersion: 4,
      applied: true,
      backup: 'C:\\b\\maatwerk-backup-v3 2026-11-29 1405.zip',
      written: 10,
      moved: 2,
      deleted: 3,
      warnings: [],
      notes: [],
      validation: {
        filesChecked: 10,
        issues: [{ severity: 'warning', kind: 'stray', path: 'x', message: 'm' }],
      },
      reportFile: 'C:\\b\\maatwerk-backup-v3 2026-11-29 1405 verslag.txt',
    });
    expect(lines).toEqual([
      'Gegevensmap omgezet van versie 3 naar 4.',
      '10 bestanden bijgewerkt, 2 verplaatst, 3 verwijderd.',
      'Back-up: C:\\b\\maatwerk-backup-v3 2026-11-29 1405.zip',
      'Verslag (ook na het starten te lezen): C:\\b\\maatwerk-backup-v3 2026-11-29 1405 verslag.txt',
      'Meldingen bij het omzetten: geen.',
      'Controle na het omzetten: 10 bestanden gecontroleerd. 0 fouten, 1 waarschuwing',
    ]);
  });

  it('lists errors before warnings', () => {
    const i = (severity: string, path: string) => ({ severity, path });
    expect(sortedIssues([i('warning', 'a'), i('error', 'b'), i('warning', 'c')])).toEqual([
      i('error', 'b'),
      i('warning', 'a'),
      i('warning', 'c'),
    ]);
  });

  it('counts issues and decides when the admin is told', () => {
    const issue = (severity: string, kind: string) => ({ severity, kind, path: 'p', message: 'm' });
    expect(issueCounts([])).toBe('Geen fouten of waarschuwingen.');
    expect(issueCounts([issue('error', 'corrupt'), issue('warning', 'stray')])).toBe(
      '1 fout, 1 waarschuwing',
    );
    expect(needsAttention({ filesChecked: 1, issues: [issue('warning', 'stray')] })).toBe(false);
    expect(needsAttention({ filesChecked: 1, issues: [issue('warning', 'stamp')] })).toBe(true);
    expect(needsAttention({ filesChecked: 1, issues: [issue('error', 'reference')] })).toBe(true);
  });
});
