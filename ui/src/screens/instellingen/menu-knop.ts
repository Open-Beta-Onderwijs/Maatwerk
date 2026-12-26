// SPDX-License-Identifier: AGPL-3.0-or-later

// The ⋮ button of Eindtermen and Doorlopende leerlijn, and the arrows in its menu.

import {
  closeCardMenu,
  isCardMenuOpen,
  showCardMenu,
  type MenuItem,
} from '../../components/card-menu';
import { h } from '../../utils/dom';
import { ICONS } from '../../utils/icons';

export type { MenuItem };

/** The button of a ⋮ menu. */
export function menuKnop(
  naam: string,
  f: string,
  items: () => MenuItem[],
  cls = '',
): HTMLButtonElement {
  const b = h('button', {
    type: 'button',
    class: `et-menu${cls}`,
    'aria-label': `Menu van ${naam}`,
    'aria-haspopup': 'menu',
    'aria-expanded': 'false',
    'data-f': f,
  });
  b.innerHTML = ICONS.dots;
  b.addEventListener('click', () => {
    if (isCardMenuOpen(b)) closeCardMenu();
    else void showCardMenu(b, items());
  });
  return b;
}

const pijl = (x: string): string => `<span aria-hidden="true">${x}</span>`;
export const PIJL = { op: pijl('↑'), neer: pijl('↓'), links: pijl('←'), rechts: pijl('→') };
