// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * CustomSelect: a div-based dropdown in place of <select>, styled like the rest of the app
 * (a native select's list is drawn by the OS).
 *
 *   const sel = new CustomSelect(host, { placeholder: '— kies —', onChange: (v) => … });
 *   sel.setOptions([{ value: '2025-2026', label: '2025-2026' }, …]);
 *   sel.setValue('2025-2026');
 *   sel.getValue();          // '2025-2026'
 *   sel.setDisabled(true);
 *
 * Keyboard (step 44b, user 2026-12-01): on the trigger, ArrowDown/ArrowUp/Enter/Space open the
 * list with focus on the chosen option. In the list: ArrowDown/ArrowUp, Home/End move, Enter or
 * Space chooses, Escape closes (focus back on the trigger), Tab closes and moves on, typing jumps
 * to the next option starting with the typed letters.
 */

import { esc } from './utils/html';

export interface SelectOption {
  value: string;
  label: string;
}

export interface CustomSelectOptions {
  placeholder?: string;
  onChange?: ((value: string) => void) | null;
  disabled?: boolean;
}

/** Every live CustomSelect by its host: the dialog destroys the ones in a dialog it closes (U12). */
const byHost = new WeakMap<Element, CustomSelect>();

/** Type-ahead: letters typed within this many ms form one search. */
const TYPE_AHEAD_MS = 700;

let nextId = 0;

/** Closes the select whose list is open: opening another calls it (its trigger stops the click
 *  that would otherwise close it through the document listener; review 1.0 n56). */
let closeOpenSelect: (() => void) | null = null;

export class CustomSelect {
  /** The CustomSelect built on `host`, if any. */
  static of(host: Element): CustomSelect | undefined {
    return byHost.get(host);
  }

  readonly #host: HTMLElement;
  readonly #placeholder: string;
  readonly #trigger: HTMLButtonElement;
  readonly #dropdown: HTMLDivElement;
  #onChange: ((value: string) => void) | null;
  #value: string | null = null;
  #options: SelectOption[] = [];
  #disabled: boolean;
  #open = false;
  #typed = '';
  /** A Tab in the list is moving focus (see the focusout listener). */
  #tabbing = false;
  #typedAt = 0;

  constructor(
    host: HTMLElement,
    { placeholder = '—', onChange = null, disabled = false }: CustomSelectOptions = {},
  ) {
    this.#host = host;
    this.#placeholder = placeholder;
    this.#onChange = onChange;
    this.#disabled = disabled;

    host.classList.add('csel');
    byHost.set(host, this);

    this.#trigger = document.createElement('button');
    this.#trigger.type = 'button';
    this.#trigger.className = 'csel-trigger';
    this.#trigger.setAttribute('aria-haspopup', 'listbox');
    this.#trigger.setAttribute('aria-expanded', 'false');

    this.#dropdown = document.createElement('div');
    this.#dropdown.className = 'csel-dropdown';
    this.#dropdown.setAttribute('role', 'listbox');
    this.#dropdown.id = `csel-list-${++nextId}`;
    this.#trigger.setAttribute('aria-controls', this.#dropdown.id);

    host.append(this.#trigger, this.#dropdown);
    this.#renderTrigger();

    this.#trigger.addEventListener('click', (e) => {
      // The document listener of an open list would close it again at once.
      e.stopPropagation();
      if (this.#disabled) return;
      if (this.#open) this.#close();
      else this.#openDropdown();
    });

    this.#dropdown.addEventListener('click', (e) => {
      const item = (e.target as Element).closest<HTMLElement>('[data-value]');
      if (item) this.#select(item.dataset.value!);
    });

    this.#trigger.addEventListener('keydown', (e) => {
      if (this.#disabled || this.#open) return;
      if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
      e.preventDefault();
      this.#openDropdown();
    });
    // Enter and Space on the trigger are its click; the list takes focus when it opens.
    this.#dropdown.addEventListener('keydown', (e) => this.#listKey(e));
    this.#dropdown.addEventListener('focusout', (e) => {
      // Tab or Shift+Tab (onto the trigger) took focus out of the list: it closes. A click
      // elsewhere closes it through the document listener; a click on the trigger toggles it.
      const to = e.relatedTarget as Node | null;
      const tabbed = this.#tabbing;
      this.#tabbing = false;
      if (this.#open && to && (tabbed || !this.#host.contains(to))) this.#close();
    });

    if (disabled) this.#setDisabledState(true);
  }

  // ── Public API ───────────────────────────────────────────────────────────

  /** Sets the options; a value no longer among them becomes the first option's. */
  setOptions(options: SelectOption[]): void {
    this.#options = options;
    this.#dropdown.innerHTML = options
      .map(
        (o) => `
      <div class="csel-option${o.value === this.#value ? ' csel-option--selected' : ''}"
           role="option" tabindex="-1" data-value="${esc(o.value)}"
           aria-selected="${o.value === this.#value}">
        ${esc(o.label)}
      </div>`,
      )
      .join('');
    if (options.length && !options.some((o) => o.value === this.#value)) {
      this.#value = options[0]!.value;
    }
    this.#renderTrigger();
  }

  getValue(): string | null {
    return this.#value;
  }

  setValue(value: string | null | undefined): void {
    this.#value = value ?? null;
    this.#renderTrigger();
    this.#markSelected();
  }

  onChange(fn: ((value: string) => void) | null): void {
    this.#onChange = fn;
  }

  setDisabled(disabled: boolean): void {
    this.#disabled = disabled;
    this.#setDisabledState(disabled);
    if (disabled && this.#open) this.#close();
  }

  destroy(): void {
    this.#close();
    this.#host.innerHTML = '';
    this.#host.classList.remove('csel');
    byHost.delete(this.#host);
  }

  // ── Private ──────────────────────────────────────────────────────────────

  // While the list is open: a click anywhere else or Escape closes it. Listening only then
  // keeps a select outside a dialog (never destroyed) from holding document listeners.
  readonly #outsideClick = () => this.#close();
  readonly #keydown = (e: KeyboardEvent) => {
    if (e.key !== 'Escape') return;
    e.preventDefault(); // handled: the dialog around it stays open
    const hadFocus = this.#dropdown.contains(document.activeElement);
    this.#close();
    if (hadFocus) this.#trigger.focus();
  };

  #optionEls(): HTMLElement[] {
    return [...this.#dropdown.querySelectorAll<HTMLElement>('[data-value]')];
  }

  /** Focuses option `i` of the list (clamped) and scrolls it into view. */
  #focusOption(i: number): void {
    const els = this.#optionEls();
    if (!els.length) return;
    const el = els[Math.max(0, Math.min(i, els.length - 1))]!;
    el.focus({ preventScroll: true });
    el.scrollIntoView({ block: 'nearest' });
  }

  #listKey(e: KeyboardEvent): void {
    const els = this.#optionEls();
    const at = els.indexOf(document.activeElement as HTMLElement);
    switch (e.key) {
      case 'ArrowDown':
        this.#focusOption(at + 1);
        break;
      case 'ArrowUp':
        this.#focusOption(at < 0 ? els.length - 1 : at - 1);
        break;
      case 'Home':
        this.#focusOption(0);
        break;
      case 'End':
        this.#focusOption(els.length - 1);
        break;
      case 'Enter':
      case ' ':
        if (at >= 0) this.#select(els[at]!.dataset.value!, true);
        break;
      case 'Tab':
        this.#tabbing = true;
        return; // focusout closes the list; Tab moves on as usual
      default:
        if (e.key.length !== 1 || e.ctrlKey || e.metaKey || e.altKey) return;
        this.#typeAhead(e.key, at);
    }
    e.preventDefault();
  }

  /** The next option (after the focused one) whose label starts with the typed letters. */
  #typeAhead(key: string, at: number): void {
    const now = Date.now();
    this.#typed = now - this.#typedAt > TYPE_AHEAD_MS ? key : this.#typed + key;
    this.#typedAt = now;
    const typed = this.#typed.toLocaleLowerCase('nl');
    // One letter repeated cycles through the options with that letter.
    const repeat = [...typed].every((c) => c === typed[0]);
    const prefix = repeat ? typed[0]! : typed;
    const n = this.#options.length;
    const from = repeat || typed.length === 1 ? at + 1 : Math.max(at, 0);
    for (let k = 0; k < n; k++) {
      const i = (from + k) % n;
      if (this.#options[i]!.label.trim().toLocaleLowerCase('nl').startsWith(prefix)) {
        this.#focusOption(i);
        return;
      }
    }
  }

  /** `refocus`: chosen by keyboard, so focus goes back to the trigger. */
  #select(value: string, refocus = false): void {
    const changed = value !== this.#value;
    if (changed) {
      this.#value = value;
      this.#renderTrigger();
      this.#markSelected();
    }
    this.#close();
    if (refocus) this.#trigger.focus();
    if (changed) this.#onChange?.(value);
  }

  #markSelected(): void {
    const value = String(this.#value ?? '');
    this.#dropdown.querySelectorAll<HTMLElement>('[data-value]').forEach((el) => {
      const selected = el.dataset.value === value;
      el.classList.toggle('csel-option--selected', selected);
      el.setAttribute('aria-selected', String(selected));
    });
  }

  #renderTrigger(): void {
    const opt = this.#options.find((o) => o.value === this.#value);
    const label = opt ? opt.label : this.#placeholder;
    this.#trigger.innerHTML = `<span class="csel-label">${esc(label)}</span><span class="csel-arrow">▾</span>`;
  }

  #openDropdown(): void {
    if (closeOpenSelect !== this.#outsideClick) closeOpenSelect?.();
    closeOpenSelect = this.#outsideClick;
    this.#open = true;
    this.#host.classList.add('csel--open');
    this.#trigger.setAttribute('aria-expanded', 'true');
    document.addEventListener('click', this.#outsideClick);
    document.addEventListener('keydown', this.#keydown);

    // Fixed positioning, so the list escapes a dialog's overflow: hidden.
    const rect = this.#trigger.getBoundingClientRect();
    const dropH = Math.min(this.#options.length * 34 + 8, 280);
    const below = window.innerHeight - rect.bottom;
    const above = rect.top;
    const style = this.#dropdown.style;
    style.position = 'fixed';
    style.width = `${rect.width}px`;
    style.left = `${rect.left}px`;
    const up = below < dropH && above > dropH;
    style.top = up ? 'auto' : `${rect.bottom}px`;
    style.bottom = up ? `${window.innerHeight - rect.top}px` : 'auto';
    this.#host.classList.toggle('csel--up', up);
    // Focus on the chosen option (else the first), so the keys work at once.
    const chosen = this.#options.findIndex((o) => o.value === this.#value);
    this.#focusOption(Math.max(chosen, 0));
  }

  #close(): void {
    if (!this.#open) return;
    this.#open = false;
    if (closeOpenSelect === this.#outsideClick) closeOpenSelect = null;
    this.#host.classList.remove('csel--open');
    this.#trigger.setAttribute('aria-expanded', 'false');
    document.removeEventListener('click', this.#outsideClick);
    document.removeEventListener('keydown', this.#keydown);
  }

  #setDisabledState(disabled: boolean): void {
    this.#host.classList.toggle('csel--disabled', disabled);
    this.#trigger.disabled = disabled;
  }
}
