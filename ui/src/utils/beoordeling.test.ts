// SPDX-License-Identifier: AGPL-3.0-or-later

import { expect, it } from 'vitest';
import type { Exam } from '../domain/types';
import { rapportLater } from './beoordeling';

it('a toets with a new choice has no rapport until M6.5; an ordinary toets and a PO do', () => {
  const cesuur = { methode: 'cesuur', percentage: 50, cijfer: 5.5 };
  const reden = (exam: object) => rapportLater(exam as Exam);
  expect(reden({ norm: { ...cesuur, apart: {} } })).toMatch(/met twee cijfers komt in een/);
  expect(reden({ norm: cesuur })).toMatch(/met deze cijferbepaling komt/);
  expect(reden({ taxonomie: 'geen' })).toMatch(/met deze taxonomie komt/);
  expect(reden({ n_term: 1 })).toBeNull();
  expect(reden({ kind: 'po' })).toBeNull();
  expect(rapportLater(undefined)).toBeNull();
});
