// SPDX-License-Identifier: AGPL-3.0-or-later

// SCREEN: Instellingen (step 45, F-33, decisions 95, 114): a settings menu (category list left,
// the item right). The admin's items: School, Secties, Cijfergemiddelden; Snapshots, Aanwezige
// snapshots, Gegevenscontrole, Afgedrukte rapporten; Editor, AI-assistent. The items stored in
// `instellingen.json` share one "Opslaan" in the header, shown while one of them is open.
// A sectievoorzitter or -secretaris login (decisions 96, 116) gets the same menu with RTTI uitleg
// (their vak) and a read-only Sectie item.

import type { MaatwerkApi } from '../bridge/api';
import { confirmDialog } from '../components/dialog';
import { settingsMenu, type SettingsItem } from '../components/settings-menu';
import type { ActiveRole } from '../store';
import type { Toast } from '../shell/toast';
import { el } from '../utils/dom';
import { instellingenForm, snapshotListCard } from './instellingen/form';
import { renderGegevens } from './instellingen/gegevens';
import { rapportenCard } from './instellingen/rapporten';
import { renderRttiUitleg } from './instellingen/rtti-uitleg';
import { renderSchool } from './instellingen/school';
import { renderSectiebestuur, renderSectieOverview } from './instellingen/secties';

type Api = Pick<
  MaatwerkApi,
  | 'listSnapshots'
  | 'openDataFolder'
  | 'rapportenUsage'
  | 'rapportenCleanup'
  | 'validateDataFolder'
  | 'acceptStamp'
  | 'snapshotForFile'
  | 'restoreFromSnapshot'
>;

interface Store {
  getActiveRole(): ActiveRole | null;
  isAdminActive(): boolean;
  loadInstellingen(): Promise<Record<string, unknown> | null>;
  saveInstellingen(data: Record<string, unknown>, baseRev: number | undefined): Promise<unknown>;
}

/** The menu keys of the admin's and the sectiebestuur's Instellingen (`rememberSettingsItem`). */
export const ADMIN_MENU = 'instellingen-admin';
export const SECTIE_MENU = 'instellingen-sectie';

/** Items whose fields live in `instellingen.json` (saved with "Opslaan"). */
const FORM_ITEMS = new Set(['snapshots', 'editor', 'ai', 'gemiddelden']);

export interface InstellingenDeps {
  api: Api;
  store: Store;
  toast: Toast;
  /** After "Herstellen uit snapshot" in Gegevenscontrole. */
  onRestored: (path: string) => void | Promise<void>;
}

/** Renders the screen into `container`. */
export async function renderInstellingen(
  container: HTMLElement,
  deps: InstellingenDeps,
): Promise<void> {
  const { api, store, toast } = deps;
  const bestuur = store.getActiveRole()?.bestuur;
  if (!store.isAdminActive()) {
    if (bestuur) await renderSectieInstellingen(container, bestuur);
    else container.replaceChildren();
    return;
  }
  const instellingen = await store.loadInstellingen();
  const baseRev = (instellingen?._meta as { rev?: number } | undefined)?.rev;
  const form = instellingenForm(instellingen);

  // "Opslaan" top right of the screen (spec 4.9).
  const header = el('div', 'screen-header');
  const save = el('button', 'btn btn--primary', 'Opslaan') as HTMLButtonElement;
  save.id = 'inst-save';
  const headerActions = el('div', 'header-actions');
  headerActions.append(save);
  header.append(el('h2', '', 'Instellingen'), headerActions);

  const put = (card: HTMLElement) => (body: HTMLElement) => void body.replaceChildren(card);
  const items: SettingsItem[] = [
    { id: 'school', group: 'School', label: 'School', render: (b) => renderSchool(b) },
    { id: 'secties', group: 'School', label: 'Secties', render: renderSectiebestuur },
    {
      id: 'gemiddelden',
      group: 'School',
      label: 'Cijfergemiddelden',
      render: put(form.gemiddelden),
    },
    { id: 'rtti', group: 'School', label: 'RTTI uitleg', render: (b) => renderRttiUitleg(b) },
    { id: 'snapshots', group: 'Gegevens', label: 'Snapshots', render: put(form.snapshots) },
    {
      id: 'snapshot-list',
      group: 'Gegevens',
      label: 'Aanwezige snapshots',
      render: async (b) => b.replaceChildren(await snapshotListCard(api, toast)),
    },
    {
      id: 'gegevens',
      group: 'Gegevens',
      label: 'Gegevenscontrole',
      render: (b) => renderGegevens(b, api, confirmDialog, deps.onRestored),
    },
    {
      id: 'rapporten',
      group: 'Gegevens',
      label: 'Afgedrukte rapporten',
      render: (b) => b.replaceChildren(rapportenCard(api, toast)),
    },
    { id: 'editor', group: 'Programma', label: 'Editor', render: put(form.editor) },
    { id: 'ai', group: 'Programma', label: 'AI-assistent', render: put(form.ai) },
  ];
  const menu = settingsMenu(ADMIN_MENU, items, {
    onSelect: (id) => save.classList.toggle('hidden', !FORM_ITEMS.has(id)),
  });
  save.classList.toggle('hidden', !FORM_ITEMS.has(menu.selected()));
  container.replaceChildren(header, menu.element);

  save.addEventListener('click', async () => {
    const result = form.collect();
    if ('problem' in result) {
      toast(result.problem, 'error');
      await menu.select(result.item);
      result.input.focus();
      return;
    }
    save.disabled = true;
    try {
      await store.saveInstellingen(result.data, baseRev);
      toast('Instellingen opgeslagen.', 'success');
    } catch (e) {
      toast(
        (e as { code?: string }).code === 'conflict'
          ? 'De instellingen zijn intussen door iemand anders gewijzigd en worden opnieuw geladen.'
          : e instanceof Error
            ? e.message
            : String(e),
        'error',
      );
    }
    await renderInstellingen(container, deps);
  });
  await menu.ready;
}

/** The sectievoorzitter's or -secretaris' Instellingen (decisions 96, 116): their own vak only. */
async function renderSectieInstellingen(container: HTMLElement, vak: string): Promise<void> {
  const header = el('div', 'screen-header');
  header.append(el('h2', '', 'Instellingen'));
  const menu = settingsMenu(SECTIE_MENU, [
    { id: 'rtti', label: 'RTTI uitleg', render: (b) => renderRttiUitleg(b, { vak }) },
    { id: 'sectie', label: 'Sectie', render: (b) => renderSectieOverview(b, vak) },
  ]);
  container.replaceChildren(header, menu.element);
  await menu.ready;
}
