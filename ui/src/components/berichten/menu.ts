// SPDX-License-Identifier: AGPL-3.0-or-later

// The message menu (step 48b, design 4, board 73): a 440 px dropdown under the message button
// with the threads the user reads, newest first. Filter chips Alles · Ongelezen · Getagd (n);
// a row has the exam badge (README 2.5) or the opdracht icon, the name (bold when unread), the
// time, "<auteur>: <tekst>" on one line, "@ jij" when the user is tagged and the unread pill.
// Student names never show: the core writes them as "&leerling" (the screen may be on the
// digibord). Not modal, like the user menu: Escape, a click outside or Tab out closes it.

import type { ThreadSummary } from '../../bridge/api';
import {
  filterThreads,
  menuRowAria,
  menuTimeLabel,
  pillText,
  totalUnread,
  unreadLine,
  type MenuFilter,
} from '../../domain/berichten';
import { fullName } from '../../domain/ids';
import { authorName } from './people';
import { testBadgeClass } from '../../domain/test-type';
import type { User } from '../../store/types';
import { esc } from '../../utils/html';
import { ICONS } from '../../utils/icons';

export interface BerichtenMenuOptions {
  anchor: HTMLElement;
  rows: readonly ThreadSummary[];
  users: readonly User[];
  me: string;
  /** A row was chosen; the menu is closed by then. */
  onPick(row: ThreadSummary): void;
}

const FILTERS: [MenuFilter, string][] = [
  ['alles', 'Alles'],
  ['ongelezen', 'Ongelezen'],
  ['getagd', 'Getagd'],
];

/** "A. Bakker": the author in a row (short; the menu is narrow). Without an achternaam: the full name. */
export function shortName(u: User): string {
  const initial = u.voornaam?.trim()?.[0];
  if (!u.achternaam?.trim()) return fullName(u);
  return [initial ? `${initial}.` : '', u.tussenvoegsel, u.achternaam].filter(Boolean).join(' ');
}

function badgeHtml(r: ThreadSummary): string {
  if (r.code === null)
    return `<span class="ber-menu__opd">${r.thread.startsWith('rubric_') ? ICONS.rubric : ICONS.opdrachten}</span>`;
  const cls = testBadgeClass({
    type: r.examType,
    kind: r.po ? 'po' : 'toets',
    diagnostic: r.diagnostic,
  });
  return `<span class="${cls}">${esc(r.code || (r.po ? 'PO' : 'T'))}</span>`;
}

let open: { el: HTMLElement; close: (focusAnchor: boolean) => void } | null = null;

export function isBerichtenMenuOpen(): boolean {
  return open !== null;
}

export function closeBerichtenMenu(focusAnchor = false): void {
  open?.close(focusAnchor);
}

/** Opens the menu, or closes it when it is open. */
export function toggleBerichtenMenu(o: BerichtenMenuOptions): void {
  if (open) {
    closeBerichtenMenu(true);
    return;
  }
  const users = new Map(o.users.map((u) => [u.id, u]));
  const byName = (id: string | null): string | null => {
    if (!id) return null;
    if (id === o.me) return 'Jij';
    const u = users.get(id);
    return u ? authorName(u, shortName) || 'Onbekende collega' : 'Onbekende collega';
  };
  const nTagged = o.rows.filter((r) => r.taggedEver).length;
  const total = totalUnread(o.rows);
  let filter: MenuFilter = 'alles';

  const el = document.createElement('div');
  el.id = 'ber-menu';
  el.className = 'ber-menu';
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', 'Berichten');

  const rowHtml = (r: ThreadSummary, i: number): string => {
    const time = menuTimeLabel(r.newestAt);
    const by = byName(r.previewAuthor);
    const unread = r.unread > 0 ? ' ber-menu__row--unread' : '';
    const aria = menuRowAria({
      code: r.code,
      thread: r.thread,
      title: r.title,
      unread: r.unread,
      tagged: r.taggedEver ? 1 : 0,
      by,
      time,
    });
    return `<button type="button" class="ber-menu__row${unread}" data-row="${i}" aria-label="${esc(aria)}">
      <span class="ber-menu__badge" aria-hidden="true">${badgeHtml(r)}</span>
      <span class="ber-menu__main" aria-hidden="true">
        <span class="ber-menu__top"><span class="ber-menu__name">${esc(r.title || 'Zonder naam')}</span>
          <span class="ber-menu__time">${esc(time)}</span></span>
        <span class="ber-menu__bottom"><span class="ber-menu__line">${
          by ? `<b>${esc(by)}:</b> ` : ''
        }${esc(r.preview ?? 'Bericht verwijderd')}</span>${
          r.taggedEver ? '<span class="ber-menu__tagged" title="Je bent getagd">@ jij</span>' : ''
        }${
          r.unread > 0
            ? `<span class="ber-pill ber-menu__pill" title="${r.unread} ongelezen">${pillText(r.unread)}</span>`
            : ''
        }</span>
      </span>
    </button>`;
  };

  const shown = () => filterThreads(o.rows, filter);

  const render = () => {
    const rows = shown();
    const head = `<div class="ber-menu__head">
        <h2 class="ber-menu__title">Berichten</h2>
        <span class="ber-menu__count">${esc(unreadLine(total))}</span>
      </div>`;
    if (!o.rows.length) {
      el.innerHTML = `${head}<div class="ber-menu__sep"></div>
        <div class="ber-menu__empty">${ICONS.message}<b>Nog geen berichten</b>
          <span>Berichten bij toetsen, PO's en opdrachten verschijnen hier. Open een toets of
          opdracht en kies Berichten om er een te plaatsen.</span></div>`;
      return;
    }
    const chips = FILTERS.map(([f, label]) => {
      const text = f === 'getagd' ? `${label} (${nTagged})` : label;
      return `<button type="button" role="tab" class="ber-menu__chip" data-filter="${f}"
        aria-controls="ber-menu-panel"
        aria-selected="${f === filter}" tabindex="${f === filter ? 0 : -1}">${esc(text)}</button>`;
    }).join('');
    // A list of rows, each a listitem holding its button (review 48 n4).
    const list = rows.length
      ? `<div role="list">${rows
          .map((r) => `<div role="listitem">${rowHtml(r, o.rows.indexOf(r))}</div>`)
          .join('')}</div>`
      : `<p class="ber-menu__none">${
          filter === 'getagd' ? 'Je bent nergens getagd.' : 'Geen ongelezen berichten.'
        }</p>`;
    el.innerHTML = `${head}
      <div class="ber-menu__chips" role="tablist" aria-label="Filter">${chips}</div>
      <div class="ber-menu__sep"></div>
      <div class="ber-menu__list" id="ber-menu-panel" role="tabpanel" aria-label="Gesprekken">${list}</div>
      <div class="ber-menu__foot">${ICONS.lock}Getagde leerlingen staan hier als &amp;leerling.</div>`;
  };
  render();

  const rowButtons = () => [...el.querySelectorAll<HTMLElement>('.ber-menu__row')];

  const close = (focusAnchor: boolean) => {
    if (!open || open.el !== el) return;
    open = null;
    document.removeEventListener('pointerdown', onOutside, true);
    document.removeEventListener('keydown', onKey, true);
    el.remove();
    o.anchor.setAttribute('aria-expanded', 'false');
    o.anchor.classList.remove('is-pressed');
    if (focusAnchor) o.anchor.focus();
  };
  const onOutside = (e: PointerEvent) => {
    const t = e.target as Node;
    if (!el.contains(t) && !o.anchor.contains(t)) close(false);
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      if (document.querySelector('.dlg-backdrop')) {
        close(false);
        return;
      }
      e.preventDefault();
      e.stopPropagation();
      close(true);
      return;
    }
    const active = document.activeElement as HTMLElement | null;
    if (!active || !el.contains(active)) return;
    // Arrow keys move through the rows (design 4), and between the filter chips.
    if (active.classList.contains('ber-menu__chip') && /^Arrow(Left|Right)$/.test(e.key)) {
      const chips = [...el.querySelectorAll<HTMLElement>('.ber-menu__chip')];
      const i = chips.indexOf(active) + (e.key === 'ArrowRight' ? 1 : -1);
      chips[(i + chips.length) % chips.length]?.click();
      e.preventDefault();
      return;
    }
    if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
    const rows = rowButtons();
    if (!rows.length) return;
    const i = rows.indexOf(active);
    const next =
      i < 0
        ? e.key === 'ArrowDown'
          ? 0
          : rows.length - 1
        : Math.min(rows.length - 1, Math.max(0, i + (e.key === 'ArrowDown' ? 1 : -1)));
    rows[next]!.focus();
    e.preventDefault();
  };
  el.addEventListener('focusout', (e) => {
    const next = e.relatedTarget as Node | null;
    if (next && !el.contains(next) && !o.anchor.contains(next)) close(false);
  });
  el.addEventListener('click', (e) => {
    const chip = (e.target as HTMLElement).closest<HTMLElement>('[data-filter]');
    if (chip) {
      filter = chip.dataset.filter as MenuFilter;
      render();
      el.querySelector<HTMLElement>(`[data-filter="${filter}"]`)?.focus();
      return;
    }
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-row]');
    if (!row) return;
    const picked = o.rows[Number(row.dataset.row)];
    close(false);
    if (picked) o.onPick(picked);
  });

  document.body.append(el);
  open = { el, close };
  o.anchor.setAttribute('aria-expanded', 'true');
  o.anchor.classList.add('is-pressed');
  document.addEventListener('pointerdown', onOutside, true);
  document.addEventListener('keydown', onKey, true);
  (rowButtons()[0] ?? el.querySelector<HTMLElement>('.ber-menu__chip'))?.focus();
}
