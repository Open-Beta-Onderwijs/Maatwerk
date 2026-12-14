// SPDX-License-Identifier: AGPL-3.0-or-later

// A small context menu at a point, with the look of the exam card menus (the Cijfer cell's
// "Berekend cijfer herstellen"). Keyboard (review 1.0 n45): the first item has the focus, the
// arrow keys, Home and End move it, Escape and Tab close the menu and give the focus back.

import { esc } from '../../utils/html';
import { onModalCleanup } from '../../shell/modals';

export interface CellMenuItem {
  icon: string;
  label: string;
  run: () => unknown;
}

export function showCellMenu(x: number, y: number, items: CellMenuItem[]): void {
  const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  const menu = document.createElement('div');
  menu.className = 'exam-menu';
  menu.setAttribute('role', 'menu');
  menu.innerHTML = items
    .map(
      (it, i) =>
        `<button type="button" class="exam-menu-item" role="menuitem" tabindex="-1" data-idx="${i}"><span class="exam-menu-icon">${esc(it.icon)}</span><span>${esc(it.label)}</span></button>`,
    )
    .join('');
  document.body.appendChild(menu);
  menu.style.left = `${Math.max(8, Math.min(x, window.innerWidth - menu.offsetWidth - 8))}px`;
  menu.style.top = `${Math.max(8, Math.min(y, window.innerHeight - menu.offsetHeight - 8))}px`;

  let open = true;
  const close = () => {
    if (!open) return;
    open = false;
    const hadFocus = menu.contains(document.activeElement);
    menu.remove();
    if (hadFocus && opener?.isConnected) opener.focus({ preventScroll: true });
    document.removeEventListener('mousedown', onDocDown, true);
    document.removeEventListener('keydown', onKey, true);
    window.removeEventListener('scroll', close, true);
    window.removeEventListener('resize', close);
  };
  const onDocDown = (e: MouseEvent) => {
    if (!menu.contains(e.target as Node)) close();
  };
  const buttons = [...menu.querySelectorAll<HTMLElement>('.exam-menu-item')];
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      e.preventDefault(); // handled: the score modal stays open
      e.stopPropagation();
      close();
      return;
    }
    if (e.key === 'Tab') {
      e.preventDefault();
      close();
      return;
    }
    if (!/^(ArrowDown|ArrowUp|Home|End)$/.test(e.key) || !buttons.length) return;
    // Handled here: the grid below must not move its cell.
    e.preventDefault();
    e.stopPropagation();
    const i = buttons.indexOf(document.activeElement as HTMLElement);
    const last = buttons.length - 1;
    const next =
      e.key === 'Home'
        ? 0
        : e.key === 'End'
          ? last
          : e.key === 'ArrowDown'
            ? (i + 1) % buttons.length
            : i <= 0
              ? last
              : i - 1;
    buttons[next]?.focus();
  };
  menu.addEventListener('click', (e) => {
    const el = (e.target as Element).closest<HTMLElement>('.exam-menu-item');
    if (!el) return;
    close();
    void items[Number(el.dataset.idx)]?.run();
  });
  document.addEventListener('mousedown', onDocDown, true);
  document.addEventListener('keydown', onKey, true);
  window.addEventListener('scroll', close, true);
  window.addEventListener('resize', close);
  onModalCleanup(close);
  buttons[0]?.focus({ preventScroll: true });
}
