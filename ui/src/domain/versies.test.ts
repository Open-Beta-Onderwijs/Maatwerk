// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  addLetter,
  deleteVersionText,
  duplicateProblem,
  groupLetters,
  groupVersions,
  letterOf,
  nextLetter,
  versieProblem,
  versionName,
} from './versies';

const g = (id: string, versie?: string, versieGroep?: string) => ({
  id,
  naam: `N ${id}`,
  versie,
  versieGroep,
});

describe('versies (mirrors maatwerk-core::versies)', () => {
  it('letterOf accepts one upper-case letter only', () => {
    expect(letterOf(g('a', 'B'))).toBe('B');
    for (const bad of ['b', 'AB', '', 'Ä', '1']) expect(letterOf(g('a', bad))).toBeNull();
  });

  it('versieProblem: bad letter, bad group id, group without letter', () => {
    expect(versieProblem(g('a'))).toBeNull();
    expect(versieProblem(g('a', 'C'))).toBeNull();
    expect(versieProblem(g('a', 'A', 'opdracht_1'))).toBeNull();
    expect(versieProblem(g('a', 'b'))).toMatch(/één hoofdletter/);
    expect(versieProblem(g('a', 'A', '../x'))).toMatch(/geen geldige opdracht-id/);
    expect(versieProblem(g('a', undefined, 'opdracht_1'))).toMatch(/versieletter nodig/);
    expect(versieProblem({ id: 'a', versie: null, versieGroep: null })).toBeNull();
  });

  it('nextLetter: after the highest, A when none, none after Z (decision 152)', () => {
    expect(nextLetter([])).toBe('A');
    expect(nextLetter(['A', 'C'])).toBe('D');
    expect(nextLetter(['B', 'A'])).toBe('C');
    expect(nextLetter(['Y', 'Z'])).toBeNull();
  });

  it('duplicates are refused with a suggestion; other groups do not count', () => {
    const all = [g('o1', 'A', 'o1'), g('o2', 'B', 'o1'), g('x', 'B', 'x')];
    expect(groupLetters(all, 'o1')).toEqual(['A', 'B']);
    expect(duplicateProblem(all, g('o3', 'B', 'o1'))).toBe(
      'Versie B bestaat al in deze groep. Kies een andere letter, bijvoorbeeld C.',
    );
    expect(duplicateProblem(all, g('o2', 'B', 'o1'))).toBeNull(); // itself
    expect(duplicateProblem(all, g('o3', 'C', 'o1'))).toBeNull();
  });

  it('addLetter: a lone opdracht keeps its letter or is A (decision 153)', () => {
    const all = [g('o1', 'A', 'o1'), g('o3', 'C', 'o1'), g('lone'), g('c', 'C')];
    expect(addLetter(all, all[0]!)).toBe('D');
    expect(addLetter(all, all[2]!)).toBe('B');
    expect(addLetter(all, all[3]!)).toBe('D');
    expect(addLetter([g('z', 'Z', 'z')], g('z', 'Z', 'z'))).toBeNull();
  });

  it('versionName and groupVersions', () => {
    expect(versionName(g('a', 'B'))).toBe('N a · Versie B');
    expect(versionName(g('a'))).toBe('N a');
    const shown = [g('c', 'C', 'o1'), g('lone'), g('o1', 'A', 'o1'), g('x', 'A', 'x')];
    expect(groupVersions(shown).map((l) => l.map((o) => o.id))).toEqual([
      ['o1', 'c'],
      ['lone'],
      ['x'],
    ]);
  });
});

describe('deleteVersionText (spec 7, decisions 152, 156)', () => {
  it('B from A, B, C: A and C stay, a new version becomes D', () => {
    const all = [g('a', 'A', 'a'), g('b', 'B', 'a'), g('c', 'C', 'a')];
    const t = deleteVersionText(all, all[1]!)!;
    expect(t.title).toBe('Versie B verwijderen?');
    expect(t.message).toBe('N b · Versie B wordt verwijderd, met het bijbehorende Typst-bestand.');
    expect(t.letters).toEqual([
      { letter: 'A', deleted: false },
      { letter: 'B', deleted: true },
      { letter: 'C', deleted: false },
    ]);
    expect(t.left).toBe('A en C blijven');
    expect(t.explain).toBe(
      'Versie A en Versie C blijven zoals ze zijn: de letters schuiven niet op. Een nieuwe versie wordt Versie D. Toetsen die Versie B gebruiken, houden hun cijfers.',
    );
  });

  it('the highest: its letter comes back; one left keeps its letter', () => {
    const all = [g('a', 'A', 'a'), g('c', 'C', 'a')];
    const t = deleteVersionText(all, all[1]!)!;
    expect(t.left).toBe('A blijft');
    expect(t.explain).toMatch(
      /^Versie A blijft zoals hij is: .* Een nieuwe versie wordt Versie B\./,
    );
    expect(deleteVersionText(all, g('x'))).toBeNull();
  });

  it('the last version of a group gets the plain dialog (review 52 m2)', () => {
    const all = [g('a', 'A', 'a')];
    expect(deleteVersionText(all, all[0]!)).toBeNull();
  });
});
