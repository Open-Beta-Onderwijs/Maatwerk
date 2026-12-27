// SPDX-License-Identifier: AGPL-3.0-or-later

// The berichten composer (step 48, design section 2): a token input where tags sit inline as
// chips, the trigger buttons, the suggestion list and the Reageer / Bewerken bars. The input is
// a contenteditable; a chip is a non-editable span that carries its tag. `value()` gives the
// text with one TAG_MARK per chip and the tags in order, as a message stores them.

import {
  filterSuggestions,
  messageParts,
  TAG_MARK,
  tagOf,
  TRIGGER,
  triggerAt,
  type Suggestion,
  type Tag,
  type Trigger,
} from '../../domain/berichten';
import { esc } from '../../utils/html';
import { ICONS } from '../../utils/icons';

export interface ComposerOptions {
  /** The triggers this thread takes (`&` not in an opdracht). */
  triggers: readonly Trigger[];
  /** The buttons under the input: [trigger, label]. */
  buttons: readonly (readonly [Trigger, string])[];
  placeholder: string;
  /** The suggestions for a trigger (filtered here). */
  suggestions(trigger: Trigger): Suggestion[];
  /** Sends (or saves an edit); resolves true when it went through (the input empties). */
  submit(text: string, tags: Tag[]): Promise<boolean>;
  /** Escape with nothing left to cancel. */
  onEscape(): void;
  /** Reageer / Bewerken cancelled. */
  onCancel(): void;
}

let uid = 0;

function chipNode(tag: Tag): HTMLElement {
  const span = document.createElement('span');
  span.className = `ber-chip ber-chip--${tag.kind}`;
  span.contentEditable = 'false';
  span.dataset.tag = JSON.stringify(tag);
  span.textContent = TRIGGER[tag.kind] + tag.label;
  return span;
}

/** The text and tags of the nodes in `root`. */
function serialize(root: Node): { text: string; tags: Tag[] } {
  let text = '';
  const tags: Tag[] = [];
  const walk = (node: Node, first: boolean) => {
    if (node.nodeType === Node.TEXT_NODE) {
      text += (node.textContent ?? '').replace(/\u00a0/g, ' ').replaceAll(TAG_MARK, '');
      return;
    }
    if (!(node instanceof HTMLElement) && !(node instanceof DocumentFragment)) return;
    if (node instanceof HTMLElement) {
      if (node.dataset.tag) {
        text += TAG_MARK;
        tags.push(JSON.parse(node.dataset.tag) as Tag);
        return;
      }
      if (node.tagName === 'BR') {
        text += '\n';
        return;
      }
      if ((node.tagName === 'DIV' || node.tagName === 'P') && !first) text += '\n';
    }
    let i = 0;
    for (const child of node.childNodes) walk(child, i++ === 0 && first);
  };
  let i = 0;
  for (const child of root.childNodes) walk(child, i++ === 0);
  return { text, tags };
}

export class Composer {
  readonly el: HTMLElement;
  private readonly input: HTMLElement;
  private readonly list: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly sendBtn: HTMLButtonElement;
  private open: {
    at: { trigger: Trigger; query: string };
    items: Suggestion[];
    sel: number;
  } | null = null;
  private mode: 'new' | 'reply' | 'edit' = 'new';
  private busy = false;
  /** Closes the list a moment after the input lost the focus. */
  private blurTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly listId = `ber-sugg-${++uid}`;

  constructor(private readonly opts: ComposerOptions) {
    this.el = document.createElement('div');
    this.el.className = 'ber-composer';
    this.el.innerHTML = `
      <div class="ber-bar" hidden></div>
      <div class="ber-sugg" id="${this.listId}" role="listbox" aria-label="Suggesties" hidden></div>
      <div class="ber-box">
        <div class="ber-input" contenteditable="true" role="textbox" aria-multiline="true"
          aria-label="Bericht" aria-autocomplete="list" aria-expanded="false"
          aria-controls="${this.listId}" data-placeholder="${esc(opts.placeholder)}"></div>
      </div>
      <div class="ber-tools">
        ${opts.buttons
          .map(
            ([t, label]) =>
              `<button type="button" class="ber-trigger" data-trigger="${esc(t)}">${esc(label)}</button>`,
          )
          .join('')}
        <span class="ber-hint">Enter verstuurt / Shift+Enter nieuwe regel</span>
        <button type="button" class="ber-send" aria-label="Versturen">${ICONS.send}<span class="ber-send-label"></span></button>
      </div>`;
    this.input = this.el.querySelector('.ber-input')!;
    this.list = this.el.querySelector('.ber-sugg')!;
    this.bar = this.el.querySelector('.ber-bar')!;
    this.sendBtn = this.el.querySelector('.ber-send')!;
    this.bind();
    this.updateEmpty();
  }

  focus(): void {
    this.input.focus();
    this.caretToEnd();
  }

  /** The thread is gone: nothing may run after it. */
  destroy(): void {
    clearTimeout(this.blurTimer);
  }

  /** The text (TAG_MARK per chip) and tags of the input. */
  value(): { text: string; tags: Tag[] } {
    return serialize(this.input);
  }

  isOpen(): boolean {
    return this.open !== null;
  }

  clear(): void {
    this.input.replaceChildren();
    this.updateEmpty();
    this.closeList();
  }

  /** Reageer: the bar above the input. */
  startReply(name: string, line: string): void {
    this.mode = 'reply';
    this.showBar(
      `${ICONS.reply}<span class="ber-bar-text">Reageer op <b>${esc(name)}</b> ${esc(line)}</span>
       <button type="button" class="ber-bar-x" aria-label="Reageren annuleren">${ICONS.x}</button>`,
    );
    this.focus();
  }

  /** Bewerken: the input holds the message with its chips; the button reads Opslaan. */
  startEdit(text: string, tags: Tag[]): void {
    this.mode = 'edit';
    this.showBar(
      `${ICONS.pen}<span class="ber-bar-text">Bericht bewerken</span>
       <button type="button" class="ber-bar-x ber-bar-cancel">Annuleren (Esc)</button>`,
    );
    this.input.replaceChildren();
    for (const part of messageParts({ text, tags })) {
      this.input.append(
        part.kind === 'text' ? document.createTextNode(part.text) : chipNode(part.tag),
      );
    }
    this.sendBtn.setAttribute('aria-label', 'Opslaan');
    this.sendBtn.querySelector('.ber-send-label')!.textContent = 'Opslaan';
    this.updateEmpty();
    this.focus();
  }

  /** Back to a new message (after send or cancel). */
  reset(): void {
    if (this.mode === 'edit') this.input.replaceChildren();
    this.mode = 'new';
    this.bar.hidden = true;
    this.bar.replaceChildren();
    this.sendBtn.setAttribute('aria-label', 'Versturen');
    this.sendBtn.querySelector('.ber-send-label')!.textContent = '';
    this.updateEmpty();
  }

  private showBar(html: string): void {
    this.bar.innerHTML = html;
    this.bar.hidden = false;
    this.bar.querySelector('.ber-bar-x')!.addEventListener('click', () => this.cancel());
  }

  private cancel(): void {
    this.reset();
    this.opts.onCancel();
    this.input.focus();
  }

  private bind(): void {
    this.input.addEventListener('keydown', (e) => this.onKey(e));
    this.input.addEventListener('input', () => {
      this.updateEmpty();
      this.updateList();
    });
    this.input.addEventListener('paste', (e) => {
      e.preventDefault();
      const text = e.clipboardData?.getData('text/plain') ?? '';
      this.insertNodes([document.createTextNode(text.replaceAll(TAG_MARK, ''))]);
      this.updateEmpty();
    });
    this.input.addEventListener('blur', () => {
      // A click in the list lands after the blur; close once it had its chance.
      clearTimeout(this.blurTimer);
      this.blurTimer = setTimeout(() => {
        if (!this.el.contains(document.activeElement)) this.closeList();
      }, 150);
    });
    this.el.querySelectorAll<HTMLButtonElement>('.ber-trigger').forEach((b) =>
      b.addEventListener('click', () => {
        this.input.focus();
        const before = this.textBeforeCaret();
        const space = before && !/\s$/.test(before) ? ' ' : '';
        this.insertNodes([document.createTextNode(space + b.dataset.trigger!)]);
        this.updateEmpty();
        this.updateList();
      }),
    );
    this.sendBtn.addEventListener('click', () => void this.send());
    this.list.addEventListener('mousedown', (e) => e.preventDefault());
    this.list.addEventListener('click', (e) => {
      const row = (e.target as HTMLElement).closest<HTMLElement>('[role="option"]');
      if (!row || !this.open) return;
      this.pick(Number(row.dataset.index));
    });
  }

  private onKey(e: KeyboardEvent): void {
    if (this.open) {
      const n = this.open.items.length;
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (n === 0) return;
        this.open.sel = (this.open.sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
        this.renderList();
        return;
      }
      if ((e.key === 'Enter' || e.key === 'Tab') && !e.shiftKey && n > 0) {
        e.preventDefault();
        this.pick(this.open.sel);
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        this.closeList();
        return;
      }
    }
    if (e.key === 'Enter' && e.shiftKey) {
      e.preventDefault();
      // The browser's own line break keeps the caret right (a manual text node did not in
      // Chromium); jsdom has no editing commands, so it takes the manual path.
      const native =
        typeof document.execCommand === 'function' && document.execCommand('insertLineBreak');
      if (!native) this.insertNodes([document.createTextNode('\n')], true);
      this.updateEmpty();
      return;
    }
    if (e.key === 'Enter') {
      e.preventDefault();
      void this.send();
      return;
    }
    if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      if (this.mode !== 'new') this.cancel();
      else this.opts.onEscape();
    }
  }

  private async send(): Promise<void> {
    if (this.busy) return;
    const { tags } = this.value();
    // As the core: trailing space and line breaks (the pad after Shift+Enter) are not kept.
    const text = this.value().text.trimEnd();
    if (!text.trim()) return;
    this.busy = true;
    this.sendBtn.disabled = true;
    try {
      if (await this.opts.submit(text, tags)) {
        this.input.replaceChildren();
        this.reset();
        this.closeList();
      }
    } finally {
      this.busy = false;
      this.sendBtn.disabled = false;
    }
  }

  private updateEmpty(): void {
    const empty = !this.value().text.trim();
    this.input.classList.toggle('is-empty', empty);
    this.sendBtn.disabled = empty && !this.busy;
  }

  // ── Caret and insertion ────────────────────────────────────────────────

  private range(): Range | null {
    const sel = window.getSelection();
    if (!sel || sel.rangeCount === 0) return null;
    const r = sel.getRangeAt(0);
    return this.input.contains(r.startContainer) ? r : null;
  }

  private textBeforeCaret(): string {
    const r = this.range();
    if (!r) return this.value().text;
    const before = document.createRange();
    before.selectNodeContents(this.input);
    before.setEnd(r.startContainer, r.startOffset);
    return serialize(before.cloneContents()).text;
  }

  private caretToEnd(): void {
    const sel = window.getSelection();
    if (!sel) return;
    const r = document.createRange();
    r.selectNodeContents(this.input);
    r.collapse(false);
    sel.removeAllRanges();
    sel.addRange(r);
  }

  /** Inserts at the caret (the end if there is none) and puts the caret after. */
  private insertNodes(nodes: Node[], newline = false): void {
    let r = this.range();
    if (!r) {
      this.caretToEnd();
      r = this.range();
      if (!r) {
        this.input.append(...nodes);
        return;
      }
    }
    r.deleteContents();
    let last: Node | null = null;
    for (const node of nodes) {
      r.insertNode(node);
      r.setStartAfter(node);
      last = node;
    }
    // A line break at the very end shows only with something after it.
    if (newline && last && !last.nextSibling) {
      const pad = document.createTextNode('\n');
      last.parentNode!.appendChild(pad);
      r.setStartBefore(pad);
    }
    r.collapse(true);
    const sel = window.getSelection()!;
    sel.removeAllRanges();
    sel.addRange(r);
  }

  // ── Suggestions ────────────────────────────────────────────────────────

  private updateList(): void {
    const at = triggerAt(this.textBeforeCaret(), this.textBeforeCaret().length, this.opts.triggers);
    if (!at) {
      this.closeList();
      return;
    }
    const items = filterSuggestions(this.opts.suggestions(at.trigger), at.query);
    this.open = { at, items, sel: 0 };
    this.renderList();
  }

  private closeList(): void {
    this.open = null;
    this.list.hidden = true;
    this.list.replaceChildren();
    this.input.setAttribute('aria-expanded', 'false');
    this.input.removeAttribute('aria-activedescendant');
  }

  private renderList(): void {
    if (!this.open) return;
    const { at, items, sel } = this.open;
    const title = at.query
      ? `<div class="ber-sugg-title">zoekt “${esc(at.query)}”</div>`
      : `<div class="ber-sugg-title">${esc(at.trigger)}</div>`;
    let section = '';
    const rows = items
      .map((s, i) => {
        const head =
          s.section !== section
            ? `<div class="ber-sugg-section" role="presentation">${esc((section = s.section))}</div>`
            : '';
        return `${head}<div class="ber-sugg-row${i === sel ? ' is-selected' : ''}${s.dim ? ' ber-sugg-row--dim' : ''}" role="option"
          id="${this.listId}-${i}" data-index="${i}" aria-selected="${i === sel}">
          <span class="ber-chip ber-chip--${s.kind}">${esc(TRIGGER[s.kind])}</span>
          <span class="ber-sugg-main"><span class="ber-sugg-name">${esc(s.name ?? s.label)}</span>${
            s.sub ? `<span class="ber-sugg-sub">${esc(s.sub)}</span>` : ''
          }</span>${i === sel ? '<kbd class="ber-sugg-enter">Enter</kbd>' : ''}</div>`;
      })
      .join('');
    this.list.innerHTML =
      title +
      (items.length
        ? `<div class="ber-sugg-rows">${rows}</div>`
        : `<div class="ber-sugg-empty">Geen resultaten voor “${esc(at.query)}”</div>`) +
      '<div class="ber-sugg-foot">↑ ↓ kiezen · Enter invoegen · Esc sluiten</div>';
    this.list.hidden = false;
    this.input.setAttribute('aria-expanded', 'true');
    if (items.length) {
      this.input.setAttribute('aria-activedescendant', `${this.listId}-${sel}`);
      this.list.querySelector('.is-selected')?.scrollIntoView?.({ block: 'nearest' });
    } else this.input.removeAttribute('aria-activedescendant');
  }

  /** Replaces the trigger and query before the caret with the chip of suggestion `i`. */
  private pick(i: number): void {
    const open = this.open;
    const s = open?.items[i];
    if (!open || !s) return;
    const r = this.range();
    const typed = open.at.query.length + 1;
    if (r) {
      // The caret may sit between nodes (after a text node) rather than inside one.
      let node: Node = r.startContainer;
      let offset = r.startOffset;
      if (node.nodeType !== Node.TEXT_NODE) {
        const prev = node.childNodes[offset - 1];
        if (prev?.nodeType === Node.TEXT_NODE) [node, offset] = [prev, prev.textContent!.length];
      }
      if (node.nodeType === Node.TEXT_NODE && offset >= typed) {
        r.setStart(node, offset - typed);
        r.setEnd(node, offset);
        r.deleteContents();
      }
    }
    this.insertNodes([chipNode(tagOf(s)), document.createTextNode(' ')]);
    this.closeList();
    this.updateEmpty();
  }
}
