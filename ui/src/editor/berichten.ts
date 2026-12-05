// SPDX-License-Identifier: AGPL-3.0-or-later

// Berichten in the Opdrachten-editor (step 48, design 3.3, A): a "BERICHT" section under the AI
// rail with a speech-bubble button and the unread pill, and the right column with the tabs
// AI-assistent | Berichten. One is shown at a time; the AI chat keeps its state while Berichten
// is open. The rail buttons and the tabs select the same thing. The iframe has no bridge: every
// call goes to the main window (modals/editor-berichten.ts), always for this opdracht's thread.

import { BerichtenThread, type ThreadApi } from '../components/berichten/thread';
import { pillText, unreadAria, type Tag } from '../domain/berichten';
import type { User } from '../store/types';
import { ICONS } from '../utils/icons';
import { ask, askConfirm, onAppMessage } from './bridge';
import { closeAfterSave } from './save';
import type { BerichtenMethod, EditorBerichtenContext } from './protocol';

const call = <T>(method: BerichtenMethod, ...args: unknown[]): Promise<T> =>
  ask<T, 'maatwerk-berichten'>('maatwerk-berichten', { method, args });

const api: ThreadApi = {
  berichtenThread: () => call('thread'),
  berichtenPost: (_t, input) => call('post', input),
  berichtenEdit: (_t, id, input) => call('edit', id, input),
  berichtenDelete: (_t, id) => call('delete', id),
  berichtenMarkRead: () => call('markRead'),
};

const listeners = new Set<() => void>();
const anyListeners = new Set<() => void>();
onAppMessage((data) => {
  const type = (data as { type?: unknown } | null)?.type;
  if (type === 'maatwerk-berichten-changed') listeners.forEach((l) => l());
  if (type === 'maatwerk-berichten-any') anyListeners.forEach((l) => l());
});

/**
 * The message button in the header (step 48b, design 4: 36 px): the unread count of every
 * thread; a click saves, closes the editor and opens the main window's message menu (as the
 * avatar does for the user menu).
 */
function initHeaderButton(): () => void {
  const btn = document.getElementById('editor-ber-btn');
  if (!btn) return () => {};
  btn.classList.remove('hidden');
  const refresh = async () => {
    const n = await call<number>('unreadAll').catch(() => 0);
    btn.querySelector<HTMLElement>('.ber-pill')!.textContent = pillText(n);
    btn.setAttribute('aria-label', unreadAria(n));
  };
  btn.addEventListener('click', () => void closeAfterSave('editor-berichten'));
  anyListeners.add(() => void refresh());
  listeners.add(() => void refresh());
  void refresh();
  return () => void refresh();
}

function tabsHtml(active: 'ai' | 'ber'): string {
  const tab = (key: 'ai' | 'ber', label: string, pill = '') =>
    `<button type="button" role="tab" class="ber-tab${active === key ? ' is-active' : ''}"
      data-tab="${key}" aria-selected="${active === key}">${label}${pill}</button>`;
  return `<div class="ber-tabs" role="tablist" aria-label="Rechterkolom">${tab('ai', 'AI-assistent')}${tab(
    'ber',
    'Berichten',
    '<span class="ber-pill" aria-hidden="true"></span>',
  )}</div>`;
}

/** Builds the rail section, the column and the tabs. Nothing for a Gast or without a user. */
export async function initBerichten(): Promise<void> {
  const aiRail = document.getElementById('ai-rail');
  const aiPanel = document.getElementById('ai-panel');
  if (!aiRail || !aiPanel) return;
  const ctx = await call<EditorBerichtenContext | null>('context').catch(() => null);
  if (!ctx) return;
  const refreshHeader = initHeaderButton();

  // The AI rail and the BERICHT section share one column.
  const side = document.createElement('div');
  side.id = 'side-rail';
  aiRail.before(side);
  const berRail = document.createElement('nav');
  berRail.id = 'ber-rail';
  berRail.setAttribute('aria-label', 'Berichten');
  berRail.innerHTML = `<span class="ai-rail-label">BERICHT</span>
    <button type="button" class="ai-rail-btn ber-rail-btn" aria-pressed="false"
      aria-label="${unreadAria(0)}" title="Berichten">${ICONS.message}<span class="ber-pill" aria-hidden="true"></span></button>`;
  side.append(aiRail, berRail);
  const railBtn = berRail.querySelector<HTMLButtonElement>('.ber-rail-btn')!;

  const berPanel = document.createElement('section');
  berPanel.id = 'ber-panel';
  berPanel.setAttribute('aria-label', 'Berichten');
  berPanel.hidden = true;
  berPanel.innerHTML = tabsHtml('ber');
  aiPanel.after(berPanel);
  // The AI column shows the same tabs while Berichten can be chosen from it.
  const aiTabs = document.createElement('div');
  aiTabs.innerHTML = tabsHtml('ai');
  const aiTabBar = aiTabs.firstElementChild as HTMLElement;
  aiPanel.querySelector('#ai-panel-resize')?.after(aiTabBar);

  let view: BerichtenThread | null = null;
  let aiHiddenByUs = false;
  let selfChange = false;
  let unread = 0;

  const aiAvailable = () => !aiRail.hidden;
  const render = () => {
    const open = !berPanel.hidden;
    railBtn.setAttribute('aria-pressed', String(open));
    railBtn.classList.toggle('is-selected', open);
    railBtn.setAttribute('aria-label', unreadAria(unread));
    for (const pill of document.querySelectorAll<HTMLElement>(
      '#ber-rail .ber-pill, .ber-tab .ber-pill',
    ))
      pill.textContent = pillText(unread);
    berPanel.querySelector<HTMLElement>('.ber-tabs')!.hidden = !aiAvailable();
    aiTabBar.hidden = !aiAvailable();
  };
  const refreshUnread = async () => {
    if (!berPanel.hidden) return;
    unread = await call<number>('unread').catch(() => 0);
    render();
  };
  const setPanels = (fn: () => void) => {
    selfChange = true;
    fn();
    selfChange = false;
    render();
    // The preview's own ResizeObserver refits it (a second refit here looped in WebKit).
  };

  const users = new Map(ctx.users.map((u) => [u.id, u as User]));
  const showBer = async () => {
    setPanels(() => {
      aiHiddenByUs = !aiPanel.hidden;
      aiPanel.hidden = true;
      berPanel.hidden = false;
    });
    if (!view) {
      view = new BerichtenThread(
        {
          thread: '', // the main window always uses this opdracht's thread
          kind: 'opdracht',
          title: ctx.title,
          audience: ctx.audience,
          me: ctx.me,
          users,
          header: false,
          roleOf: (id, linked) => {
            const role = ctx.roles[id] ?? '';
            return role === 'getagd' && linked.includes(id) ? '' : role;
          },
          suggestions: (t) => (t === '@' ? ctx.colleagues : ctx.observaties),
          tagState: (tag: Tag) => {
            if (tag.kind === 'collega')
              return users.get(tag.id) && users.get(tag.id)!.actief !== false
                ? {}
                : { removed: 'Deze collega werkt hier niet meer' };
            if (tag.kind === 'observatie' && !ctx.obsIds.includes(tag.id))
              return { removed: 'Deze observatie hoort niet meer bij de opdracht' };
            return {};
          },
          onClose: () => hideBer(true),
          confirm: (message, okLabel) => askConfirm(message, { okLabel, danger: true }),
          onRead: () => {
            unread = 0;
            render();
            refreshHeader();
          },
          subscribe: (changed) => {
            listeners.add(changed);
            return () => listeners.delete(changed);
          },
        },
        api,
      );
      berPanel.append(view.el);
    }
    await view.load();
    view.focus();
  };
  const hideBer = (showAi: boolean) => {
    // Gone while hidden, as the drawer's (review 48 M3): a hidden view would mark every new
    // message read on the watcher's reload.
    view?.destroy();
    view?.el.remove();
    view = null;
    setPanels(() => {
      berPanel.hidden = true;
      if (showAi && aiHiddenByUs) aiPanel.hidden = false;
      aiHiddenByUs = false;
    });
    void refreshUnread();
    railBtn.focus();
  };
  const showAi = () => {
    if (aiHiddenByUs) return hideBer(true);
    // No conversation open yet: the first assistant's button opens one.
    aiRail.querySelector<HTMLButtonElement>('.ai-rail-btn:not(.is-missing)')?.click();
  };

  railBtn.addEventListener('click', () => (berPanel.hidden ? void showBer() : hideBer(true)));
  for (const bar of [berPanel.querySelector('.ber-tabs')!, aiTabBar]) {
    bar.addEventListener('click', (e) => {
      const tab = (e.target as HTMLElement).closest<HTMLElement>('[data-tab]');
      if (tab?.dataset.tab === 'ber' && berPanel.hidden) void showBer();
      if (tab?.dataset.tab === 'ai' && !berPanel.hidden) showAi();
    });
  }
  // The open assistant's own rail button while Berichten covers it: back to that chat (its
  // click would otherwise close the conversation).
  aiRail.addEventListener(
    'click',
    (e) => {
      const btn = (e.target as HTMLElement).closest('.ai-rail-btn.is-selected');
      if (!btn || berPanel.hidden) return;
      e.stopPropagation();
      e.preventDefault();
      hideBer(true);
    },
    true,
  );
  // The AI panel opened by itself (another assistant chosen): Berichten steps aside.
  new MutationObserver(() => {
    if (selfChange) return;
    if (!aiPanel.hidden && !berPanel.hidden) {
      aiHiddenByUs = false;
      view?.destroy();
      view?.el.remove();
      view = null;
      setPanels(() => (berPanel.hidden = true));
      void refreshUnread();
    }
    render();
  }).observe(aiPanel, { attributes: true, attributeFilter: ['hidden'] });
  new MutationObserver(render).observe(aiRail, { attributes: true, attributeFilter: ['hidden'] });
  listeners.add(() => void refreshUnread());
  render();
  await refreshUnread();
}
