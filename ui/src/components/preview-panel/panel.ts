// SPDX-License-Identifier: AGPL-3.0-or-later

// The preview panel of a card screen (design spec 4.17, board 58, PLAN-2 decision 47; shared by
// Opdrachten and Rubrics since step 51, decision 129): a click on a card moves the cards into
// two columns on the left half (left, top and width animate, 350 ms ease-out) and slides a panel
// in on the right half with the rendered pages. The panel stays in view while the list scrolls;
// another card switches it in place; the same card, ✕ or Escape closes it. Its top bar has icon
// buttons with a tooltip (backlog "Preview top bar icons", user 2026-12-06).
//
// Closed, the cards are an ordinary CSS grid. Opening pins every card at its current place
// (absolute), then moves it to its slot; closing moves them back and returns to the grid.
// Rendering is on demand, cached per item until it changes (its `_meta.rev`, or `forget`), with a
// page-sized placeholder meanwhile.

import { setFiltersFolded } from '../../shell/filter-bar';
import { modalOpen } from '../../shell/modals';
import { esc } from '../dialog';
import { skelRegion } from '../skeleton';
import { cardSlots, gridHeight, pageInView } from './layout';
import { PreviewDrawer, previewBerichtenButtonHtml, type PreviewThread } from './berichten';

export interface PreviewItem {
  id: string;
  naam?: string;
  _meta?: unknown;
}

/** An icon button in the panel's top bar. */
export interface PreviewButton {
  action: string;
  icon: string;
  /** The tooltip and `aria-label`. */
  label: string;
  /** Hidden for a read-only session (`data-write`). */
  write?: boolean;
}

/** What a screen tells the panel. */
export interface PreviewConfig<T extends PreviewItem> {
  /** The screen's name: `#screen-<screen>`. */
  screen: string;
  /** The list element (`#<listId>`): the cards' `.igrid` and the panel are its children. */
  listId: string;
  /** The panel's id (the cards' titles have `aria-controls` to it). */
  panelId: string;
  /** The card's data attribute holding the item id, e.g. `data-opd-card`. */
  cardAttr: string;
  /** "de opdracht": the panel's region label "Voorbeeld van de opdracht: <naam>". */
  noun: string;
  /** The footer's right-hand text. */
  foot: string;
  item(id: string): T | undefined;
  /** The meta line under the name (the page count is added). */
  meta(item: T): string;
  /** The pages as SVG documents. */
  render(item: T): Promise<string[]>;
  /** The top bar's buttons before Berichten and ✕. */
  buttons(item: T): PreviewButton[];
  run(action: string, item: T): void;
  /** The item's thread; null: no Berichten button. */
  thread(item: T): PreviewThread | null;
}

interface Rendered {
  rev: unknown;
  urls?: string[];
  error?: string;
}

const MOVE_MS = 350;
/** Rendered items kept (their pages as blob URLs), the least recently shown dropped first. */
const CACHE_MAX = 8;

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

function revOf(o: PreviewItem | undefined): unknown {
  return (o?._meta as { rev?: unknown } | undefined)?.rev ?? null;
}

function pagesLabel(n: number | null): string {
  if (n === null) return '';
  return ` · ${n} ${n === 1 ? 'pagina' : "pagina's"}`;
}

const CLOSE_ICON =
  '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

/** The button of the top bar: an icon with the label as tooltip and accessible name. */
export function previewButtonHtml(b: PreviewButton): string {
  return `<button type="button" class="btn btn--icon pv-btn" data-preview="${esc(b.action)}" title="${esc(b.label)}" aria-label="${esc(b.label)}"${b.write ? ' data-write' : ''}>${b.icon}</button>`;
}

/** The panel of one screen. One may be open at a time per screen. */
export class PreviewPanel<T extends PreviewItem> {
  private readonly cache = new Map<string, Rendered>();
  private readonly pending = new Map<string, Promise<Rendered>>();
  /** Bumped when an item's pages are forgotten: a render started before must not be cached. */
  private readonly generation = new Map<string, number>();
  private selected: string | null = null;
  private resizeObs: ResizeObserver | null = null;
  private closeTimer: ReturnType<typeof setTimeout> | undefined;
  /** This panel's own Berichten drawer (review 51 M1). */
  private readonly drawer = new PreviewDrawer();
  private readonly onKey = (e: KeyboardEvent) => this.key(e);
  private readonly fit = () => this.fitPanel();

  constructor(private readonly cfg: PreviewConfig<T>) {}

  /** The id whose preview is open, or null. */
  open(): string | null {
    return this.selected;
  }

  private drop(id: string): void {
    this.cache.get(id)?.urls?.forEach((u) => URL.revokeObjectURL(u));
    this.cache.delete(id);
  }

  private forgetOne(id: string): void {
    this.drop(id);
    this.pending.delete(id);
    this.generation.set(id, (this.generation.get(id) ?? 0) + 1);
  }

  /**
   * Forgets rendered pages (one item, or all). The editor calls it when it closes: it saves
   * `opdracht.typ` without changing the opdracht's `_meta.rev` (review 34 M1).
   */
  forget(id?: string): void {
    if (id) this.forgetOne(id);
    else new Set([...this.cache.keys(), ...this.pending.keys()]).forEach((x) => this.forgetOne(x));
    // A preview left open behind the editor shows the new pages.
    if (this.selected && (!id || id === this.selected) && this.panel()) {
      const o = this.cfg.item(this.selected);
      if (o) this.show(o);
    }
  }

  private async render(o: T): Promise<Rendered> {
    const rev = revOf(o);
    const hit = this.cache.get(o.id);
    if (hit && hit.rev === rev) {
      this.cache.delete(o.id); // most recently shown last
      this.cache.set(o.id, hit);
      return hit;
    }
    const running = this.pending.get(o.id);
    if (running) return running;
    const gen = this.generation.get(o.id) ?? 0;
    const job = (async (): Promise<Rendered> => {
      let out: Rendered;
      try {
        const pages = await this.cfg.render(o);
        out = {
          rev,
          urls: pages.map((svg) => URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml' }))),
        };
      } catch (e) {
        out = { rev, error: (e as Error).message ?? String(e) };
      }
      // Forgotten while rendering (the editor saved): show it this once, keep nothing.
      if ((this.generation.get(o.id) ?? 0) !== gen) return out;
      this.drop(o.id);
      this.cache.set(o.id, out);
      while (this.cache.size > CACHE_MAX) this.drop(this.cache.keys().next().value!);
      return out;
    })();
    this.pending.set(o.id, job);
    try {
      return await job;
    } finally {
      if (this.pending.get(o.id) === job) this.pending.delete(o.id);
    }
  }

  /** The list and the panel (review 34 m2: the cards are drawn into `.igrid`, the panel beside it). */
  private view(): HTMLElement | null {
    return document.getElementById(this.cfg.listId);
  }

  private screenEl(): HTMLElement | null {
    return document.getElementById(`screen-${this.cfg.screen}`);
  }

  private grid(): HTMLElement | null {
    return this.view()?.querySelector<HTMLElement>('.igrid') ?? null;
  }

  private cards(): HTMLElement[] {
    return [...(this.grid()?.querySelectorAll<HTMLElement>(`[${this.cfg.cardAttr}]`) ?? [])];
  }

  private cardId(c: HTMLElement): string | null {
    return c.getAttribute(this.cfg.cardAttr);
  }

  /** The panel sits under the sticky screen head and fills the window below it. */
  private fitPanel(): void {
    const v = this.view();
    const head = this.screenEl()?.querySelector<HTMLElement>('.screen-head');
    if (!v) return;
    const top = (head?.getBoundingClientRect().bottom ?? 120) + 16;
    v.style.setProperty('--opd-sticky-top', `${Math.round(top)}px`);
    v.style.setProperty(
      '--opd-preview-h',
      `${Math.max(360, Math.round(window.innerHeight - top - 16))}px`,
    );
  }

  /** Puts every card in its slot (open: two columns; closed: three, as the grid). */
  private place(open: boolean): void {
    const g = this.grid();
    // Not laid out (the screen is hidden): no slots of width 0; the next render places them (34 n3).
    if (!g || !g.clientWidth) return;
    const list = this.cards();
    // Closed: as many columns as the CSS grid has without the pinning (filter-sidebar.css).
    const narrow =
      this.screenEl()?.dataset.filters === 'sidebar' &&
      window.matchMedia?.('(max-width: 1319.98px)').matches;
    const closedCols = narrow ? 2 : 3;
    const slots = cardSlots(list.length, g.clientWidth, open, closedCols);
    if (open) this.fitPanel();
    g.style.height = `${gridHeight(list.length, open, closedCols)}px`;
    list.forEach((c, i) => {
      const s = slots[i]!;
      c.style.left = `${s.x}px`;
      c.style.top = `${s.y}px`;
      c.style.width = `${s.w}px`;
    });
  }

  /** Pins the cards where the grid has them now, so the move to the slots can animate. */
  private pin(): void {
    const g = this.grid();
    if (!g || g.classList.contains('igrid--placed')) return;
    const base = g.getBoundingClientRect();
    const rects = this.cards().map((c) => c.getBoundingClientRect());
    g.style.height = `${base.height}px`;
    g.classList.add('igrid--placed');
    this.cards().forEach((c, i) => {
      const r = rects[i]!;
      c.style.left = `${r.left - base.left}px`;
      c.style.top = `${r.top - base.top}px`;
      c.style.width = `${r.width}px`;
    });
    void g.offsetHeight; // the start positions must be laid out before the move
  }

  private unpin(): void {
    const g = this.grid();
    if (!g) return;
    g.classList.remove('igrid--placed');
    g.style.height = '';
    this.cards().forEach((c) => {
      c.style.left = '';
      c.style.top = '';
      c.style.width = '';
    });
  }

  private panel(): HTMLElement | null {
    return this.view()?.querySelector<HTMLElement>('.opd-preview') ?? null;
  }

  private headMeta(o: T, n: number | null): string {
    return this.cfg.meta(o).concat(pagesLabel(n));
  }

  private panelHtml(o: T): string {
    return `
    <div class="opd-preview-panel" role="region" aria-label="Voorbeeld van ${esc(this.cfg.noun)}: ${esc(o.naam ?? '')}">
      <div class="opd-preview-head">
        <div class="opd-preview-titles">
          <span class="opd-preview-name">${esc(o.naam ?? '')}</span>
          <span class="opd-preview-meta">${esc(this.headMeta(o, null))}</span>
        </div>
        <div class="pv-actions">
          ${this.cfg.buttons(o).map(previewButtonHtml).join('')}
          ${this.cfg.thread(o) ? previewBerichtenButtonHtml() : ''}
          <button type="button" class="btn btn--icon opd-preview-close" data-preview="close" title="Voorbeeld sluiten" aria-label="Voorbeeld sluiten">${CLOSE_ICON}</button>
        </div>
      </div>
      <div class="opd-preview-body">${skelRegion('<span class="skel opd-page opd-page--skel"></span>', 'Voorbeeld laden…')}</div>
      <div class="opd-preview-foot"><span class="opd-preview-page"></span><span class="icard-spacer"></span><span>${esc(this.cfg.foot)}</span></div>
    </div>`;
  }

  private updatePageLabel(p: HTMLElement): void {
    const body = p.querySelector<HTMLElement>('.opd-preview-body')!;
    const pages = [...body.querySelectorAll<HTMLElement>('.opd-page')];
    const label = p.querySelector<HTMLElement>('.opd-preview-page')!;
    if (!pages.length || pages[0]!.classList.contains('opd-page--skel')) {
      label.textContent = '';
      return;
    }
    const i = pageInView(
      pages.map((pg) => pg.offsetTop - body.offsetTop),
      body.scrollTop,
      body.clientHeight,
    );
    label.textContent = `Pagina ${i + 1} van ${pages.length}`;
  }

  private async fill(o: T): Promise<void> {
    const out = await this.render(o);
    const p = this.panel();
    if (!p || this.selected !== o.id || p.dataset.for !== o.id) return; // switched or closed meanwhile
    const body = p.querySelector<HTMLElement>('.opd-preview-body')!;
    if (out.error) {
      body.innerHTML = `<div class="opd-preview-error" role="alert"><strong>Het voorbeeld kon niet worden gemaakt.</strong><pre>${esc(out.error)}</pre></div>`;
      return;
    }
    const urls = out.urls ?? [];
    body.innerHTML = urls
      .map(
        (u, i) =>
          `<img class="opd-page" src="${esc(u)}" alt="${esc(`Pagina ${i + 1} van ${urls.length}`)}">`,
      )
      .join('');
    p.querySelector('.opd-preview-meta')!.textContent = this.headMeta(o, urls.length);
    body.scrollTop = 0;
    this.updatePageLabel(p);
  }

  /** Shows the item in the panel (a new panel, or switched in place). */
  private show(o: T): void {
    const v = this.view()!;
    let p = this.panel();
    if (!p) {
      p = document.createElement('aside');
      p.className = 'opd-preview';
      p.id = this.cfg.panelId;
      v.append(p);
      this.wirePanel(p);
    }
    p.dataset.for = o.id;
    this.drawer.close();
    p.innerHTML = this.panelHtml(o);
    this.drawer.wire(p, this.cfg.thread(o));
    const panel = p;
    p.querySelector('.opd-preview-body')!.addEventListener(
      'scroll',
      () => this.updatePageLabel(panel),
      { passive: true },
    );
    void this.fill(o);
  }

  private wirePanel(p: HTMLElement): void {
    p.addEventListener('click', (ev) => {
      const btn = (ev.target as Element).closest<HTMLElement>('[data-preview]');
      const id = p.dataset.for;
      if (!btn || !id) return;
      const action = btn.dataset.preview!;
      if (action === 'close') {
        this.close();
        this.focusTitle(id);
        return;
      }
      if (action === 'berichten') return; // wired by berichten.ts
      const o = this.cfg.item(id);
      if (o) this.cfg.run(action, o);
    });
  }

  private markSelected(): void {
    this.cards().forEach((c) => {
      const on = this.cardId(c) === this.selected;
      c.classList.toggle('icard--selected', on);
      c.querySelector('.icard-title')?.setAttribute('aria-expanded', String(on));
    });
  }

  private key(e: KeyboardEvent): void {
    if (e.key !== 'Escape' || !this.selected || e.defaultPrevented) return;
    // A dialog or a menu on top handles its own Escape (the ⋮ menu closes in the capture phase
    // and marks the event); another screen does not see the preview.
    if (modalOpen() || document.querySelector('.exam-menu')) return;
    if (!this.screenEl()?.classList.contains('active')) return;
    e.preventDefault();
    if (this.drawer.escape()) return;
    const id = this.selected;
    this.close();
    this.focusTitle(id);
  }

  /** Gives the card's title the focus back (after ✕ or Escape). */
  private focusTitle(id: string): void {
    this.cards()
      .find((c) => this.cardId(c) === id)
      ?.querySelector<HTMLElement>('.icard-title')
      ?.focus({ preventScroll: true });
  }

  /** Stops following keys and size while the preview is closed. */
  private detach(): void {
    document.removeEventListener('keydown', this.onKey);
    window.removeEventListener('resize', this.fit);
    this.resizeObs?.disconnect();
  }

  /**
   * Opens the preview of `id`, switches to it, or (the same card again) closes it. Opened with
   * the keyboard, the focus moves to the panel's ✕ (review 34 m4: else the buttons are only
   * reached after every remaining card).
   */
  toggle(id: string, byKeyboard = false): void {
    if (this.selected === id) {
      this.close();
      return;
    }
    const o = this.cfg.item(id);
    const v = this.view();
    if (!o || !v) return;
    clearTimeout(this.closeTimer);
    const wasOpen = this.selected !== null;
    this.selected = id;
    if (!wasOpen) {
      // The sidebar folds into "Filters (n)" first, so the cards move from where they now stand.
      setFiltersFolded(this.cfg.screen, true);
      this.pin();
      this.show(o); // the panel is in place, hidden, before the class slides it in
      void v.offsetHeight;
      v.classList.add('opd-view--open');
      document.addEventListener('keydown', this.onKey);
      // The window's height too: the observer below only sees the list's size (34 n4).
      window.addEventListener('resize', this.fit);
      this.resizeObs ??= new ResizeObserver(() => {
        if (this.selected) this.place(true);
      });
      this.resizeObs.observe(v);
    }
    this.place(true);
    this.markSelected();
    if (wasOpen) this.show(o);
    if (byKeyboard)
      this.panel()
        ?.querySelector<HTMLElement>('[data-preview="close"]')
        ?.focus({ preventScroll: true });
  }

  close(): void {
    if (!this.selected) return;
    this.selected = null;
    this.drawer.close();
    this.detach();
    const v = this.view();
    if (!v) return;
    this.markSelected();
    v.classList.remove('opd-view--open');
    setFiltersFolded(this.cfg.screen, false);
    this.place(false);
    const done = () => {
      if (this.selected) return; // reopened meanwhile
      this.panel()?.remove();
      this.unpin();
    };
    clearTimeout(this.closeTimer);
    if (reducedMotion()) done();
    else this.closeTimer = setTimeout(done, MOVE_MS);
  }

  /**
   * After the list was drawn again (a filter, a save, a copy): keep the preview on its item if
   * it is still listed, without animating; otherwise close it.
   */
  restore(): void {
    if (!this.selected) return;
    const v = this.view();
    const still = this.cards().some((c) => this.cardId(c) === this.selected);
    const o = this.cfg.item(this.selected);
    if (!v || !still || !o) {
      const p = this.panel();
      this.selected = null;
      this.detach();
      v?.classList.remove('opd-view--open');
      setFiltersFolded(this.cfg.screen, false);
      p?.remove();
      return;
    }
    const g = this.grid()!;
    g.classList.add('igrid--placed', 'igrid--instant');
    this.place(true);
    void g.offsetHeight;
    g.classList.remove('igrid--instant');
    this.markSelected();
    if (!this.panel()) this.show(o);
    else if (this.cache.get(o.id)?.rev !== revOf(o)) this.show(o);
  }
}
