// SPDX-License-Identifier: AGPL-3.0-or-later

// The one dialog component (R-02, design spec 3.3): every modal, confirm and
// alert opens through openDialog().
//
// - Fixed top (64 px), horizontally centred, never vertically centred. Max
//   height calc(100vh - 96px); `fixedHeight` pins it there so tabs or lazy
//   content never change the size (V-08, V-09).
// - Sticky header (title, badge, subtitle, close button, tabs); only the body
//   scrolls; optional footer with the button rule (right-aligned, primary
//   last, a navigational action left) (V-10).
// - Dialogs stack: each has its own backdrop, close guard, cleanup list and
//   onClose. Escape, the close button and a click that starts and ends on the
//   backdrop ask the top dialog to close; its guard may refuse (U14, U15).
// - Cleanup on close: registered functions, then every CustomSelect inside
//   (U12).

import { CustomSelect } from '../custom-select';
import { esc } from '../utils/html';
import { setBusy } from './button';

export type DialogSize = 'sm' | 'md' | 'form' | 'lg' | 'xl' | 'full';

export interface DialogTab {
  id: string;
  label: string;
  disabled?: boolean;
  /** Tooltip (e.g. why the tab is disabled). */
  title?: string;
}

export interface DialogButton {
  label: string;
  /** primary (one per footer), secondary (default), text, danger. */
  variant?: 'primary' | 'secondary' | 'text' | 'danger';
  /** Navigational actions go left; everything else right, in the given order. */
  align?: 'start' | 'end';
  /** Data attribute value for tests and lookups: `data-action="<id>"`. */
  id?: string;
  /**
   * Click handler. Returning a promise shows the busy state until it settles.
   * `'close'` closes the dialog unguarded (like Annuleren); `'request-close'`
   * goes through the close guard.
   */
  onClick?: ((dialog: Dialog) => unknown) | 'close' | 'request-close';
}

export interface CloseGuardText {
  message: string;
  title?: string;
  okLabel?: string;
}

export interface DialogOptions {
  title?: string;
  /** Short text pill after the title (e.g. the school type). */
  badge?: string;
  subtitle?: string;
  /** Subtitle as HTML (e.g. an exam badge before the exam name); the caller escapes every text. */
  subtitleHtml?: string;
  /** HTML before the title block (e.g. an exam badge); the caller escapes every text. */
  leadHtml?: string;
  /** Buttons between the title block and ✕ (board 18); the caller escapes every text. */
  headerActionsHtml?: string;
  /** Extra classes on the dialog element (legacy size classes, area styling). */
  className?: string;
  size?: DialogSize;
  /** Always at the maximum height (tabs, lazy content). */
  fixedHeight?: boolean;
  tabs?: DialogTab[];
  activeTab?: string;
  onTab?: (id: string, dialog: Dialog) => void;
  /** Body content: HTML (the caller escapes every text in it) or a node. */
  body?: string | Node;
  footer?: DialogButton[];
  /**
   * Footer as button markup (the caller escapes every text in it): the
   * buttons keep their ids and listeners and are arranged by the button rule.
   * Mark a navigational action with `data-align="start"`.
   */
  footerHtml?: string;
  /** Called with the dialog element (header, body and footer) right after opening. */
  onShow?: (root: HTMLElement, dialog: Dialog) => void;
  /** alertdialog for confirms and notices. */
  role?: 'dialog' | 'alertdialog';
  /** false: no close button (confirms). */
  closeButton?: boolean;
  /** false: a backdrop click does nothing. */
  backdropCloses?: boolean;
  /** false: only its own buttons close it (no Escape, backdrop or ✕), e.g. the reload notice. */
  dismissible?: boolean;
  /** Called once after the dialog has closed (also when replaced). */
  onClose?: () => void;
  /** Id for the dialog element. */
  dialogId?: string;
  /** Extra classes on the body (e.g. `dlg-body--tinted`). */
  bodyClass?: string;
  /**
   * A data modal (decision 122, README 3.3): the size class is the minimum and the dialog grows
   * with its content, up to the window minus 32 px a side. It never shrinks while open (a
   * wider tab widens it once); a window resize measures again. A string: the selector of the
   * element in the body that scrolls (Scores invoeren's `#sc-grid-container`), measured instead
   * of the body (step 53b, 12b).
   */
  grow?: boolean | string;
  /**
   * Modals with the same key replace each other instead of stacking (a
   * refresh, a next step). Used by openModal (shell/modals.ts).
   */
  key?: string;
}

const CLOSE_ICON =
  '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';

const DEFAULT_GUARD: Required<CloseGuardText> = {
  message: 'Weet je zeker dat je dit scherm wilt sluiten? Er zijn onopgeslagen wijzigingen.',
  title: 'Onopgeslagen wijzigingen',
  okLabel: 'Sluiten zonder opslaan',
};

let stack: Dialog[] = [];
let seq = 0;

export { esc };

export class Dialog {
  readonly backdrop: HTMLDivElement;
  readonly el: HTMLElement;
  readonly header: HTMLElement | null;
  readonly body: HTMLDivElement;
  readonly footer: HTMLElement;
  /** Changes on every open/close, for async work that must not outlive the dialog. */
  readonly session: number;
  /** The dialog that replaced this one (same key, shell/modals.ts openModal), once it is open. */
  replacedBy: Dialog | null = null;

  private guard: (() => boolean) | null = null;
  private guardText: CloseGuardText | null = null;
  private cleanups: (() => void)[] = [];
  private onCloseCb: (() => void) | null;
  private closed = false;
  private asking = false;
  private prevFocus: Element | null;
  private readonly opts: DialogOptions;

  constructor(opts: DialogOptions) {
    this.opts = opts;
    this.session = ++seq;
    this.onCloseCb = opts.onClose ?? null;
    this.prevFocus = document.activeElement;

    this.backdrop = document.createElement('div');
    this.backdrop.className = 'dlg-backdrop';

    const el = document.createElement('section');
    el.className = ['dlg', `dlg--${opts.size ?? 'md'}`, opts.className ?? '']
      .filter(Boolean)
      .join(' ');
    if (opts.fixedHeight) el.classList.add('dlg--fixed');
    if (opts.dialogId) el.id = opts.dialogId;
    el.setAttribute('role', opts.role ?? 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.tabIndex = -1;
    this.el = el;

    const titleId = `dlg-title-${this.session}`;
    const hasHeader = !!(opts.title || opts.tabs?.length);
    if (hasHeader) {
      const header = document.createElement('header');
      header.className = 'dlg-header';
      header.innerHTML = `
        <div class="dlg-head-row">
          ${opts.leadHtml ?? ''}
          <div class="dlg-head-text">
            <div class="dlg-title-row">
              <h2 class="dlg-title" id="${titleId}">${esc(opts.title)}</h2>
              ${opts.badge ? `<span class="dlg-badge">${esc(opts.badge)}</span>` : ''}
            </div>
            ${
              opts.subtitleHtml || opts.subtitle
                ? `<p class="dlg-subtitle">${opts.subtitleHtml ?? esc(opts.subtitle)}</p>`
                : ''
            }
          </div>
          ${opts.headerActionsHtml ? `<div class="dlg-head-actions">${opts.headerActionsHtml}</div>` : ''}
        </div>
        ${
          opts.tabs?.length
            ? `<nav class="dlg-tabs" role="tablist">${opts.tabs
                .map(
                  (t) =>
                    `<button type="button" role="tab" class="dlg-tab" data-tab="${esc(t.id)}" aria-selected="false"${t.disabled ? ' disabled' : ''}${t.title ? ` title="${esc(t.title)}"` : ''}>${esc(t.label)}</button>`,
                )
                .join('')}</nav>`
            : ''
        }`;
      el.setAttribute('aria-labelledby', titleId);
      el.append(header);
      this.header = header;
    } else {
      this.header = null;
    }

    if (opts.closeButton !== false) {
      const close = document.createElement('button');
      close.type = 'button';
      close.className = 'dlg-close';
      close.setAttribute('aria-label', 'Sluiten');
      close.title = 'Sluiten';
      close.innerHTML = CLOSE_ICON;
      close.addEventListener('click', () => void this.requestClose());
      // Without a header (no title) the button sits in the top-right corner.
      if (this.header) this.header.querySelector('.dlg-head-row')!.append(close);
      else {
        close.classList.add('dlg-close--float');
        el.append(close);
      }
    }

    this.body = document.createElement('div');
    this.body.className = ['dlg-body', opts.bodyClass ?? ''].filter(Boolean).join(' ');
    if (typeof opts.body === 'string') this.body.innerHTML = opts.body;
    else if (opts.body) this.body.append(opts.body);
    el.append(this.body);

    const footer = document.createElement('footer');
    footer.className = 'dlg-footer';
    this.footer = footer;
    el.append(footer);
    if (opts.footer?.length) {
      for (const b of opts.footer) {
        const btn = this.button(b);
        if (b.align === 'start') btn.dataset.align = 'start';
        footer.append(btn);
      }
      arrangeFooter(footer);
    } else {
      this.setFooterHtml(opts.footerHtml ?? '');
    }

    if (opts.tabs?.length) {
      const list = this.header!.querySelector<HTMLElement>('.dlg-tabs')!;
      list.addEventListener('click', (e) => {
        const tab = (e.target as Element).closest<HTMLElement>('[data-tab]');
        if (tab?.dataset.tab) this.selectTab(tab.dataset.tab);
      });
      // Keyboard (WAI-ARIA tabs): arrows move and select, Home/End go to the ends.
      list.addEventListener('keydown', (e) => {
        const tabs = [...list.querySelectorAll<HTMLButtonElement>('[data-tab]:not(:disabled)')];
        const i = tabs.indexOf(document.activeElement as HTMLButtonElement);
        if (i < 0) return;
        const next =
          e.key === 'ArrowRight'
            ? tabs[(i + 1) % tabs.length]
            : e.key === 'ArrowLeft'
              ? tabs[(i - 1 + tabs.length) % tabs.length]
              : e.key === 'Home'
                ? tabs[0]
                : e.key === 'End'
                  ? tabs[tabs.length - 1]
                  : null;
        if (!next) return;
        e.preventDefault();
        next.focus();
        if (next.dataset.tab) this.selectTab(next.dataset.tab);
      });
    }

    // Only a click that also started on the backdrop closes the dialog, so
    // selecting text in a field and releasing the mouse outside doesn't.
    let pressOnBackdrop = false;
    this.backdrop.addEventListener('mousedown', (e) => {
      pressOnBackdrop = e.target === this.backdrop;
    });
    this.backdrop.addEventListener('click', (e) => {
      const hit = e.target === this.backdrop && pressOnBackdrop;
      pressOnBackdrop = false;
      if (hit && opts.backdropCloses !== false) void this.requestClose();
    });
    // [data-close-modal] anywhere in the dialog: unguarded close (Annuleren).
    el.addEventListener('click', (e) => {
      if ((e.target as Element).closest('[data-close-modal]')) this.close();
    });

    // Tab and Shift+Tab stay inside the dialog.
    this.backdrop.addEventListener('keydown', (e) => {
      // A Tab something inside already handled (the score grid moves its selection) stays
      // where it is (review 16 M3).
      if (e.key !== 'Tab' || !this.isTop || e.defaultPrevented) return;
      const focusable = [
        ...this.el.querySelectorAll<HTMLElement>(
          'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])',
        ),
      ].filter(
        // tabIndex -1: inactive dialog tabs, the grid's observatie boxes (not in the Tab order).
        (x) => !(x as HTMLButtonElement).disabled && x.offsetParent !== null && x.tabIndex >= 0,
      );
      if (!focusable.length) {
        e.preventDefault();
        this.el.focus();
        return;
      }
      // The dialog moves focus itself instead of leaving it to the browser: WebKit on macOS
      // skips buttons on Tab (unless Full Keyboard Access is on), so the last button is never
      // focused and focus would leave the dialog from the last field (step 16a).
      e.preventDefault();
      const active = document.activeElement;
      const at = active instanceof HTMLElement ? focusable.indexOf(active) : -1;
      let next: HTMLElement | undefined;
      if (at >= 0) {
        next = focusable[at + (e.shiftKey ? -1 : 1)];
      } else if (active && this.el.contains(active)) {
        // Focus on something the list leaves out (e.g. the dialog itself): the next or
        // previous element in document order.
        const after = (x: HTMLElement) =>
          (active.compareDocumentPosition(x) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0;
        next = e.shiftKey ? focusable.filter((x) => !after(x)).pop() : focusable.find(after);
      }
      (next ?? (e.shiftKey ? focusable[focusable.length - 1]! : focusable[0]!)).focus();
    });

    this.backdrop.append(el);
  }

  private button(b: DialogButton): HTMLButtonElement {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = `btn btn--${b.variant ?? 'secondary'}`;
    btn.textContent = b.label;
    if (b.id) btn.dataset.action = b.id;
    btn.addEventListener('click', async () => {
      if (b.onClick === 'close') return this.close();
      if (b.onClick === 'request-close') return void this.requestClose();
      const r = b.onClick?.(this);
      if (r instanceof Promise) {
        setBusy(btn, true);
        try {
          await r;
        } finally {
          if (btn.isConnected) setBusy(btn, false);
        }
      }
    });
    return btn;
  }

  /**
   * The 3 px accent bar under the header while something is made (decisions 149, 168, 177; as
   * the preview panel): it shows after 150 ms, so a quick render does not flash; the body is
   * `aria-busy`. Reduced motion: the bar stands still.
   */
  setLoading(on: boolean): void {
    if (!this.header) return;
    let bar = this.header.querySelector<HTMLElement>(':scope > .dlg-progress');
    if (!bar) {
      bar = document.createElement('span');
      bar.className = 'dlg-progress';
      bar.setAttribute('aria-hidden', 'true');
      this.header.append(bar);
    }
    this.el.toggleAttribute('data-loading', on);
    this.body.setAttribute('aria-busy', String(on));
    if (!on) this.el.style.removeProperty('--dlg-progress');
  }

  /**
   * The header bar as a determinate bar (Opdrachten genereren, decision 168): `fraction` 0-1
   * fills it from the left; null ends it.
   */
  setProgress(fraction: number | null): void {
    if (fraction === null) {
      this.el.removeAttribute('data-progress');
      this.setLoading(false);
      return;
    }
    this.setLoading(true);
    this.el.setAttribute('data-progress', '');
    this.el.style.setProperty('--dlg-progress', `${Math.max(0, Math.min(1, fraction)) * 100}%`);
  }

  /** Replace the footer buttons (multi-step dialogs); '' hides the footer. */
  setFooterHtml(html: string): void {
    this.footer.innerHTML = html;
    arrangeFooter(this.footer);
  }

  /** Shown in the DOM, on top of the stack. Called by openDialog. */
  mount(): void {
    if (!stack.length) lockPageScroll(true);
    stack.push(this);
    this.backdrop.style.zIndex = String(1000 + stack.length * 10);
    document.body.append(this.backdrop);
    if (this.opts.tabs?.length) {
      this.selectTab(this.opts.activeTab ?? this.opts.tabs[0]!.id);
    }
    // Focus leaves the button that opened the dialog (behind the backdrop), so
    // Enter or a second click cannot open another one (review 14 M2). A field
    // marked autofocus gets it; otherwise the dialog itself.
    const auto = this.el.querySelector<HTMLElement>('[autofocus]');
    (auto ?? this.el).focus({ preventScroll: true });
    if (this.opts.grow) this.growWithContent();
  }

  /** Decision 122: widen to the content (see `DialogOptions.grow`). */
  private growWithContent(): void {
    const el = this.el;
    const body = this.body;
    const selector = typeof this.opts.grow === 'string' ? this.opts.grow : null;
    const scroller = () => (selector && body.querySelector<HTMLElement>(selector)) || body;
    el.classList.add('dlg--grow');
    let frame = 0;
    const fit = () => {
      frame = 0;
      if (!el.isConnected) return;
      // The Berichten panel animates the width (side-panel.ts): measure the width it ends at.
      const running = typeof el.getAnimations === 'function' ? el.getAnimations() : [];
      if (running.length) {
        void Promise.allSettled(running.map((a) => a.finished)).then(later);
        return;
      }
      // What the scrolling part hides sideways, added to the dialog's width (12b: the body alone
      // missed a grid that scrolls in an element of its own).
      const sc = scroller();
      const hidden = sc.scrollWidth - sc.clientWidth;
      const max = window.innerWidth - 64;
      if (hidden > 1 && el.offsetWidth < max)
        el.style.width = `${Math.min(el.offsetWidth + hidden, max)}px`;
    };
    const later = () => {
      if (!frame) frame = requestAnimationFrame(fit);
    };
    // Content that changes size without a DOM change (a font that loads, a column that widens)
    // is caught by its size; a DOM change re-observes the scroller's children.
    const ro = new ResizeObserver(later);
    const watch = () => {
      ro.disconnect();
      const sc = scroller();
      ro.observe(sc);
      for (const child of sc.children) ro.observe(child);
    };
    const mo = new MutationObserver(() => {
      watch();
      later();
    });
    mo.observe(body, { childList: true, subtree: true });
    watch();
    const onResize = () => {
      el.style.width = '';
      later();
    };
    window.addEventListener('resize', onResize);
    this.onCleanup(() => {
      mo.disconnect();
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      if (frame) cancelAnimationFrame(frame);
    });
    later();
  }

  get key(): string | undefined {
    return this.opts.key;
  }

  get isOpen(): boolean {
    return !this.closed;
  }

  get isTop(): boolean {
    return stack[stack.length - 1] === this;
  }

  /** Activate a tab: underline, aria-selected, then onTab (unless `notify` is false). */
  selectTab(id: string, notify = true): void {
    this.header?.querySelectorAll<HTMLElement>('[data-tab]').forEach((t) => {
      const on = t.dataset.tab === id;
      t.classList.toggle('dlg-tab--active', on);
      t.setAttribute('aria-selected', String(on));
      t.tabIndex = on ? 0 : -1;
    });
    this.el.dataset.tab = id;
    if (notify) this.opts.onTab?.(id, this);
  }

  get activeTab(): string | undefined {
    return this.el.dataset.tab;
  }

  /** While isDirty() is true, closing with ✕, Escape or the backdrop asks first. */
  setGuard(isDirty: (() => boolean) | null, text: CloseGuardText | null = null): void {
    this.guard = isDirty;
    this.guardText = text;
  }

  /** True while the dialog is open and its close guard says it holds unsaved input. */
  get isDirty(): boolean {
    if (this.closed || !this.guard) return false;
    try {
      return this.guard();
    } catch (e) {
      // A broken predicate must not hide the input: count it as unsaved.
      console.error(e);
      return true;
    }
  }

  /** Run fn when this dialog closes (also when it is replaced). */
  onCleanup(fn: () => void): void {
    if (this.closed) fn();
    else this.cleanups.push(fn);
  }

  /** Close with the guard. Resolves true when the dialog closed. */
  async requestClose(): Promise<boolean> {
    if (this.closed || this.asking) return false;
    if (this.opts.dismissible === false) return false;
    if (!this.isTop) return false;
    if (this.guard?.()) {
      const t = { ...DEFAULT_GUARD, ...(this.guardText ?? {}) };
      this.asking = true;
      let ok: boolean;
      try {
        ok = await confirmDialog(t.message, { title: t.title, okLabel: t.okLabel, danger: true });
      } finally {
        this.asking = false;
      }
      if (!ok || this.closed) return false;
    }
    this.close();
    return true;
  }

  /** Close without the guard (after saving, Annuleren). */
  close(): void {
    if (this.closed) return;
    this.closed = true;
    stack = stack.filter((d) => d !== this);
    if (!stack.length) lockPageScroll(false);
    for (const fn of this.cleanups.splice(0)) {
      try {
        fn();
      } catch (e) {
        console.error(e);
      }
    }
    this.el.querySelectorAll('.csel').forEach((host) => CustomSelect.of(host)?.destroy());
    this.backdrop.remove();
    const top = stack[stack.length - 1];
    const focus = this.prevFocus as HTMLElement | null;
    if (focus?.isConnected && (!top || top.el.contains(focus))) focus.focus();
    else top?.el.focus();
    const cb = this.onCloseCb;
    this.onCloseCb = null;
    cb?.();
  }
}

/**
 * While a dialog is open the page behind it does not scroll, also not by the wheel over the
 * backdrop (step 39, user): only the dialog's own body scrolls. `#scroller` stops; its stable
 * gutter keeps the room (the fallback pads by the measured bar), so nothing shifts sideways.
 */
function lockPageScroll(on: boolean): void {
  const root = document.documentElement;
  if (on) {
    // The scroll area under the top bar (step 53b). Its stable gutter keeps the room under
    // overflow: hidden; the fallback pads by the bar measured before the lock.
    const area = document.getElementById('scroller') ?? root;
    const bar = Math.max(0, area.offsetWidth - area.clientWidth);
    root.style.setProperty('--dlg-scrollbar-w', `${bar}px`);
    root.classList.add('dlg-open');
  } else {
    root.classList.remove('dlg-open');
    root.style.removeProperty('--dlg-scrollbar-w');
  }
}

/**
 * The button rule (spec 3.1): navigational actions (`data-align="start"`)
 * left; the rest right-aligned with the primary action last. An empty footer
 * is hidden.
 */
function arrangeFooter(footer: HTMLElement): void {
  const btns = [...footer.querySelectorAll<HTMLElement>(':scope > button, :scope > a')];
  footer.querySelectorAll(':scope > .dlg-footer-spacer').forEach((x) => x.remove());
  // Anything marked start goes left (a checkbox label too: Opdrachten genereren, board 107).
  const start = [...footer.children].filter(
    (c): c is HTMLElement => (c as HTMLElement).dataset?.align === 'start',
  );
  const end = btns.filter((b) => b.dataset.align !== 'start');
  end.sort(
    (a, b) =>
      Number(a.classList.contains('btn--primary')) - Number(b.classList.contains('btn--primary')),
  );
  const spacer = document.createElement('span');
  spacer.className = 'dlg-footer-spacer';
  // Other children (a hint, a status text) stay between the groups.
  const rest = [...footer.children].filter(
    (c) => !btns.includes(c as HTMLElement) && !start.includes(c as HTMLElement),
  );
  footer.replaceChildren(...start, spacer, ...rest, ...end);
  footer.hidden = btns.length === 0 && rest.length === 0 && start.length === 0;
}

export function openDialog(opts: DialogOptions): Dialog {
  const d = new Dialog(opts);
  d.mount();
  opts.onShow?.(d.el, d);
  return d;
}

/**
 * True when an open dialog holds unsaved input (its close guard says so): the window close and
 * the logout ask first (services/quit-guard.ts, review 1.0 M8). Covers every dialog, also those
 * opened with `openDialog` that are not on the modal stack (AI-instellingen).
 */
export function hasDirtyDialog(): boolean {
  return stack.some((d) => d.isDirty);
}

/** The dialog on top, or null. */
export function topDialog(): Dialog | null {
  return stack[stack.length - 1] ?? null;
}

export interface ConfirmOptions {
  title?: string;
  okLabel?: string;
  /** null: a notice with one button (alert). */
  cancelLabel?: string | null;
  danger?: boolean;
  /** Scrollable block under the message; the caller escapes every text in it. */
  detailsHtml?: string;
}

/**
 * In-app replacement for window.confirm() (never use the native one). Resolves
 * true for the confirm button, false for Annuleren, Escape or a backdrop click.
 */
export function confirmDialog(
  message: string,
  {
    title = '',
    okLabel = 'OK',
    cancelLabel = 'Annuleren',
    danger = false,
    detailsHtml = '',
  }: ConfirmOptions = {},
): Promise<boolean> {
  return new Promise((resolve) => {
    let answer = false;
    const footer: DialogButton[] = [];
    if (cancelLabel !== null) {
      footer.push({ label: cancelLabel, variant: 'secondary', id: 'cancel', onClick: 'close' });
    }
    footer.push({
      label: okLabel,
      variant: danger ? 'danger' : 'primary',
      id: 'ok',
      onClick: (d) => {
        answer = true;
        d.close();
      },
    });
    const d = openDialog({
      role: 'alertdialog',
      size: 'sm',
      className: 'dlg--confirm',
      closeButton: false,
      body: `${title ? `<h2 class="dlg-confirm-title">${esc(title)}</h2>` : ''}
        <p class="dlg-confirm-msg">${esc(message)}</p>
        ${detailsHtml ? `<div class="app-dialog-details">${detailsHtml}</div>` : ''}`,
      footer,
      onClose: () => resolve(answer),
    });
    d.el.setAttribute('aria-describedby', `dlg-msg-${d.session}`);
    d.el.setAttribute('aria-label', title || okLabel);
    d.body.querySelector('.dlg-confirm-msg')!.id = `dlg-msg-${d.session}`;
    // Keys stay inside the dialog (the score grid listens on the document).
    d.el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        d.close();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        const btns = [...d.el.querySelectorAll<HTMLButtonElement>('button')];
        const i = btns.indexOf(document.activeElement as HTMLButtonElement);
        btns[(i + (e.shiftKey ? -1 : 1) + btns.length) % btns.length]?.focus();
      }
    });
    d.el.querySelector<HTMLButtonElement>('[data-action="ok"]')!.focus();
  });
}

export type SaveChoice = 'save' | 'discard' | 'cancel';

/**
 * "Wijzigingen opslaan?" (decision 171): leaving a settings page with unsaved changes. Opslaan,
 * Niet opslaan (left) or Annuleren; Escape and a backdrop click are Annuleren.
 */
export function saveChangesDialog(page: string): Promise<SaveChoice> {
  return new Promise((resolve) => {
    let answer: SaveChoice = 'cancel';
    const pick = (choice: SaveChoice) => (d: Dialog) => {
      answer = choice;
      d.close();
    };
    const d = openDialog({
      role: 'alertdialog',
      size: 'sm',
      className: 'dlg--confirm',
      closeButton: false,
      body:
        `<h2 class="dlg-confirm-title">Wijzigingen opslaan?</h2>` +
        `<p class="dlg-confirm-msg">${esc(`Je hebt niet-opgeslagen wijzigingen op ${page}.`)}</p>`,
      footer: [
        {
          label: 'Niet opslaan',
          variant: 'secondary',
          id: 'discard',
          align: 'start',
          onClick: pick('discard'),
        },
        { label: 'Annuleren', variant: 'secondary', id: 'cancel', onClick: 'close' },
        { label: 'Opslaan', variant: 'primary', id: 'save', onClick: pick('save') },
      ],
      onClose: () => resolve(answer),
    });
    d.el.setAttribute('aria-label', 'Wijzigingen opslaan?');
    d.el.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        d.close();
      } else if (e.key === 'Tab') {
        // Tab stays in the question (review 53b m5), as in confirmDialog.
        e.preventDefault();
        const btns = [...d.el.querySelectorAll<HTMLButtonElement>('button')];
        const i = btns.indexOf(document.activeElement as HTMLButtonElement);
        btns[(i + (e.shiftKey ? -1 : 1) + btns.length) % btns.length]?.focus();
      }
    });
    d.el.querySelector<HTMLButtonElement>('[data-action="save"]')!.focus();
  });
}

/** A notice with one button. */
export function alertDialog(
  message: string,
  opts: Omit<ConfirmOptions, 'cancelLabel' | 'danger'> = {},
): Promise<void> {
  return confirmDialog(message, { ...opts, cancelLabel: null }).then(() => undefined);
}

// Escape asks the top dialog to close. On window in the bubble phase, so
// controls inside that use Escape themselves (an open CustomSelect, a menu, a
// cell editor) run first and mark it handled with preventDefault().
if (typeof window !== 'undefined') {
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || e.defaultPrevented) return;
    const top = topDialog();
    if (!top) return;
    e.preventDefault();
    void top.requestClose();
  });
}
