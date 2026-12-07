// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { linkedObs, rubricCopy, withVak } from './mock-share';

const rubric = {
  id: 'rub-1',
  naam: 'Verslag',
  subject: 'nat',
  obs_ids: ['obs-1'],
  categories: [{ id: 'c1', obs_ids: ['obs-2', 'obs-1'] }],
  _meta: { rev: 4 },
};

describe('mock sharing across vakken (step 50c)', () => {
  it('lists every linked observatie once', () => {
    expect(linkedObs(rubric)).toEqual(['obs-1', 'obs-2']);
  });

  it('a copy gets a new id and the target vak; without sharing the links go', () => {
    const { copy, linked } = rubricCopy(rubric, 'bio', false);
    expect(copy.id).toMatch(/^rubric-/);
    expect(copy.id).not.toBe('rub-1');
    expect(copy.subject).toBe('bio');
    expect(copy._meta).toBeUndefined();
    expect(copy.obs_ids).toEqual([]);
    expect((copy.categories as { obs_ids: string[] }[])[0]!.obs_ids).toEqual([]);
    expect(linked).toHaveLength(2);
    expect(rubric.obs_ids).toEqual(['obs-1']); // the source is untouched
    expect(rubricCopy(rubric, 'bio', true).copy.obs_ids).toEqual(['obs-1']);
  });

  it('adds the vak codes to subjects once; a single subject becomes the list', () => {
    expect(withVak({ id: 'o', subjects: ['nat'] }, ['bio'], 'gebr-bio').subjects).toEqual([
      'nat',
      'bio',
    ]);
    expect(withVak({ id: 'o', subject: 'nat' }, ['wisob', 'wisb'], 't').subjects).toEqual([
      'nat',
      'wisob',
      'wisb',
    ]);
    const same = { id: 'o', subjects: ['nat', 'bio'] };
    expect(withVak(same, ['BIO'], 't')).toBe(same);
  });
});
