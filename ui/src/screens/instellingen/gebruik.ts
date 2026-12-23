// SPDX-License-Identifier: AGPL-3.0-or-later

// What the pages Vakken, Secties and Combinatievakken / -groepen read over every school year. One
// unreadable file must not close a page: then it shows a bar with the reason, and what needs the
// answer is off (review M3.3 M2).

import { userMessage } from '../../bridge/errors';
import { h } from '../../utils/dom';

/** Why removing is off while the usage is unknown. */
export const GEBRUIK_ONBEKEND = 'Maatwerk kan nu niet nagaan of dit in gebruik is.';

/** The answer, or null with the bar that says why there is none. */
export async function readAll<T>(
  read: Promise<T>,
  id: string,
  gevolg: string,
): Promise<{ value: T | null; notice: HTMLElement[] }> {
  try {
    return { value: await read, notice: [] };
  } catch (e) {
    const notice = h(
      'div',
      { class: 'inst-notice', role: 'status', id },
      h('span', {}, `${gevolg} ${userMessage(e)}`),
    );
    return { value: null, notice: [notice] };
  }
}
