// SPDX-License-Identifier: AGPL-3.0-or-later

// The Opdracht preview (design spec 4.17, board 58, PLAN-2 decision 47): the shared preview panel
// (components/preview-panel, step 51) with the opdracht's rendered pages. Top bar (backlog
// "Preview top bar icons"): Kopiëren (Kopieer naar… for a Gast, Kopiëren naar mijn vak for
// another vak's), Afdrukken, Openen in editor (own vak only) and Berichten (own vak, not a Gast).
// User, 2026-12-08: the buttons follow the ⋮ menu (Openen in editor, Bewerken, Kopiëren,
// Afdrukken), then the version part (switch A | B | C and "+ Versie" where the session may edit);
// Berichten sits on the right next to ✕; the pages carry "<naam> · Versie B" as their title (decision 151).

import * as Sync from '../../sync';
import { opdrachtThreadContext } from '../../components/berichten/opdracht';
import {
  PreviewPanel,
  type PreviewButton,
  type PreviewVersions,
} from '../../components/preview-panel/panel';
import { opdrachtThreadId } from '../../domain/berichten';
import { versionName } from '../../domain/versies';
import { Store } from '../../store';
import { ICONS } from '../../utils/icons';
import { opdMetaLine, type OpdFields } from './card';

/** What the panel needs from the screen. */
export interface PreviewHost {
  opdracht(id: string): OpdFields | undefined;
  copy(id: string): void;
  print(id: string): void;
  openInEditor(id: string): void;
  /** Opdracht bewerken. */
  edit(id: string): void;
  /** The session may change this opdracht (its vak, decision 136); else the panel is read-only. */
  owns(id: string): boolean;
  /** The version part of `id` (its group in scope), or null for a lone opdracht. */
  versions(id: string): PreviewVersions | null;
  addVersion(id: string): void;
  /** The switch showed `id`: its group's card shows it. */
  versionShown(id: string): void;
  /** The panel closed on `id`. */
  closed(id: string): void;
}

let host: PreviewHost | null = null;

function headMeta(o: OpdFields): string {
  const jls = (o.jaarlagen ?? []).map(Number).sort((a, b) => a - b);
  return [opdMetaLine(o), jls.length ? `jaarlagen ${jls.join(', ')}` : '']
    .filter(Boolean)
    .join(' · ');
}

/** The copy button: the gast's "Kopieer naar…", else a copy into the own vak (decision 136). */
function copyLabel(own: boolean): string {
  if (Store.isGast()) return 'Kopieer naar…';
  return own ? 'Kopiëren' : 'Kopiëren naar mijn vak';
}

const owns = (o: OpdFields): boolean => host?.owns(o.id) ?? true;

const panel = new PreviewPanel<OpdFields>({
  screen: 'opdrachten',
  listId: 'opdracht-list',
  panelId: 'opd-preview',
  cardAttr: 'data-opd-card',
  noun: 'de opdracht',
  foot: 'Voorbeeld · gegenereerd uit de opdracht (Typst)',
  item: (id) => host?.opdracht(id),
  meta: headMeta,
  render: async (o) => (await window.maatwerk.renderAssignmentSvg(o.id, versionName(o))).pages,
  buttons: (o): PreviewButton[] => [
    ...(owns(o)
      ? [
          { action: 'editor', icon: ICONS.editor, label: 'Openen in editor', write: true },
          { action: 'edit', icon: ICONS.pen, label: 'Bewerken', write: true },
        ]
      : []),
    { action: 'copy', icon: ICONS.copy, label: copyLabel(owns(o)) },
    { action: 'print', icon: ICONS.print, label: 'Afdrukken' },
  ],
  run: (action, o) => {
    if (action === 'copy') host?.copy(o.id);
    else if (action === 'print') host?.print(o.id);
    else if (action === 'editor') host?.openInEditor(o.id);
    else if (action === 'edit') host?.edit(o.id);
    else if (action === 'add-version') host?.addVersion(o.id);
  },
  versions: (o) => host?.versions(o.id) ?? null,
  versionShown: (id) => host?.versionShown(id),
  closed: (id) => host?.closed(id),
  thread: (o) =>
    owns(o) && !Store.isGast()
      ? { id: opdrachtThreadId(o.id), context: (me) => opdrachtThreadContext(o, me) }
      : null,
});

/** Forget rendered pages (one opdracht, or all); the editor calls it when it closes. */
export function forgetPreviews(id?: string): void {
  panel.forget(id);
}

// A colleague who changes only the Typst source leaves `opdracht.json` (and its rev) alone: the
// pages are stale all the same, and an open preview renders them again (review 34).
Sync.on('opdrachtTyp', (ev) => {
  if (ev.id) forgetPreviews(ev.id);
});

/** Opens the preview of `id`, switches to it, or (the same card again) closes it. */
export function togglePreview(id: string, h: PreviewHost, byKeyboard = false): void {
  host = h;
  panel.toggle(id, byKeyboard);
}

export function closePreview(): void {
  panel.close();
}

/** After the list was drawn again: keep the preview on its opdracht if still listed. */
export function restorePreview(h: PreviewHost): void {
  host = h;
  panel.restore();
}

/** The id whose preview is open, or null. */
export function previewOpen(): string | null {
  return panel.open();
}
