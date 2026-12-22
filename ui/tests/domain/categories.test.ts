// SPDX-License-Identifier: AGPL-3.0-or-later

// tests/golden/logic/categories.json, shared with maatwerk_core::categories (M3 decision 80).

import { describe, expect, it } from 'vitest';
import {
  categorie,
  categorieBadge,
  categorieHeading,
  categorieKey,
  compareCategories,
  type CategorieItem,
  type CategorieSchool,
} from '../../src/domain/categories';
import { loadGolden } from '../golden';

const golden = loadGolden('categories') as ReturnType<typeof loadGolden> & {
  school: CategorieSchool;
};
const { school } = golden;

interface Input extends CategorieItem {
  sectie: string;
  volgnummer?: number;
  suffix?: string;
  items?: CategorieItem[];
}

describe('categories golden', () => {
  for (const c of golden.cases) {
    it(c.id, () => {
      const input = c.input as Input;
      const { sectie } = input;
      if (input.items) {
        const sorted = input.items
          .map((i) => categorie(school, sectie, i))
          .sort((a, b) => compareCategories(school, sectie, a, b));
        expect(sorted.map((k) => categorieHeading(school, sectie, k))).toEqual(c.output);
        return;
      }
      const k = categorie(school, sectie, input);
      const { volgnummer, suffix, vakken } = input;
      expect({
        key: categorieKey(k),
        heading: categorieHeading(school, sectie, k),
        ...(volgnummer === undefined
          ? {}
          : { badge: categorieBadge(school, sectie, k, { vakken, volgnummer, suffix }) }),
      }).toEqual(c.output);
    });
  }
});
