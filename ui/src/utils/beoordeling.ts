// SPDX-License-Identifier: AGPL-3.0-or-later

// The one switch of the new choices of 1.6 (M6 decision 66): the taxonomieën besides RTTI, the
// cijferbepalingen besides the N-term, and two marks. Until the end of M6.4 the windows show them
// greyed. A development build opens them with `MAATWERK_BEOORDELING=open` (vite/modes.ts); the e2e
// tests open them in the mock build, which is never bundled into the app or the demo.

import { isPo } from '../domain/po';
import type { Exam } from '../domain/types';

export const LATER = 'Komt in een volgende versie';

/**
 * Why there is no rapport yet for a toets with one of the new choices; null for any other. The
 * rapport of 1.5 would show its niveaus and cijfers wrong; M6.5 makes it and takes this out.
 */
export const rapportLater = (
  exam: Pick<Exam, 'kind' | 'norm' | 'taxonomie'> | undefined,
): string | null =>
  exam && !isPo(exam) && (exam.norm || exam.taxonomie)
    ? `Het rapport voor een toets met ${exam.norm?.apart ? 'twee cijfers' : exam.norm ? 'deze cijferbepaling' : 'deze taxonomie'} komt in een volgende versie.`
    : null;

export const keuzesOpen = (): boolean =>
  __MAATWERK_BEOORDELING__ ||
  (__MAATWERK_MOCK__ && !__MAATWERK_DEMO__ && '__beoordelingOpen' in window);
