// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { parseCSV, studentsFromCsvRows } from '../domain/csv';
import { planUserImport } from '../domain/gebruikers-import';
import { assignmentsFromCsvRows, groupsFromCsvRows } from '../domain/groups';
import { CSV_EXAMPLES, csvExampleHtml } from './csv-example';

describe('CSV examples (F-02)', () => {
  it('the student example imports as three students', () => {
    const students = studentsFromCsvRows(parseCSV(CSV_EXAMPLES.students.text).rows);
    expect(students.map((s) => [s.id, s.achternaam, s.schoolsoort])).toEqual([
      ['100001', 'Vries', ['Havo']],
      ['100002', 'Jansen', ['Havo', 'Vwo']],
      ['100003', 'Dijk', ['Vwo']],
    ]);
  });

  // Review 26-28 m8: through the imports' own checks, so a row they skip cannot ship.
  it('the group example imports as three groups, its Docenten matched by name and afkorting', () => {
    const teachers = [
      { id: 'gebr-1', voornaam: 'Jan', tussenvoegsel: 'de', achternaam: 'Vries', afkorting: 'JV' },
      { id: 'gebr-2', voornaam: 'Kim', achternaam: 'Oost', afkorting: 'KO' },
    ];
    const { groups, skipped } = groupsFromCsvRows(
      parseCSV(CSV_EXAMPLES.groups.text).rows,
      teachers,
    );
    expect(skipped).toEqual([]);
    expect(groups.map((g) => [g.name, g.schoolsoort, g.subject, g.jaarlaag, g.docenten])).toEqual([
      ['3a nat', ['Havo'], 'nat', '3', ['gebr-1']],
      ['4b bio', ['Vwo'], 'bio', '4', []],
      ['5v wisb', ['Vwo'], 'wi', '5', ['gebr-1', 'gebr-2']],
    ]);
  });

  it('the gebruikers example plans three new gebruikers, nothing skipped', () => {
    const plan = planUserImport(parseCSV(CSV_EXAMPLES.users.text).rows, [], { now: 1 });
    expect(plan.skipped).toEqual([]);
    expect(plan.nieuw.map((i) => [i.user.afkorting, i.user.schoolsoort, i.user.vakken])).toEqual([
      ['VRI', ['Havo', 'Vwo'], ['nat', 'schk']],
      ['OOS', ['Vwo'], ['bio']],
      ['DIJ', ['Havo'], ['wi']],
    ]);
  });

  it('the assignment example links the example students to the example groups', () => {
    const students = studentsFromCsvRows(parseCSV(CSV_EXAMPLES.students.text).rows);
    const groups = groupsFromCsvRows(parseCSV(CSV_EXAMPLES.groups.text).rows, []).groups.map(
      (g, i) => ({ ...g, id: `g${i}` }),
    );
    const { assignments, skipped } = assignmentsFromCsvRows(
      parseCSV(CSV_EXAMPLES.assignment.text).rows,
      groups,
      students,
    );
    expect(skipped).toEqual([]);
    expect(assignments).toEqual([
      { groupId: 'g0', studentId: '100001' },
      { groupId: 'g0', studentId: '100002' },
      { groupId: 'g1', studentId: '100003' },
    ]);
  });

  it('the group import names each skipped row', () => {
    const rows: Record<string, string>[] = [
      { Naam: '', Schoolsoort: 'Havo', Vak: 'nat', Leerjaar: '3' },
      { Naam: 'x', Schoolsoort: 'Mavo2', Vak: 'nat', Leerjaar: '3' },
      { Naam: 'y', Schoolsoort: 'vwo', Vak: 'Aardrijkskunde', Leerjaar: '3' },
      { Naam: 'z', Schoolsoort: 'VWO', Vak: 'WISKUNDE', Leerjaar: '7' },
      { Naam: '5 wisb', Schoolsoort: 'vwo', Vak: 'Wiskunde', Leerjaar: '5', Docent: 'Onbekend' },
    ];
    const { groups, skipped } = groupsFromCsvRows(rows, []);
    expect(skipped).toEqual([
      'Rij overgeslagen: Naam is verplicht.',
      'Rij overgeslagen (x): ongeldige Schoolsoort "Mavo2".',
      'Rij overgeslagen (y): ongeldig Vak "Aardrijkskunde".',
      'Rij overgeslagen (z): ongeldig Leerjaar "7".',
    ]);
    expect(groups).toEqual([
      {
        name: '5 wisb',
        jaarlaag: '5',
        subject: 'wi',
        schoolsoort: ['Vwo'],
        subcategory: 'wisb',
        docenten: [],
        student_ids: [],
      },
    ]);
  });

  it('shows the example as a table, then as text, escaped (decision 105)', () => {
    const html = csvExampleHtml({ file: 'x.csv', text: 'A;B\n<1>;"2;3"' });
    expect(html).toContain('<thead><tr><th>A</th><th>B</th></tr></thead>');
    expect(html).toContain('<tr><td>&lt;1&gt;</td><td>2;3</td></tr>');
    expect(html).toContain('&lt;1&gt;;&quot;2;3&quot;');
    expect(html.indexOf('<table')).toBeLessThan(html.indexOf('<pre'));
  });
});
