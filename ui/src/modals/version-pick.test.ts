// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';
import { pickable, readVersionPick, versionPickHtml } from './version-pick';
import type { Opdracht } from '../domain/types';

const v = (id: string, versie: string, observaties: string[] = []): Opdracht =>
  ({ id, naam: 'Vallen', versie, versieGroep: 'a', observaties }) as Opdracht;

describe('version pick (step 52, spec 9)', () => {
  it('offers nothing for a lone opdracht, the versions lowest letter first otherwise', () => {
    expect(pickable([v('a', 'A')])).toEqual([]);
    expect(pickable([v('c', 'C'), v('a', 'A')]).map((o) => o.id)).toEqual(['a', 'c']);
    expect(versionPickHtml([v('a', 'A')], 'a')).toBe('');
  });

  it('checks the clicked version and reads the checked ids back', () => {
    const el = document.createElement('div');
    el.innerHTML = versionPickHtml([v('a', 'A', ['o1']), v('b', 'B')], 'b');
    expect(el.querySelectorAll('input:checked')).toHaveLength(1);
    expect(readVersionPick(el, 'x')).toEqual(['b']);
    expect(el.textContent).toContain('1 observatie');
    expect(el.textContent).toContain('geen observaties');
    expect(readVersionPick(document.createElement('div'), 'x')).toEqual(['x']);
  });
});
