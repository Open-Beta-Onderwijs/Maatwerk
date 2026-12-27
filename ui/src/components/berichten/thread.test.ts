// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// The berichten thread (step 48, design section 2) on a fake bridge: the list, the Nieuw
// divider, own and deleted messages, quotes, the ⋮ menu, the composer with chips and the keys.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { backendError } from '../../bridge/errors';
import type { Message, MessageInput, ThreadView } from '../../bridge/api';
import { TAG_MARK, type Suggestion } from '../../domain/berichten';
import type { User } from '../../store/types';
import { BerichtenThread, type ThreadApi, type ThreadContext } from './thread';

const T = 'toets_2025-2026_t1';

function fakeApi(messages: Message[], lastRead: string | null = null) {
  let n = 0;
  const api = {
    berichtenThread: vi.fn(async (): Promise<ThreadView> => ({
      thread: T,
      title: 'H1',
      vak: 'nat',
      po: false,
      messages: messages.map((m) => ({ ...m })),
      lastRead,
      unread: messages.filter((m) => m.author !== 'me' && !m.deleted).length,
      unreadIds: messages
        .filter((m) => m.author !== 'me' && !m.deleted && (!lastRead || m.createdAt > lastRead))
        .map((m) => m.id),
      linked: ['me', 'jan'],
    })),
    berichtenPost: vi.fn(async (_t: string, input: MessageInput): Promise<Message> => {
      const m: Message = {
        id: `z${++n}`,
        author: 'me',
        createdAt: new Date().toISOString(),
        text: input.text,
        tags: input.tags ?? [],
        quoteOf: input.quoteOf ?? null,
      };
      messages.push(m);
      return m;
    }),
    berichtenEdit: vi.fn(async (_t: string, id: string, input: MessageInput) => {
      const m = messages.find((x) => x.id === id)!;
      Object.assign(m, { text: input.text, tags: input.tags, editedAt: new Date().toISOString() });
      return m;
    }),
    berichtenDelete: vi.fn(async (_t: string, id: string) => {
      const m = messages.find((x) => x.id === id)!;
      Object.assign(m, { text: '', tags: [], deleted: true });
      return m;
    }),
    berichtenMarkRead: vi.fn(async () => new Date().toISOString()),
  } satisfies ThreadApi;
  return api;
}

const users = new Map<string, User>([
  ['me', { id: 'me', voornaam: 'Mila', achternaam: 'Smit', afkorting: 'SMI' }],
  ['jan', { id: 'jan', voornaam: 'Jan', achternaam: 'de Vries', afkorting: 'VRI' }],
]);

const SUGG: Suggestion[] = [
  {
    kind: 'vraag',
    id: 'q3',
    label: '3',
    sub: '4 pt · T1',
    section: 'Vragen',
    maxPoints: 4,
    rtti: 'T1',
  },
  { kind: 'leerling', id: '7', label: 'Sem van den Dekker', sub: '3a', section: 'Leerlingen' },
];

function ctx(extra: Partial<ThreadContext> = {}): ThreadContext {
  return {
    thread: T,
    kind: 'toets',
    title: 'H1',
    badge: { exam: { type: 'pta' }, code: 'H4A01' },
    audience: 'Docenten van 3a nat, sectie nat en wie getagd is',
    me: 'me',
    users,
    suggestions: (t) =>
      SUGG.filter((s) => (t === '#' ? s.kind === 'vraag' : s.kind === 'leerling')),
    ...extra,
  };
}

const msg = (id: string, author: string, at: string, extra: Partial<Message> = {}): Message => ({
  id,
  author,
  createdAt: at,
  text: `tekst ${id}`,
  tags: [],
  ...extra,
});

/** The threads of the running test; destroyed after it, as their owner does in the app. */
const mounted: BerichtenThread[] = [];

async function mount(messages: Message[], lastRead: string | null = null, extra = {}) {
  const api = fakeApi(messages, lastRead);
  const thread = new BerichtenThread(ctx(extra), api);
  mounted.push(thread);
  document.body.append(thread.el);
  await thread.load();
  return { api, thread, el: thread.el };
}

/** Types `text` at the end of the input and fires `input`. */
function type(el: HTMLElement, text: string): HTMLElement {
  const input = el.querySelector<HTMLElement>('.ber-input')!;
  const sel = window.getSelection()!;
  let r = sel.rangeCount ? sel.getRangeAt(0) : null;
  if (!r || !input.contains(r.startContainer)) {
    r = document.createRange();
    r.selectNodeContents(input);
    r.collapse(false);
  }
  const node = document.createTextNode(text);
  r.insertNode(node);
  r.setStartAfter(node);
  r.collapse(true);
  sel.removeAllRanges();
  sel.addRange(r);
  input.dispatchEvent(new Event('input'));
  return input;
}

const key = (target: HTMLElement, k: string, shiftKey = false) =>
  target.dispatchEvent(new KeyboardEvent('keydown', { key: k, shiftKey, bubbles: true }));

const flush = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  vi.useRealTimers();
});
afterEach(() => {
  mounted.splice(0).forEach((t) => t.destroy());
  document.body.replaceChildren();
  vi.useRealTimers();
});

describe('BerichtenThread', () => {
  it('destroy leaves no timer behind, also right after the input lost the focus', async () => {
    const { el, thread } = await mount([]);
    vi.useFakeTimers();
    const input = el.querySelector<HTMLElement>('.ber-input')!;
    input.dispatchEvent(new FocusEvent('blur'));
    expect(vi.getTimerCount()).toBe(1);
    thread.destroy();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('shows the header, own and deleted messages, quotes and the Nieuw divider', async () => {
    const { el, api } = await mount(
      [
        msg('a', 'jan', '2026-12-04T09:00:00.000Z'),
        msg('b', 'me', '2026-12-05T09:00:00.000Z', { quoteOf: 'a' }),
        msg('c', 'jan', '2026-12-05T10:00:00.000Z', { text: '', deleted: true }),
        msg('d', 'jan', '2026-12-05T11:00:00.000Z', { quoteOf: 'c' }),
      ],
      '2026-12-05T09:30:00.000Z',
    );
    expect(el.querySelector('.ber-title')!.textContent).toBe('Berichten');
    expect(el.querySelector('.ber-audience')!.textContent).toContain('sectie nat');
    expect(el.querySelector('.ber-list')!.getAttribute('role')).toBe('log');
    const own = el.querySelector('.ber-msg--own')!;
    expect(own.querySelector('.ber-name')!.textContent).toBe('Jij · Mila Smit');
    expect(own.querySelector('.ber-quote')!.textContent).toContain('Jan de Vries');
    expect(own.querySelector('.ber-quote')!.textContent).toContain('tekst a');
    const deleted = el.querySelector('.ber-msg--deleted')!;
    expect(deleted.textContent).toContain('Bericht verwijderd');
    expect(deleted.querySelector('.ber-act')).toBeNull();
    expect(el.querySelector('[data-id="d"] .ber-quote')!.textContent).toContain(
      'Jan de Vries · Bericht verwijderd',
    );
    // The divider sits above d: the first message by someone else after lastRead (the deleted
    // c is never unread).
    const divider = el.querySelector('.ber-new')!;
    expect(divider.nextElementSibling!.getAttribute('data-id')).toBe('d');
    expect(divider.textContent).toBe('Nieuw · 1 bericht');
    expect(api.berichtenMarkRead).toHaveBeenCalledWith(T);
    expect(el.querySelectorAll('.ber-day').length).toBe(2);
  });

  it('renders tags as chips: me filled, # as buttons that report the click, removed struck', async () => {
    const onTagClick = vi.fn();
    const { el } = await mount(
      [
        msg('a', 'jan', '2026-12-05T09:00:00.000Z', {
          text: `${TAG_MARK} kijk ${TAG_MARK} en ${TAG_MARK}`,
          tags: [
            { kind: 'collega', id: 'me', label: 'M. Smit (SMI)' },
            { kind: 'vraag', id: 'q3', label: '3' },
            { kind: 'leerling', id: '9', label: 'Weg Leerling' },
          ],
        }),
      ],
      null,
      {
        onTagClick,
        tagState: (t: { kind: string }) =>
          t.kind === 'leerling' ? { removed: 'Leerling verwijderd' } : {},
      },
    );
    expect(el.querySelector('.ber-chip--me')!.textContent).toBe('@Mila Smit'); // the current full name, not the saved label (decision 165)
    const q = el.querySelector<HTMLButtonElement>('button.ber-chip--vraag')!;
    expect(q.textContent).toBe('#3');
    q.click();
    expect(onTagClick).toHaveBeenCalledWith({ kind: 'vraag', id: 'q3', label: '3' });
    const removed = el.querySelector('.ber-chip--removed')!;
    expect(removed.textContent).toBe('&Weg Leerling');
    expect(removed.getAttribute('title')).toBe('Leerling verwijderd');
  });

  it('Enter sends, Shift+Enter keeps a line; an empty input sends nothing', async () => {
    const { el, api } = await mount([]);
    expect(el.querySelector('.ber-empty')!.textContent).toContain('Nog geen berichten');
    const input = el.querySelector<HTMLElement>('.ber-input')!;
    key(input, 'Enter');
    expect(api.berichtenPost).not.toHaveBeenCalled();
    type(el, 'Regel een');
    key(input, 'Enter', true);
    type(el, 'regel twee');
    key(input, 'Enter');
    await flush();
    await flush();
    expect(api.berichtenPost).toHaveBeenCalledWith(T, {
      text: 'Regel een\nregel twee',
      tags: [],
      quoteOf: null,
    });
    expect(input.textContent).toBe('');
    expect(el.querySelector('.ber-msg--own .ber-text')!.textContent).toBe('Regel een\nregel twee');
  });

  it('a trigger opens the list; Enter inserts the chip and the message keeps the tag', async () => {
    const { el, api } = await mount([]);
    const input = type(el, 'Zie #');
    const list = el.querySelector<HTMLElement>('.ber-sugg')!;
    expect(list.hidden).toBe(false);
    expect(input.getAttribute('aria-expanded')).toBe('true');
    expect(list.querySelectorAll('[role="option"]').length).toBe(1);
    key(input, 'Enter');
    expect(list.hidden).toBe(true);
    expect(input.querySelector('.ber-chip--vraag')!.textContent).toBe('#3');
    type(el, 'graag');
    key(input, 'Enter');
    await flush();
    expect(api.berichtenPost).toHaveBeenCalledWith(T, {
      text: `Zie ${TAG_MARK} graag`,
      tags: [{ kind: 'vraag', id: 'q3', label: '3', maxPoints: 4, rtti: 'T1' }],
      quoteOf: null,
    });
  });

  it('no list for a@b, "Geen resultaten" for an unknown query, Escape closes then closes the panel', async () => {
    const onClose = vi.fn();
    const { el } = await mount([], null, { onClose });
    const list = el.querySelector<HTMLElement>('.ber-sugg')!;
    const input = type(el, 'a&b');
    expect(list.hidden).toBe(true);
    input.replaceChildren();
    type(el, '&zzz');
    expect(list.textContent).toContain('Geen resultaten voor “zzz”');
    key(input, 'Escape');
    expect(list.hidden).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
    key(input, 'Escape');
    expect(onClose).toHaveBeenCalled();
  });

  it('the menu: Reageer for all, Bewerken and Verwijderen only for own messages', async () => {
    const { el, api } = await mount([
      msg('a', 'jan', '2026-12-05T09:00:00.000Z'),
      msg('b', 'me', '2026-12-05T10:00:00.000Z'),
    ]);
    const labels = async (id: string) => {
      el.querySelector<HTMLButtonElement>(`[data-id="${id}"] .ber-act`)!.click();
      await flush();
      const items = [...document.querySelectorAll('.exam-menu [role="menuitem"]')].map((b) =>
        b.textContent!.trim(),
      );
      return items;
    };
    expect(await labels('a')).toEqual(['Reageer']);
    expect(await labels('b')).toEqual(['Reageer', 'Bewerken', 'Verwijderen']);
    // Reageer: the bar, then the reply carries quoteOf.
    document.querySelector<HTMLButtonElement>('.exam-menu [role="menuitem"]')!.click();
    expect(el.querySelector('.ber-bar')!.textContent).toContain('Reageer op');
    const input = type(el, 'Eens');
    key(input, 'Enter');
    await flush();
    expect(api.berichtenPost).toHaveBeenLastCalledWith(T, { text: 'Eens', tags: [], quoteOf: 'b' });
  });

  it('Bewerken fills the input with the chips and saves; Escape cancels', async () => {
    const { el, api } = await mount([
      msg('b', 'me', '2026-12-05T10:00:00.000Z', {
        text: `Over ${TAG_MARK}`,
        tags: [{ kind: 'vraag', id: 'q3', label: '3' }],
      }),
    ]);
    el.querySelector<HTMLButtonElement>('[data-id="b"] .ber-act')!.click();
    await flush();
    [...document.querySelectorAll<HTMLButtonElement>('.exam-menu [role="menuitem"]')]
      .find((b) => b.textContent!.includes('Bewerken'))!
      .click();
    const input = el.querySelector<HTMLElement>('.ber-input')!;
    expect(input.querySelector('.ber-chip--vraag')!.textContent).toBe('#3');
    expect(el.querySelector('.ber-msg--editing')).not.toBeNull();
    expect(el.querySelector('.ber-send')!.getAttribute('aria-label')).toBe('Opslaan');
    key(input, 'Escape');
    expect(el.querySelector('.ber-msg--editing')).toBeNull();
    expect(input.textContent).toBe('');
    // Again, and save.
    el.querySelector<HTMLButtonElement>('[data-id="b"] .ber-act')!.click();
    await flush();
    [...document.querySelectorAll<HTMLButtonElement>('.exam-menu [role="menuitem"]')]
      .find((b) => b.textContent!.includes('Bewerken'))!
      .click();
    type(el, ' klopt');
    key(input, 'Enter');
    await flush();
    expect(api.berichtenEdit).toHaveBeenCalledWith(T, 'b', {
      text: `Over ${TAG_MARK} klopt`,
      tags: [{ kind: 'vraag', id: 'q3', label: '3' }],
    });
  });

  it('an opdracht thread has no & button or trigger', async () => {
    const { el } = await mount([], null, { kind: 'opdracht' });
    const buttons = [...el.querySelectorAll('.ber-trigger')].map((b) => b.textContent);
    expect(buttons).toEqual(['@ Collega', '# Observatie']);
    type(el, '&');
    expect(el.querySelector<HTMLElement>('.ber-sugg')!.hidden).toBe(true);
  });

  it('Verwijderen asks first: Annuleren keeps the message, OK deletes it', async () => {
    const confirm = vi.fn(async () => false);
    const { el, api } = await mount([msg('b', 'me', '2026-12-05T10:00:00.000Z')], null, {
      confirm,
    });
    const remove = async () => {
      el.querySelector<HTMLButtonElement>('[data-id="b"] .ber-act')!.click();
      await flush();
      [...document.querySelectorAll<HTMLButtonElement>('.exam-menu [role="menuitem"]')]
        .find((b) => b.textContent!.includes('Verwijderen'))!
        .click();
      await flush();
      await flush();
    };
    await remove();
    expect(confirm).toHaveBeenCalledWith(
      expect.stringContaining('Dit bericht verwijderen?'),
      'Verwijderen',
    );
    expect(api.berichtenDelete).not.toHaveBeenCalled();
    confirm.mockResolvedValue(true);
    await remove();
    expect(api.berichtenDelete).toHaveBeenCalledWith(T, 'b');
    expect(el.querySelector('.ber-msg--deleted')!.textContent).toContain('Bericht verwijderd');
  });

  it('two quick reloads: an older answer that arrives last is not rendered (review 1.0 n55)', async () => {
    const { el, api, thread } = await mount([msg('a', 'jan', '2026-12-04T09:00:00.000Z')]);
    const view = await api.berichtenThread();
    const older = { ...view, messages: [...view.messages] };
    const newer = {
      ...view,
      messages: [...view.messages, msg('b', 'jan', '2026-12-05T09:00:00.000Z')],
    };
    let resolveOlder!: (v: ThreadView) => void;
    api.berichtenThread
      .mockImplementationOnce(() => new Promise<ThreadView>((r) => (resolveOlder = r)))
      .mockImplementationOnce(async () => newer);
    const first = thread.load();
    await thread.load();
    resolveOlder(older);
    await first;
    expect(el.querySelector('[data-id="b"]')).not.toBeNull();
  });

  it("a failed load or send shows Dutch text, never the backend's own (55b.1)", async () => {
    const { el, api, thread } = await mount([msg('a', 'jan', '2026-12-04T09:00:00.000Z')]);
    const io = backendError('io', 'cannot open C:/data/berichten/t1.json');
    api.berichtenPost.mockRejectedValueOnce(io);
    type(el, 'Hallo');
    el.querySelector<HTMLElement>('.ber-send')!.click();
    await vi.waitFor(() => expect(el.querySelector('.ber-error')).not.toBeNull());
    expect(el.querySelector('.ber-error')!.textContent).toMatch(/^Het bestand kon niet worden/);
    api.berichtenThread.mockRejectedValueOnce(io);
    await thread.load();
    expect(el.querySelector('.ber-empty')!.textContent).toContain(
      'De berichten konden niet geladen worden: Het bestand kon niet worden gelezen',
    );
  });
});
