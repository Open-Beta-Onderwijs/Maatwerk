// SPDX-License-Identifier: AGPL-3.0-or-later

// The Rubric preview (step 51b, decision 129): the shared preview panel (components/preview-panel)
// with the empty rubric's pages (the same Typst code as Afdrukken). Top bar: Dupliceren
// (Kopieer naar… for a Gast), Afdrukken, Bewerken and Berichten (not for a Gast; the thread
// `rubric_<id>`).

import { rubricThreadContext } from '../../components/berichten/rubric';
import { PreviewPanel, type PreviewButton } from '../../components/preview-panel/panel';
import { rubricThreadId } from '../../domain/berichten';
import type { Rubric } from '../../domain/rubric';
import { buildRubricPrintData } from '../../domain/rubric-print';
import { Store } from '../../store';
import { ICONS } from '../../utils/icons';
import { rubricMetaLine } from './card';

/** What the panel needs from the screen. */
export interface RubricPreviewHost {
  rubric(id: string): Rubric | undefined;
  /** Dupliceren, or the gast's Kopieer naar…. */
  copy(r: Rubric): void;
  print(r: Rubric): void;
  edit(r: Rubric): void;
}

let host: RubricPreviewHost | null = null;

/** "Havo, Vwo · Natuurkunde · 17 punten + 4 bonus · jaarlagen 3, 4". */
export function rubricPreviewMeta(r: Rubric): string {
  const jls = r.jaarlagen.map(Number).sort((a, b) => a - b);
  return [rubricMetaLine(r), jls.length ? `jaarlagen ${jls.join(', ')}` : '']
    .filter(Boolean)
    .join(' · ');
}

/** The top bar's buttons: the ⋮ menu's order (user, 2026-12-08); Berichten is on the right. */
export function rubricPreviewButtons(gast: boolean): PreviewButton[] {
  if (gast)
    return [
      { action: 'copy', icon: ICONS.copy, label: 'Kopieer naar…' },
      { action: 'print', icon: ICONS.print, label: 'Afdrukken' },
    ];
  return [
    { action: 'edit', icon: ICONS.pen, label: 'Bewerken', write: true },
    { action: 'copy', icon: ICONS.copy, label: 'Dupliceren', write: true },
    { action: 'print', icon: ICONS.print, label: 'Afdrukken' },
  ];
}

const panel = new PreviewPanel<Rubric>({
  screen: 'rubrics',
  listId: 'rubric-list',
  panelId: 'rubric-preview',
  cardAttr: 'data-rubric-id',
  noun: 'de rubric',
  foot: 'Voorbeeld · de rubric zonder scores, zoals bij Afdrukken',
  item: (id) => host?.rubric(id),
  meta: rubricPreviewMeta,
  render: async (r) =>
    (
      await window.maatwerk.renderRubricSvg(
        buildRubricPrintData(r) as unknown as Record<string, unknown>,
      )
    ).pages,
  buttons: () => rubricPreviewButtons(Store.isGast()),
  run: (action, r) => {
    if (action === 'copy') host?.copy(r);
    else if (action === 'print') host?.print(r);
    else if (action === 'edit') host?.edit(r);
  },
  thread: (r) =>
    Store.isGast()
      ? null
      : { id: rubricThreadId(r.id), context: (me) => rubricThreadContext(r, me) },
});

/** Opens the preview of `id`, switches to it, or (the same card again) closes it. */
export function toggleRubricPreview(id: string, h: RubricPreviewHost, byKeyboard = false): void {
  host = h;
  panel.toggle(id, byKeyboard);
}

export function closeRubricPreview(): void {
  panel.close();
}

/** After the list was drawn again: keep the preview on its rubric if still listed. */
export function restoreRubricPreview(h: RubricPreviewHost): void {
  host = h;
  panel.restore();
}

/** The id whose preview is open, or null. */
export function rubricPreviewOpen(): string | null {
  return panel.open();
}
