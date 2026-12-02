// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { Student } from './domain/types';
import type { ExternalChange } from './store';
import { studentChange } from './sync';

const ann: Student = { id: '1', voornaam: 'Ann' };
const bob: Student = { id: '2', voornaam: 'Bob' };

function change(before: Student[] | null, after: Student[] | null): ExternalChange<'students'> {
  return {
    type: 'students',
    kind: 'changed',
    relPath: '2025-2026/students-2025-2026.json',
    meta: null,
    year: '2025-2026',
    subject: null,
    id: null,
    before,
    after,
    inScope: true,
  };
}

describe('studentChange', () => {
  it('tells same, changed and removed apart for one student', () => {
    expect(studentChange(change([ann, bob], [ann, { ...bob, voornaam: 'Rob' }]), '1')).toBe('same');
    expect(studentChange(change([ann, bob], [ann, { ...bob, voornaam: 'Rob' }]), '2')).toBe(
      'changed',
    );
    expect(studentChange(change([ann, bob], [ann]), '2')).toBe('removed');
    expect(studentChange(change(null, [ann]), '1')).toBe('changed');
    expect(studentChange(change(null, null), '1')).toBe('same');
  });
});
