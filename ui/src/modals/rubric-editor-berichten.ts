// SPDX-License-Identifier: AGPL-3.0-or-later

// Berichten in Rubric bewerken (step 53, user 2026-12-09): the rubric's thread (as the preview
// panel), as a side panel next to the editor. A `#` categorie chip scrolls to that categorie's
// card. A new rubric or a copy has no thread yet, so no button.

import { rubricThreadContext } from '../components/berichten/rubric';
import { berichtenButtonHtml, wireSidePanel } from '../components/berichten/side-panel';
import { rubricThreadId } from '../domain/berichten';
import type { Rubric } from '../domain/rubric';
import { Store } from '../store';

export const RUBRIC_BERICHTEN_BUTTON_HTML = berichtenButtonHtml('rubric-berichten');

/** Whether the editor shows the button: a saved rubric, not the gast. */
export const rubricHasBerichten = (saved: Rubric | null): saved is Rubric =>
  !!saved && !Store.isGast();

/**
 * Wires the button; call in the editor's `onShow`. `saved` is the rubric as on disk (the
 * thread's title and `#` list); `cardOf` finds a categorie's card in the editor now.
 */
export function wireRubricBerichten(
  el: HTMLElement,
  saved: Rubric,
  cardOf: (categorieId: string) => HTMLElement | null,
): void {
  const btn = el.querySelector<HTMLButtonElement>('#rubric-berichten');
  const body = el.querySelector<HTMLElement>('.rubric-body');
  const me = Store.getActiveUser()?.id;
  if (!btn) return;
  if (!body || !me) {
    btn.remove();
    return;
  }
  wireSidePanel({
    btn,
    dlg: el.closest<HTMLElement>('.dlg') ?? el,
    after: body,
    className: 'rubric-ber-side',
    thread: rubricThreadId(saved.id),
    context: async () => ({
      ...(await rubricThreadContext(saved, me)),
      onTagClick: (tag) => {
        if (tag.kind === 'categorie') cardOf(tag.id)?.scrollIntoView({ block: 'nearest' });
      },
    }),
  });
}
