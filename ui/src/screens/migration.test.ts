// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { beforeEach, describe, expect, it } from 'vitest';
import { MockApi } from '../bridge/mock/mock-api';
import { checkText, migrationPercent, migrationText, watchMigration } from './migration';
import { migrationCard, type MigrationReport } from './migration-list';

const REPORT = {
  backup: 'voor-1.3.zip',
  groepen: 2,
  toetsen: 2,
  observaties: 0,
  opdrachten: 0,
  nummers: [
    { year: '2025-2026', heading: '4 havo', title: 'A', before: 'H407', after: 'H401' },
    { year: '2025-2026', heading: '4 havo', title: 'B', before: 'H402', after: 'H402' },
  ],
  meldingen: [] as string[],
};
const settle = () => new Promise((r) => setTimeout(r, 0));

let api: MockApi;
let host: HTMLElement;
beforeEach(() => {
  api = new MockApi();
  host = document.createElement('div');
});
const press = (label: string) => {
  const b = [...host.querySelectorAll('button')].find((x) => x.textContent === label);
  if (!b) throw new Error(`no button ${label}`);
  b.click();
};
const title = () => host.querySelector('h1')?.textContent ?? null;

describe('the migration screen (M3.2)', () => {
  it('shows nothing when the folder needs no migration', async () => {
    const m = watchMigration(host, api);
    expect(await m.finish()).toBe(true);
    expect(host.childElementCount).toBe(0);
  });

  it('follows the run and goes on after the teacher has seen the result', async () => {
    api.setMigration({ state: 'bezig', step: 'backup' });
    const m = watchMigration(host, api);
    await settle();
    expect(title()).toBe('Maatwerk 1.3 werkt de gegevensmap bij');
    api.setMigration({ step: 'toetsen', done: 1, total: 2 });
    expect(host.querySelector('[role="progressbar"]')?.getAttribute('aria-valuenow')).toBe('50');
    expect(host.querySelector('[aria-current="step"]')?.textContent).toContain('1 van 2');

    api.setMigration({ state: 'klaar', report: REPORT });
    let done = false;
    const finished = m.finish().then((ok) => {
      done = true;
      return ok;
    });
    await settle();
    expect(done).toBe(false);
    expect(host.textContent).toContain('toetsen, 1 met een nieuw nummer');
    expect(host.querySelectorAll('tbody tr')).toHaveLength(1);
    press('Verder naar inloggen');
    expect(await finished).toBe(true);
  });

  it('a PC that waits goes on by itself', async () => {
    api.setMigration({ state: 'wachten', by: 'LOK-214' });
    const m = watchMigration(host, api);
    const opened = api.dataFolderStatus();
    await settle();
    expect(host.textContent).toContain('Maatwerk op LOK-214 is de gegevensmap aan het bijwerken');
    press('Afsluiten');
    expect(api.calls.map((c) => c[0])).toContain('closeApp');
    api.setMigration({ state: 'geen', by: null });
    await opened;
    expect(await m.finish()).toBe(true);
  });

  it('a failed run keeps its screen; its buttons work without a login', async () => {
    api.setMigration({ state: 'fout', step: 'backup', errors: ['a.json: onleesbaar'] });
    const m = watchMigration(host, api);
    expect(await m.finish()).toBe(false);
    expect(host.querySelector('pre')?.textContent).toBe('a.json: onleesbaar');
    press('Gegevenscontrole');
    await settle();
    expect(host.querySelector('pre[role="status"]')?.textContent).toContain('gecontroleerd');
    press('Map openen');
    press('Opnieuw proberen');
    expect(api.calls.map((c) => c[0])).toEqual(
      expect.arrayContaining(['migrationOpenFolder', 'restartApp']),
    );
  });
});

describe('the notices of the migration (M3 decision 87)', () => {
  /** The done screen with these notices. */
  const klaar = async (meldingen: string[], nummers = REPORT.nummers) => {
    api.setMigration({ state: 'klaar', report: { ...REPORT, meldingen, nummers } });
    watchMigration(host, api);
    await settle();
  };
  const items = (root: Element) => [...root.querySelectorAll('li')].map((li) => li.textContent);

  it('shows their number, the list below it and the same in the numbers list', async () => {
    const many = Array.from({ length: 40 }, (_, i) => `Melding ${i + 1}.`);
    await klaar(many);
    const head = host.querySelector('h2')!;
    expect(head.textContent).toBe('40 meldingen om na te kijken');
    const box = head.nextElementSibling!;
    expect(items(box)).toEqual(many);
    // It scrolls: reachable with the keyboard.
    expect(box.getAttribute('tabindex')).toBe('0');
    const list = host.querySelector('details')!;
    expect(list.open).toBe(false);
    expect(list.querySelectorAll('tbody tr')).toHaveLength(1);
    expect(items(list)).toEqual(many);
    expect(host.textContent).toContain('later terug in Instellingen › Snapshots');
  });

  it('says so when there are none', async () => {
    await klaar([]);
    expect(host.querySelector('h2')?.textContent).toBe('Geen meldingen');
    expect(host.querySelector('li')).toBeNull();
    expect(host.querySelector('details')?.textContent).toContain('Geen meldingen');
  });

  it('keeps the list for a notice without new numbers, and has none without either', async () => {
    await klaar(['Een <b>melding</b>.'], []);
    expect(host.querySelector('h2')?.textContent).toBe('1 melding om na te kijken');
    expect(items(host.querySelector('details')!)).toEqual(['Een <b>melding</b>.']);
    host = document.createElement('div');
    api = new MockApi();
    await klaar([], []);
    expect(host.querySelector('details')).toBeNull();
    expect(host.textContent).not.toContain('Snapshots');
  });

  it('the card in Instellingen has the list; a folder of 1.3 has no card', async () => {
    const card = (report: MigrationReport | null) =>
      migrationCard({ migrationReport: () => Promise.resolve(report) });
    expect(await card(null)).toBeNull();
    const el = (await card({ ...REPORT, meldingen: ['Kijk hier.'] }))!;
    expect(el.textContent).toContain('voor-1.3.zip');
    expect(items(el.querySelector('details')!)).toEqual(['Kijk hier.']);
    const failed = await migrationCard({
      migrationReport: () => Promise.reject(new Error('kapot')),
    });
    expect(failed?.textContent).toContain('De lijst laden is mislukt.');
  });
});

describe('the texts', () => {
  it('says whether anything was changed before it failed', () => {
    const s = { ...new MockApi().migration, state: 'fout' as const };
    expect(migrationText(s)).toContain('Er is nog niets gewijzigd.');
    expect(migrationText({ ...s, begun: true })).toContain('verder waar het was gebleven');
  });

  // M3 decision 88: no rapport prints a toetsnummer (M3 decision 81).
  it('names only the places that show the new numbers', () => {
    const text = migrationText({ ...new MockApi().migration, state: 'klaar' });
    expect(text).toContain('op de kaarten en in Berichten');
    expect(text).not.toMatch(/rapport/i);
  });

  it('counts every step the same', () => {
    const s = new MockApi().migration;
    expect(migrationPercent(s)).toBe(0);
    expect(migrationPercent({ ...s, step: 'controle', done: 1, total: 1 })).toBe(100);
  });

  it('writes the check as lines', () => {
    const issue = { severity: 'error', kind: 'shape', path: 'x.json', message: 'fout' };
    expect(checkText({ filesChecked: 3, issues: [issue] })).toBe(
      '3 bestanden gecontroleerd, 1 melding.\nx.json: fout',
    );
  });
});
