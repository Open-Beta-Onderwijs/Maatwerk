// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { versieFieldProblem } from './opdracht-edit';

const all = [
  { id: 'a', versie: 'A', versieGroep: 'a' },
  { id: 'b', versie: 'B', versieGroep: 'a' },
  { id: 'x', versie: 'C', vakken: ['bio'], versieGroep: 'a' },
];

describe('versieFieldProblem (step 52 spec 7)', () => {
  it('lone: empty is fine, a letter is fine, anything else is not', () => {
    expect(versieFieldProblem('', all, { id: 'l' })).toBeNull();
    expect(versieFieldProblem('B', all, { id: 'l' })).toBeNull(); // no group: nothing taken
    expect(versieFieldProblem('1', all, { id: 'l' })).toBe('Versie is één letter, A tot en met Z.');
  });

  it('in a group: required, and a taken letter (other vakken too) is refused', () => {
    expect(versieFieldProblem('', all, { id: 'b', versieGroep: 'a' })).toMatch(
      /Vul een versieletter in/,
    );
    expect(versieFieldProblem('B', all, { id: 'b', versieGroep: 'a' })).toBeNull();
    expect(versieFieldProblem('A', all, { id: 'b', versieGroep: 'a' })).toBe(
      'Versie A bestaat al in deze groep. Kies een andere letter, bijvoorbeeld D.',
    );
    expect(versieFieldProblem('C', all, { id: 'b', versieGroep: 'a' })).toMatch(
      /Versie C bestaat al/,
    );
    expect(versieFieldProblem('E', all, { id: 'b', versieGroep: 'a' })).toBeNull();
  });
});
