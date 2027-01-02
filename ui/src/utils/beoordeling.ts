// SPDX-License-Identifier: AGPL-3.0-or-later

// What does not work yet with the new choices of 1.6: the taxonomieën besides RTTI, the
// cijferbepalingen besides the N-term, and two marks. They are open since the end of M6.4 (M6 decision 66).

import { isPo } from '../domain/po';
import type { Exam } from '../domain/types';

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
