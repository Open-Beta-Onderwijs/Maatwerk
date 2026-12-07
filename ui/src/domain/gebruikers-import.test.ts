// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';

import { parseCSV } from './csv';
import { RING_COLOURS } from './gebruikers';
import {
  type ImportUser,
  matchedExisting,
  missingUserColumns,
  planUserImport,
} from './gebruikers-import';

const HEADER = 'Voornaam;Tussenvoegsel;Achternaam;Afkorting;Schoolsoort;Vakken';
const rowsOf = (...lines: string[]) => parseCSV([HEADER, ...lines].join('\n')).rows;

const admin: ImportUser = { id: 'admin', voornaam: 'Beheer', afkorting: 'ADM', isAdmin: true };
const jan: ImportUser = {
  id: 'gebr-1',
  voornaam: 'Jan',
  tussenvoegsel: 'de',
  achternaam: 'Vries',
  afkorting: 'VR',
  schoolsoort: ['Havo'],
  vakken: ['nat'],
  actief: true,
  kleur: '#C93636',
  foto: 'afbeeldingen/gebr-1.jpg',
  pinHash: 'x',
  preferences: { theme: 'dark' },
};
const kim: ImportUser = {
  id: 'gebr-2',
  voornaam: 'Kim',
  achternaam: 'Oost',
  afkorting: 'KO',
  schoolsoort: ['Vwo'],
  vakken: ['bio'],
  actief: false,
  kleur: '#3DBE4A',
};
const piet: ImportUser = {
  id: 'gebr-3',
  voornaam: 'Piet',
  achternaam: 'Smit',
  afkorting: 'SM',
  vakken: ['wi'],
  actief: true,
};
const twinA: ImportUser = { id: 'gebr-4', voornaam: 'Ad', afkorting: 'BO', actief: true };
const twinB: ImportUser = { id: 'gebr-5', voornaam: 'Bo', afkorting: 'bo', actief: false };
const users = [admin, jan, kim, piet, twinA, twinB];

describe('missingUserColumns (review 44c M1)', () => {
  it('names the missing columns, any case', () => {
    expect(missingUserColumns(HEADER.toUpperCase().split(';'))).toEqual([]);
    expect(missingUserColumns(['Voornaam', 'Achternaam', ' afkorting '])).toEqual([
      'Tussenvoegsel',
      'Schoolsoort',
      'Vakken',
    ]);
    expect(missingUserColumns([])).toHaveLength(6);
  });

  it('reads the cells under an upper-case header', () => {
    const rows = parseCSV(`${HEADER.toUpperCase()}\nJan;de;Vries;vr;Havo;nat`).rows;
    const plan = planUserImport(rows, users);
    expect(plan.ongewijzigd).toBe(1);
    expect(matchedExisting(plan)).toBe(1);
  });

  it('matches nobody in an empty file', () => {
    expect(matchedExisting(planUserImport([], users))).toBe(0);
  });
});

describe('planUserImport (decisions 111-113)', () => {
  it('updates a match by afkorting, any case, and keeps PIN, kleur, foto and the rest', () => {
    const plan = planUserImport(rowsOf('Jan;de;Vries;vr;Havo, VWO;na, schk'), users);
    expect(plan.bijgewerkt).toHaveLength(1);
    const item = plan.bijgewerkt[0]!;
    expect(item.user).toEqual({
      ...jan,
      schoolsoort: ['Havo', 'Vwo'],
      vakken: ['nat', 'schk'],
      actief: true,
    });
    expect(item.changes).toEqual([
      { field: 'schoolsoort', before: 'Havo', after: 'Havo, Vwo' },
      { field: 'vakken', before: 'nat', after: 'nat, schk' },
    ]);
  });

  it('counts an unchanged match, lists in another order included', () => {
    const plan = planUserImport(
      rowsOf('Jan;de;Vries;VR;havo;natuurkunde', 'Piet;;Smit;SM;;wiskunde'),
      [...users.filter((u) => u.id !== 'gebr-3'), { ...piet, schoolsoort: [] }],
    );
    expect(plan.ongewijzigd).toBe(2);
    expect(plan.bijgewerkt).toEqual([]);
  });

  it('reactivates an inactive match, with its changes', () => {
    const plan = planUserImport(rowsOf('Kim;;Oost-Berg;KO;Vwo;bio'), users);
    expect(plan.heractiveerd.map((i) => [i.user.id, i.user.actief, i.changes])).toEqual([
      ['gebr-2', true, [{ field: 'achternaam', before: 'Oost', after: 'Oost-Berg' }]],
    ]);
  });

  it('adds a new gebruiker with the next ring colour, no PIN, and a fresh id', () => {
    const plan = planUserImport(rowsOf('Eva;van;Dam;ed;Havo;wb', 'Finn;;Bakker;FB;;'), users, {
      now: 1000,
    });
    expect(plan.nieuw.map((i) => i.user)).toEqual([
      {
        id: 'gebr-1000',
        voornaam: 'Eva',
        tussenvoegsel: 'van',
        achternaam: 'Dam',
        afkorting: 'ED',
        schoolsoort: ['Havo'],
        vakken: ['wi'],
        kleur: RING_COLOURS[5],
        foto: null,
        isAdmin: false,
        actief: true,
      },
      expect.objectContaining({ id: 'gebr-1001', kleur: RING_COLOURS[6], vakken: [] }),
    ]);
    expect(plan.nieuw[0]!.user).not.toHaveProperty('pinHash');
  });

  it('lists the active non-admin gebruikers whose afkorting is not in the CSV', () => {
    const plan = planUserImport(rowsOf('Jan;de;Vries;VR;Havo;nat'), [
      ...users,
      { id: 'gebr-6', voornaam: 'Zonder', actief: true },
    ]);
    // Piet and Ad (active) and the one without an afkorting; not Kim, Bo (inactive), not the admin.
    expect(plan.nietOpnieuw.map((u) => u.id)).toEqual(['gebr-3', 'gebr-4', 'gebr-6']);
  });

  it('never matches the admin: its afkorting may belong to a teacher too (user 2026-12-07)', () => {
    const teacher: ImportUser = { id: 'gebr-9', voornaam: 'Ada', afkorting: 'ADM', actief: false };
    const plan = planUserImport(rowsOf('Ada;;Mol;adm;Havo;nat'), [admin, teacher]);
    expect(plan.skipped).toEqual([]);
    expect(plan.heractiveerd.map((c) => c.user.id)).toEqual(['gebr-9']);
    const fresh = planUserImport(rowsOf('Ada;;Mol;adm;Havo;nat'), [admin]);
    expect(fresh.nieuw.map((c) => c.user.afkorting)).toEqual(['ADM']);
  });

  it('skips rows it cannot place, and says why', () => {
    const plan = planUserImport(
      rowsOf(
        'Leeg;;Afkorting;;Havo;nat',
        'Dubbel;;Een;DU;Havo;nat',
        'Dubbel;;Twee;du;Havo;nat',
        'Gedeeld;;Bos;Bo;Havo;nat',
        ';;Zonder voornaam;ZV;Havo;nat',
        'Onbekend;;Ss;OS;Mavo;nat',
        'Onbekend;;Vak;OV;Havo;nat, Engels',
      ),
      users,
    );
    expect(plan.skipped).toEqual([
      { row: 2, label: 'Leeg Afkorting', reason: 'Afkorting ontbreekt' },
      { row: 3, label: 'DU', reason: 'Afkorting staat meer dan eens in het bestand' },
      { row: 4, label: 'du', reason: 'Afkorting staat meer dan eens in het bestand' },
      { row: 5, label: 'Bo', reason: 'Afkorting hoort bij meer dan één gebruiker' },
      { row: 6, label: 'ZV', reason: 'Voornaam ontbreekt' },
      { row: 7, label: 'OS', reason: 'Onbekende schoolsoort "Mavo"' },
      { row: 8, label: 'OV', reason: 'Onbekend vak "Engels"' },
    ]);
    expect([...plan.nieuw, ...plan.bijgewerkt, ...plan.heractiveerd]).toEqual([]);
    // A skipped row still names its afkorting: Ad (BO) is not "niet opnieuw geïmporteerd".
    expect(plan.nietOpnieuw.map((u) => u.id)).toEqual(['gebr-1', 'gebr-3']);
  });

  it('takes the own Tussenvoegsel out of the Achternaam when switched on', () => {
    const rows = rowsOf('Jan;de;"Vries, de";VR;Havo;nat');
    expect(planUserImport(rows, users).bijgewerkt[0]!.user.achternaam).toBe('Vries, de');
    const plan = planUserImport(rows, users, { stripTussenvoegsel: true });
    expect(plan.ongewijzigd).toBe(1);
    const fresh = planUserImport(rowsOf('Eva;van;van Dam;ED;Havo;wi'), users, {
      stripTussenvoegsel: true,
    });
    expect(fresh.nieuw[0]).toMatchObject({ achternaamWas: 'van Dam', user: { achternaam: 'Dam' } });
  });
});
