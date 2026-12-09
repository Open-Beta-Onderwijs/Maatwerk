// SPDX-License-Identifier: AGPL-3.0-or-later

// SCREEN: Instellingen (step 45, F-33, decisions 95, 114): a settings menu (category list left,
// the item right). The admin's items: School, Secties, Cijfergemiddelden; Snapshots, Aanwezige
// snapshots, Gegevenscontrole, Afgedrukte rapporten; Editor, AI-assistent. The items stored in
// `instellingen.json` share one "Opslaan" in the header, shown while one of them is open.
// A sectievoorzitter or -secretaris login (decisions 96, 116) gets the same menu with RTTI uitleg
// (their vak) and a read-only Sectie item.

import { setBusy } from '../components/button';
import type { MaatwerkApi } from '../bridge/api';
import { confirmDialog } from '../components/dialog';
import {
  ADMIN_SETTINGS,
  SECTIE_SETTINGS,
  settingsMenu,
  type SettingsItem,
} from '../components/settings-menu';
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
  const revOf = (v: unknown) => (v as { _meta?: { rev?: number } } | null)?._meta?.rev;
  const instellingen = await store.loadInstellingen();
  let baseRev = revOf(instellingen);
  let form = instellingenForm(instellingen);

  // "Opslaan" top right of the screen (spec 4.9).
  const header = el('div', 'screen-header');
  const save = el('button', 'btn btn--primary', 'Opslaan') as HTMLButtonElement;
  save.id = 'inst-save';
  const headerActions = el('div', 'header-actions');
  headerActions.append(save);
  header.append(el('h2', '', 'Instellingen'), headerActions);

  // The four instellingen.json items show the current form (rebuilt after a conflict).
  type FormItem = 'snapshots' | 'editor' | 'ai' | 'gemiddelden';
  const put = (id: FormItem) => (body: HTMLElement) => void body.replaceChildren(form[id]);
  const items: SettingsItem[] = [
    { id: 'school', group: 'School', label: 'School', render: (b) => renderSchool(b) },
    { id: 'secties', group: 'School', label: 'Secties', render: renderSectiebestuur },
    {
      id: 'gemiddelden',
      group: 'School',
      label: 'Cijfergemiddelden',
      render: put('gemiddelden'),
    },
    { id: 'rtti', group: 'School', label: 'RTTI uitleg', render: (b) => renderRttiUitleg(b) },
    { id: 'snapshots', group: 'Gegevens', label: 'Snapshots', render: put('snapshots') },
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
    { id: 'editor', group: 'Programma', label: 'Editor', render: put('editor') },
    { id: 'ai', group: 'Programma', label: 'AI-assistent', render: put('ai') },
  ];
  const menu = settingsMenu(ADMIN_SETTINGS, items, {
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
    setBusy(save, true);
    try {
      // The panes stay as they are (review 45 M1: a rebuild dropped unsaved RTTI text or an
      // open School edit); only the version to save over moves on.
      const saved = await store.saveInstellingen(result.data, baseRev);
      baseRev = revOf(saved) ?? baseRev;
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
      // Only the four instellingen.json items reload; the other panes keep what is typed.
      const fresh = await store.loadInstellingen();
      baseRev = revOf(fresh);
      form = instellingenForm(fresh);
      for (const id of FORM_ITEMS) menu.pane(id)?.replaceChildren(form[id as FormItem]);
    } finally {
      setBusy(save, false);
    }
  });
  await menu.ready;
}

/** The sectievoorzitter's or -secretaris' Instellingen (decisions 96, 116): their own vak only. */
async function renderSectieInstellingen(container: HTMLElement, vak: string): Promise<void> {
  const header = el('div', 'screen-header');
  header.append(el('h2', '', 'Instellingen'));
  const menu = settingsMenu(SECTIE_SETTINGS, [
    { id: 'rtti', label: 'RTTI uitleg', render: (b) => renderRttiUitleg(b, { vak }) },
    { id: 'sectie', label: 'Sectie', render: (b) => renderSectieOverview(b, vak) },
  ]);
  container.replaceChildren(header, menu.element);
  await menu.ready;
}
