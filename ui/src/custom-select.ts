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
           role="option" data-value="${esc(o.value)}"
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
    this.#close();
  };

  #select(value: string): void {
    if (value === this.#value) {
      this.#close();
      return;
    }
    this.#value = value;
    this.#renderTrigger();
    this.#markSelected();
    this.#close();
    this.#onChange?.(value);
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
  }

  #close(): void {
    if (!this.#open) return;
    this.#open = false;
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
