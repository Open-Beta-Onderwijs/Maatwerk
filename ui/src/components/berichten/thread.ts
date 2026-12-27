// SPDX-License-Identifier: AGPL-3.0-or-later

// One berichten thread (step 48, design section 2): header, who reads it, the list (oldest at
// the top, day separators, the "Nieuw" divider), messages with quotes and the ⋮ menu (Reageer,
// Bewerken, Verwijderen), and the composer. The same component sits in the score modal, the
// opdracht preview drawer and the editor column. The backend decides who reads and writes
// (decision 100); this only shows what the user may do.

import type { TestTypeFields } from '../../domain/test-type';
import { testBadgeHtml } from '../test-badge';
import type { MaatwerkApi, Message, Tag, ThreadView } from '../../bridge/api';
import { BackendError, userMessage } from '../../bridge/errors';
import {
  dayLabel,
  firstLine,
  messageParts,
  newDividerIndex,
  newDividerText,
  sameDay,
  timeLabel,
  type Suggestion,
  type Trigger,
} from '../../domain/berichten';
import { esc } from '../../utils/html';
import { ICONS } from '../../utils/icons';
import type { User } from '../../store/types';
import { avatarHtml } from '../avatar';
import { showCardMenu, type MenuItem } from '../card-menu';
import { confirmDialog } from '../dialog';
import { Composer } from './composer';
import { authorName, shownTag } from './people';
import { announceRead } from './signals';

export type ThreadApi = Pick<
  MaatwerkApi,
  'berichtenThread' | 'berichtenPost' | 'berichtenEdit' | 'berichtenDelete' | 'berichtenMarkRead'
>;

type ThreadUser = User;

/** What a tag's target looks like now (decision 121, 124). */
export interface TagState {
  /** The target is gone: the chip is struck through; the text is its tooltip. */
  removed?: string;
  /** A vraag tag whose question changed since: "gewijzigd"; the text is its tooltip. */
  changed?: string;
}

export interface ThreadContext {
  thread: string;
  /** `toets`, `po`, `opdracht` or `rubric` (step 51): which triggers and buttons the composer has. */
  kind: 'toets' | 'po' | 'opdracht' | 'rubric';
  /** Only `@` (the thread dialog of screens/berichten-nav.ts: no questions or groups at hand). */
  onlyColleagues?: boolean;
  /** Header: the exam's badge and the exam or opdracht name. */
  badge?: { exam: TestTypeFields; code: string };
  title: string;
  /** "Docenten van 3a nat, sectie nat en wie getagd is". */
  audience: string;
  /** The logged-in user. */
  me: string;
  users: ReadonlyMap<string, ThreadUser>;
  /** The role line under a name ("sectievoorzitter · getagd"); `linked` as the thread has it. */
  roleOf?(userId: string, linked: readonly string[]): string;
  suggestions(trigger: Trigger): Suggestion[];
  tagState?(tag: Tag): TagState;
  /** A `#` chip was clicked (marks the column); none: the chips are not buttons. */
  onTagClick?(tag: Tag): void;
  /** Whether that chip's column is marked now (`aria-pressed`). */
  isMarked?(tag: Tag): boolean;
  /** Without its own header (the editor column has tabs). */
  header?: boolean;
  compact?: boolean;
  onClose?(): void;
  /** After every load (the thread is read now: the button pills go). */
  onRead?(): void;
  /** After every load: who the core links to this thread (the `@` list, review 48 m8). */
  onLinked?(linked: readonly string[]): void;
  /**
   * Calls `changed` when a message of this thread changes on disk (the watcher); returns the
   * unsubscribe. The main window passes Sync; the editor iframe its own notice.
   */
  subscribe?(changed: () => void): () => void;
  /** Asks before Verwijderen; default: the app's confirm dialog (the editor iframe asks the main window). */
  confirm?(message: string, okLabel: string): Promise<boolean>;
}

const MARKABLE = new Set(['vraag', 'observatie', 'categorie']);

export class BerichtenThread {
  readonly el: HTMLElement;
  private readonly list: HTMLElement;
  private readonly composer: Composer;
  private view: ThreadView | null = null;
  /** The first unread message when the thread was opened; the divider stays there. */
  private dividerId: string | null | undefined = undefined;
  private replyTo: string | null = null;
  private editing: string | null = null;
  private readonly offSync: () => void;
  private destroyed = false;
  /** Numbers the loads: only the latest may render (two sync events can answer out of order). */
  private loadSeq = 0;

  constructor(
    private readonly ctx: ThreadContext,
    private readonly api: ThreadApi,
  ) {
    this.el = document.createElement('section');
    this.el.className = `ber-thread${ctx.compact ? ' ber-thread--compact' : ''}`;
    this.el.setAttribute('aria-label', 'Berichten');
    // An opdracht or rubric thread has no students (decision 121; step 51).
    const opdracht = ctx.kind === 'opdracht';
    const rubric = ctx.kind === 'rubric';
    const noStudents = opdracht || rubric;
    this.el.innerHTML = `${ctx.header === false ? '' : this.headerHtml()}
      <div class="ber-list" role="log" aria-live="polite" aria-label="Berichten"></div>`;
    this.list = this.el.querySelector('.ber-list')!;
    const only = !!ctx.onlyColleagues;
    this.composer = new Composer({
      triggers: only ? ['@'] : noStudents ? ['@', '#'] : ['@', '#', '&'],
      buttons: [
        ['@', '@ Collega'],
        ...(only
          ? []
          : ([
              [
                '#',
                opdracht
                  ? '# Observatie'
                  : ctx.kind === 'po' || rubric
                    ? '# Categorie'
                    : '# Vraag of observatie',
              ],
            ] as const)),
        ...(noStudents || only ? [] : ([['&', '& Leerling']] as const)),
      ],
      placeholder: only
        ? 'Schrijf een bericht… (@ collega)'
        : opdracht
          ? 'Schrijf een bericht… (@ collega, # observatie)'
          : rubric
            ? 'Schrijf een bericht… (@ collega, # categorie)'
            : ctx.kind === 'po'
              ? 'Schrijf een bericht… (@ collega, # categorie, & leerling)'
              : 'Schrijf een bericht… (@ collega, # vraag, & leerling)',
      suggestions: (t) => ctx.suggestions(t),
      submit: (text, tags) => this.submit(text, tags),
      onEscape: () => ctx.onClose?.(),
      onCancel: () => this.cancelModes(),
    });
    this.el.append(this.composer.el);
    this.el.querySelector('.ber-close')?.addEventListener('click', () => ctx.onClose?.());
    this.list.addEventListener('click', (e) => this.onListClick(e));
    this.offSync = ctx.subscribe?.(() => void this.load()) ?? (() => {});
  }

  focus(): void {
    this.composer.focus();
  }

  destroy(): void {
    this.destroyed = true;
    this.offSync();
    this.el.remove();
    // After the removal: taking a focused input out of the page can fire its blur.
    this.composer.destroy();
  }

  /** Loads the thread, renders it and marks it read. */
  async load(): Promise<void> {
    const seq = ++this.loadSeq;
    const atBottom = this.list.scrollHeight - this.list.scrollTop - this.list.clientHeight < 24;
    let view: ThreadView;
    try {
      view = await this.api.berichtenThread(this.ctx.thread);
    } catch (e) {
      // A later load owns the list now (review 1.0 n55).
      if (this.destroyed || seq !== this.loadSeq) return;
      const text =
        e instanceof BackendError && e.code === 'forbidden'
          ? 'Je kunt de berichten van deze toets of opdracht niet lezen.'
          : `De berichten konden niet geladen worden: ${userMessage(e)}`;
      this.list.innerHTML = `<p class="ber-empty">${esc(text)}</p>`;
      return;
    }
    if (this.destroyed || seq !== this.loadSeq) return;
    this.view = view;
    this.ctx.onLinked?.(this.view.linked);
    const first = this.dividerId === undefined;
    if (first) {
      const i = newDividerIndex(
        this.view.messages,
        this.ctx.me,
        this.view.lastRead ?? null,
        this.view.unreadIds,
      );
      this.dividerId = i < 0 ? null : this.view.messages[i]!.id;
    }
    this.renderList();
    if (first) this.scrollToStart();
    else if (atBottom) this.list.scrollTop = this.list.scrollHeight;
    if (this.view.unread > 0) {
      await this.api.berichtenMarkRead(this.ctx.thread).catch(() => null);
      announceRead(this.ctx.thread);
    }
    this.ctx.onRead?.();
  }

  /** Re-renders the chips (after the marked column changed). */
  refreshChips(): void {
    if (this.view) this.renderList();
  }

  private headerHtml(): string {
    const c = this.ctx;
    return `<header class="ber-head">
      <div class="ber-head-main">
        <div class="ber-head-line">
          <h2 class="ber-title">Berichten</h2>
          ${c.badge ? testBadgeHtml(c.badge.exam, c.badge.code) : ''}
          <span class="ber-target">${esc(c.title)}</span>
        </div>
        <div class="ber-audience" title="Wie deze draad kan lezen">${ICONS.eye}<span>${esc(
          c.audience,
        )}</span></div>
      </div>
      <button type="button" class="ber-close btn btn--icon" aria-label="Berichten sluiten">${ICONS.x}</button>
    </header>`;
  }

  private nameOf(id: string): string {
    const u = this.ctx.users.get(id);
    return u ? authorName(u) : 'Onbekende collega';
  }

  private scrollToStart(): void {
    const divider = this.list.querySelector<HTMLElement>('.ber-new');
    if (divider) this.list.scrollTop = Math.max(0, divider.offsetTop - 8);
    else this.list.scrollTop = this.list.scrollHeight;
  }

  private renderList(): void {
    const view = this.view!;
    if (view.messages.length === 0) {
      this.list.innerHTML = `<p class="ber-empty">Nog geen berichten. Schrijf het eerste.</p>`;
      return;
    }
    const byId = new Map(view.messages.map((m) => [m.id, m]));
    const unreadAfter = (i: number) =>
      view.messages.slice(i).filter((m) => !m.deleted && m.author !== this.ctx.me).length;
    let html = '';
    view.messages.forEach((m, i) => {
      const prev = view.messages[i - 1];
      if (!prev || !sameDay(prev.createdAt, m.createdAt)) {
        html += `<div class="ber-day" role="separator"><span>${esc(dayLabel(m.createdAt))}</span></div>`;
      }
      if (m.id === this.dividerId) {
        html += `<div class="ber-new" role="separator"><span>${esc(
          newDividerText(unreadAfter(i)),
        )}</span></div>`;
      }
      html += this.messageHtml(m, byId, view.linked);
    });
    this.list.innerHTML = html;
  }

  private messageHtml(m: Message, byId: Map<string, Message>, linked: readonly string[]): string {
    const own = m.author === this.ctx.me;
    const user = this.ctx.users.get(m.author) ?? { id: m.author };
    const name = own ? `Jij · ${this.nameOf(m.author)}` : this.nameOf(m.author);
    const role = this.ctx.roleOf?.(m.author, linked) ?? '';
    const edited = m.editedAt
      ? `<span class="ber-edited">(bewerkt ${esc(timeLabel(m.editedAt))})</span>`
      : '';
    const quoted = m.quoteOf ? byId.get(m.quoteOf) : undefined;
    const quote = m.quoteOf
      ? `<div class="ber-quote">${ICONS.reply}${
          quoted
            ? quoted.deleted
              ? `<i><b>${esc(this.nameOf(quoted.author))}</b> · Bericht verwijderd</i>`
              : `<b>${esc(this.nameOf(quoted.author))}</b><span>${esc(firstLine(quoted))}</span>`
            : '<i>Bericht niet gevonden</i>'
        }</div>`
      : '';
    const body = m.deleted
      ? `<div class="ber-text ber-text--deleted">${ICONS.ban}<span>Bericht verwijderd</span></div>`
      : `<div class="ber-text">${this.partsHtml(m)}</div>`;
    const menu = m.deleted
      ? ''
      : `<button type="button" class="ber-act btn btn--icon" aria-haspopup="menu" aria-expanded="false"
          aria-label="Acties voor dit bericht">${ICONS.dots}</button>`;
    const cls = [
      'ber-msg',
      own ? 'ber-msg--own' : '',
      m.deleted ? 'ber-msg--deleted' : '',
      m.id === this.editing ? 'ber-msg--editing' : '',
    ]
      .filter(Boolean)
      .join(' ');
    return `<article class="${cls}" data-id="${esc(m.id)}">
      ${avatarHtml(user, { size: this.ctx.compact ? 24 : 30, ring: own ? 'accent' : 'user', photo: false })}
      <div class="ber-msg-body">
        <div class="ber-msg-head"><span class="ber-name">${esc(name)}</span>${
          role ? `<span class="ber-role">${esc(role)}</span>` : ''
        }<time datetime="${esc(m.createdAt)}">${esc(timeLabel(m.createdAt))}</time>${edited}</div>
        ${quote}${body}
      </div>${menu}
    </article>`;
  }

  private partsHtml(m: Message): string {
    return messageParts(m)
      .map((p) => {
        if (p.kind === 'text') return esc(p.text);
        const tag = shownTag(p.tag, this.ctx.users);
        const label = esc(
          `${{ collega: '@', leerling: '&' }[tag.kind as string] ?? '#'}${tag.label}`,
        );
        const state = this.ctx.tagState?.(tag) ?? {};
        if (state.removed) {
          return `<span class="ber-chip ber-chip--removed" title="${esc(state.removed)}">${ICONS.ban}${label}</span>`;
        }
        const me = tag.kind === 'collega' && tag.id === this.ctx.me ? ' ber-chip--me' : '';
        const changed = state.changed
          ? `<span class="ber-chip-changed" title="${esc(state.changed)}">gewijzigd</span>`
          : '';
        const cls = `ber-chip ber-chip--${tag.kind}${me}`;
        if (MARKABLE.has(tag.kind) && this.ctx.onTagClick) {
          const pressed = this.ctx.isMarked?.(tag) ? 'true' : 'false';
          return `<button type="button" class="${cls}" data-tag="${esc(
            JSON.stringify(tag),
          )}" aria-pressed="${pressed}">${label}${changed}</button>`;
        }
        return `<span class="${cls}">${label}${changed}</span>`;
      })
      .join('');
  }

  private onListClick(e: MouseEvent): void {
    const target = e.target as HTMLElement;
    const chip = target.closest<HTMLElement>('button.ber-chip');
    if (chip?.dataset.tag) {
      this.ctx.onTagClick?.(JSON.parse(chip.dataset.tag) as Tag);
      return;
    }
    const act = target.closest<HTMLElement>('.ber-act');
    const id = act?.closest<HTMLElement>('.ber-msg')?.dataset.id;
    const m = id ? this.view?.messages.find((x) => x.id === id) : undefined;
    if (!act || !m) return;
    const items: MenuItem[] = [{ icon: ICONS.reply, label: 'Reageer', run: () => this.reply(m) }];
    if (m.author === this.ctx.me) {
      items.push(
        { icon: ICONS.pen, label: 'Bewerken', run: () => this.edit(m) },
        { icon: ICONS.trash, label: 'Verwijderen', danger: true, run: () => this.remove(m) },
      );
    }
    void showCardMenu(act, items);
  }

  private reply(m: Message): void {
    this.cancelModes();
    this.replyTo = m.id;
    this.composer.startReply(this.nameOf(m.author), firstLine(m));
  }

  private edit(m: Message): void {
    this.cancelModes();
    this.editing = m.id;
    this.renderList();
    this.composer.startEdit(
      m.text,
      (m.tags ?? []).map((t) => shownTag(t, this.ctx.users)),
    );
  }

  private async remove(m: Message): Promise<void> {
    const message =
      'Dit bericht verwijderen? Collega’s zien daarna “Bericht verwijderd” op zijn plaats. Dit kun je niet ongedaan maken. De tekst blijft nog in de snapshots tot die verlopen, maar wordt daaruit nooit teruggezet.';
    const ok = this.ctx.confirm
      ? await this.ctx.confirm(message, 'Verwijderen')
      : await confirmDialog(message, {
          title: 'Bericht verwijderen',
          okLabel: 'Verwijderen',
          danger: true,
        });
    if (!ok) return;
    try {
      await this.api.berichtenDelete(this.ctx.thread, m.id);
    } catch (e) {
      this.flash(e);
      return;
    }
    if (this.editing === m.id || this.replyTo === m.id) {
      this.cancelModes();
      this.composer.reset();
    }
    await this.load();
  }

  private cancelModes(): void {
    const wasEditing = this.editing !== null;
    this.replyTo = null;
    this.editing = null;
    if (wasEditing && this.view) this.renderList();
  }

  private async submit(text: string, tags: Tag[]): Promise<boolean> {
    try {
      if (this.editing) {
        await this.api.berichtenEdit(this.ctx.thread, this.editing, { text, tags });
      } else {
        await this.api.berichtenPost(this.ctx.thread, { text, tags, quoteOf: this.replyTo });
      }
    } catch (e) {
      this.flash(e);
      return false;
    }
    this.replyTo = null;
    this.editing = null;
    await this.load();
    this.list.scrollTop = this.list.scrollHeight;
    return true;
  }

  /** A failed send or delete: the reason, in Dutch, under the list. */
  private flash(e: unknown): void {
    this.el.querySelector('.ber-error')?.remove();
    const p = document.createElement('p');
    p.className = 'ber-error';
    p.setAttribute('role', 'alert');
    p.textContent = userMessage(e);
    this.composer.el.before(p);
    setTimeout(() => p.remove(), 6000);
  }
}
