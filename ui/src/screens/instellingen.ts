// SPDX-License-Identifier: AGPL-3.0-or-later

// SCREEN: Instellingen (step 45, F-33, decisions 95, 114; rebuilt in step 53b, decisions 170-172,
// 179, board 109): the title where other tabs have theirs, the page menu in the filter column,
// the page right of it (max 900 px; Vakken, Secties and Combinaties 1060). The admin's pages: SCHOOL School, Secties,
// Cijfergemiddelden, Taxonomieën; GEGEVENS Snapshots, Onderhoud; PROGRAMMA Editor en AI. A
// sectievoorzitter or -secretaris (decisions 96, 116) gets Taxonomieën (their sectie), the
// combinations (step M3.3), Eindtermen, the leerlijn and a read-only Sectie page; a docent only
// Eindtermen and the leerlijn, to read (M5 decision 50). Settings are saved with the menu's save bar (no pencils, no Opslaan per
// page); actions (Herstellen…, Opruimen…, Opnieuw controleren, Map openen) act at once.

import { userMessage } from '../bridge/errors';
import type { MaatwerkApi } from '../bridge/api';
import { confirmDialog } from '../components/dialog';
import {
  ADMIN_SETTINGS,
  SECTIE_SETTINGS,
  settingsMenu,
  type SettingsItem,
  type SettingsMenu,
  type SettingsPage,
} from '../components/settings-menu';
import { Store as AppStore, type ActiveRole } from '../store';
import { setLeaveGuard } from '../shell/nav';
import type { Toast } from '../shell/toast';
import { el } from '../utils/dom';
import { instellingenPart, snapshotListCard, type InstellingenPageId } from './instellingen/form';
import { migrationCard } from './migration-list';
import { renderGegevens } from './instellingen/gegevens';
import { rapportenCard } from './instellingen/rapporten';
import { renderSchool } from './instellingen/school';
import { renderCombinaties } from './instellingen/combinaties';
import { renderEindtermen } from './instellingen/eindtermen';
import { renderLeerlijn } from './instellingen/leerlijn';
import { keuzeVersie } from './instellingen/per-lijst';
import { aantalPeriodes } from '../domain/periodes';
import { sectieNaam } from '../domain/vakken';
import { renderVakken } from './instellingen/vakken';
import { renderSectiebestuur, renderSectieOverview } from './instellingen/secties';
import { renderTaxonomieen } from './instellingen/taxonomieen';

type Api = Pick<
  MaatwerkApi,
  | 'listSnapshots'
  | 'migrationReport'
  | 'openDataFolder'
  | 'rapportenUsage'
  | 'rapportenCleanup'
  | 'validateDataFolder'
  | 'acceptStamp'
  | 'snapshotForFile'
  | 'restoreFromSnapshot'
  | 'vakCatalogue'
  | 'schoolUsage'
  | 'eindtermenCatalogus'
  | 'eindtermenLijst'
  | 'eindtermenGebruik'
  | 'onderwerpPlekken'
  | 'leerlijnLijst'
>;

interface Store {
  getActiveRole(): ActiveRole | null;
  getActiveSubject(): string | null;
  isAdminActive(): boolean;
  generation(): number;
  loadInstellingen(): Promise<Record<string, unknown> | null>;
  saveInstellingen(data: Record<string, unknown>, baseRev: number | undefined): Promise<unknown>;
}

export interface InstellingenDeps {
  api: Api;
  store: Store;
  toast: Toast;
  /** After "Herstellen uit snapshot" in Gegevenscontrole. */
  onRestored: (path: string) => void | Promise<void>;
}

/** The grey line under each page title (board 109). */
const INTRO = {
  school: 'Naam, schoolsoorten, periodes, logo en watermerk van de school.',
  vakken:
    'De vakken van de school, gekozen uit de vakcodetabel. Eén vak kan per schoolsoort een eigen ' +
    'wettelijke code hebben (biologie: 1018 op havo en vwo, 0191 op het vmbo). Onderbouwvakken ' +
    'staan niet in de tabel: die voeg je toe als eigen vak. Welk vak bij welke sectie hoort, ' +
    'regel je onder Secties.',
  secties:
    'Een sectie is waarvoor docenten inloggen. Ze bevat één of meer vakken; elk vak hoort bij ' +
    'precies één sectie. Voorzitter en secretaris wijzigen alle scores van de sectie; het ' +
    'gastaccount leest alles zonder pincode.',
  combinaties:
    'Wat je hier combineert, staat in Groepen, Leerlingen en Toetsen onder één kopje met één ' +
    'verzamelkaart, en is één keuze in de filters Schoolsoort en Vak. Een combinatie geldt in ' +
    'alle jaarlagen. Een groep die zelf meer schoolsoorten heeft (een havo/vwo-klas), blijft een ' +
    'eigen kopje. Alleen de beheerder, de voorzitter en de secretaris wijzigen dit.',
  eindtermen:
    'De domeinen en subdomeinen van het examenprogramma liggen vast. De sectie vult de onderwerpen ' +
    'in en maakt eigen domeinen voor stof die er niet in staat. Alles hier kun je in de leerlijn ' +
    'zetten en aan opdrachten en toetsvragen koppelen.',
  leerlijn: () =>
    'Welke onderwerpen je in welke jaarlaag en periode behandelt. Een hoofdstuk groepeert ' +
    `onderwerpen${aantalPeriodes(AppStore.getSchoolSync()) > 1 ? ' en mag over twee periodes lopen' : ''}. ` +
    'Komt een onderwerp later terug, dan staat het als herhaling.',
  gemiddelden:
    'Hoe het gemiddelde van een leerling wordt getoond, voor de hele school. Jaargemiddelde en ' +
    'SE-gemiddelde hebben elk een eigen instelling.',
  taxonomieen: 'Per vak: welke taxonomie voorop staat, en de teksten voor leerlingen.',
  snapshots:
    'Een zip van alle gegevens (zonder foto’s en rapporten) in de map snapshots. Beschermt ' +
    'tegen per ongeluk gewiste of overschreven gegevens; gebruik voor het verdwijnen van de ' +
    'hele map ook de versiegeschiedenis van OneDrive.',
  onderhoud: 'Controle van de gedeelde map en opruimen van afgedrukte rapporten.',
  programma: 'Instellingen voor de opdrachteneditor en de AI-assistent, voor alle docenten.',
  sectie: 'Wie de sectie bestuurt, het gastaccount en de docenten van het vak.',
};

const COMBINATIES = 'Combinatievakken / -groepen';
const LEERLIJN = 'Doorlopende leerlijn';

const revOf = (v: unknown) => (v as { _meta?: { rev?: number } } | null)?._meta?.rev;

/** The screen's head, as on the other tabs: the title. */
function screenHead(): HTMLElement {
  const head = el('div', 'screen-head');
  const header = el('div', 'screen-header screen-header--h32');
  header.append(el('h2', '', 'Instellingen'));
  head.append(header);
  return head;
}

let headObserver: ResizeObserver | null = null;

/** Shows the menu; leaving the tab with unsaved changes asks first. */
function mount(container: HTMLElement, menu: SettingsMenu): void {
  container.classList.add('screen--settings');
  const head = screenHead();
  container.replaceChildren(head, menu.element);
  // The menu sticks under the head, as the filter column does (shell/filter-bar.ts).
  const setTop = () => container.style.setProperty('--fs-top', `${head.offsetHeight}px`);
  setTop();
  // One observer for the screen: the previous mount's head is gone (review 1.0 n47).
  headObserver?.disconnect();
  headObserver = new ResizeObserver(setTop);
  headObserver.observe(head);
  setLeaveGuard(() => (menu.element.isConnected ? menu.resolveLeave() : Promise.resolve(true)));
}

/** Renders the screen into `container`. */
export async function renderInstellingen(
  container: HTMLElement,
  deps: InstellingenDeps,
): Promise<void> {
  const { api, store, toast } = deps;
  const bestuur = store.getActiveRole()?.bestuur;
  if (!store.isAdminActive()) {
    const role = store.getActiveRole();
    const sectie = bestuur ?? (role?.gast ? null : store.getActiveSubject());
    if (sectie) await renderSectieInstellingen(container, sectie, !!bestuur, deps);
    else container.replaceChildren();
    return;
  }

  /**
   * A page of `instellingen.json` fields. Opslaan writes the page's own fields over the newest
   * file, so another page saved meanwhile is no conflict (review 53b M1); it is one only when
   * this page's own fields changed on disk since the page was built.
   */
  const instellingenPage =
    (page: InstellingenPageId) =>
    async (body: HTMLElement): Promise<SettingsPage> => {
      let base = (await store.loadInstellingen()) ?? {};
      const part = instellingenPart(page, base);
      body.replaceChildren(...part.cards);
      if (page === 'snapshots') {
        const migration = await migrationCard(api);
        body.append(await snapshotListCard(api, toast), ...(migration ? [migration] : []));
      }
      const own = (v: Record<string, unknown>) => JSON.stringify(part.keys.map((k) => v[k]));
      return {
        async save() {
          const conflict = () =>
            toast(
              'De instellingen op deze pagina zijn intussen door iemand anders gewijzigd. Kies ' +
                'Annuleren om de nieuwste versie te laden.',
              'error',
            );
          let latest: Record<string, unknown>;
          try {
            latest = (await store.loadInstellingen()) ?? {};
          } catch (e) {
            toast(userMessage(e), 'error');
            return false;
          }
          if (own(latest) !== own(base)) {
            conflict();
            return false;
          }
          const result = part.collect(latest);
          if ('problem' in result) {
            toast(result.problem, 'error');
            // Once the page takes input again: it is inert while it saves (settings-menu.ts).
            requestAnimationFrame(() => result.input.focus());
            return false;
          }
          try {
            const saved = await store.saveInstellingen(result.data, revOf(latest));
            base = (saved as Record<string, unknown> | null) ?? result.data;
          } catch (e) {
            toast(
              (e as { code?: string }).code === 'conflict'
                ? 'De instellingen zijn intussen door iemand anders gewijzigd. Kies Annuleren ' +
                    'om de nieuwste versie te laden.'
                : userMessage(e),
              'error',
            );
            return false;
          }
          toast('Instellingen opgeslagen.', 'success');
          return true;
        },
      };
    };

  /** The pages that show the vakken and secties follow each other's changes. */
  const version = () => store.generation();
  /** The two that share the choice of the vak and schoolsoort follow that too. */
  const versionLijst = () => store.generation() + keuzeVersie();
  const items: SettingsItem[] = [
    {
      id: 'school',
      group: 'School',
      label: 'School',
      intro: INTRO.school,
      render: (b, ctx) => renderSchool(b, ctx),
    },
    {
      id: 'vakken',
      group: 'School',
      label: 'Vakken',
      intro: INTRO.vakken,
      version,
      render: (b) => renderVakken(b, api),
    },
    {
      id: 'secties',
      group: 'School',
      label: 'Secties',
      intro: INTRO.secties,
      version,
      render: (b, ctx) => renderSectiebestuur(b, api, ctx),
    },
    {
      id: 'combinaties',
      group: 'School',
      label: COMBINATIES,
      intro: INTRO.combinaties,
      version,
      render: (b) => renderCombinaties(b, api, null),
    },
    {
      id: 'eindtermen',
      group: 'School',
      label: 'Eindtermen',
      intro: INTRO.eindtermen,
      version: versionLijst,
      render: (b) => renderEindtermen(b, api, null, true),
    },
    {
      id: 'leerlijn',
      group: 'School',
      label: LEERLIJN,
      intro: INTRO.leerlijn,
      version: versionLijst,
      render: (b) => renderLeerlijn(b, api, null, true),
    },
    {
      id: 'gemiddelden',
      group: 'School',
      label: 'Cijfergemiddelden',
      intro: INTRO.gemiddelden,
      render: instellingenPage('gemiddelden'),
    },
    {
      id: 'taxonomieen',
      aliases: ['rtti'],
      group: 'School',
      label: 'Taxonomieën',
      intro: INTRO.taxonomieen,
      version,
      render: (b, ctx) => renderTaxonomieen(b, ctx),
    },
    {
      id: 'snapshots',
      group: 'Gegevens',
      needsFolder: true,
      label: 'Snapshots',
      intro: INTRO.snapshots,
      aliases: ['snapshot-list'],
      render: instellingenPage('snapshots'),
    },
    {
      id: 'onderhoud',
      group: 'Gegevens',
      needsFolder: true,
      label: 'Onderhoud',
      intro: INTRO.onderhoud,
      aliases: ['gegevens', 'rapporten'],
      render: async (b) => {
        b.replaceChildren();
        const check = renderGegevens(b, api, confirmDialog, deps.onRestored);
        b.append(rapportenCard(api, toast));
        await check;
      },
    },
    {
      id: 'programma',
      group: 'Programma',
      label: 'Editor en AI',
      intro: INTRO.programma,
      aliases: ['editor', 'ai'],
      render: instellingenPage('programma'),
    },
  ];
  // The demo has no data folder: no snapshots, folder check or rapport clean-up (decision 26).
  const shown = __MAATWERK_DEMO__ ? items.filter((i) => !i.needsFolder) : items;
  const menu = settingsMenu(ADMIN_SETTINGS, shown);
  mount(container, menu);
  await menu.ready;
}

/**
 * The Instellingen of a sectie: all of it for its voorzitter and secretaris (decisions 96, 116,
 * 179), Eindtermen and the leerlijn to read for its docenten.
 */
async function renderSectieInstellingen(
  container: HTMLElement,
  vak: string,
  bestuur: boolean,
  { api, store }: InstellingenDeps,
): Promise<void> {
  const group = `Sectie ${sectieNaam(vak).toLowerCase()}`;
  const version = () => store.generation() + keuzeVersie();
  const lijsten: SettingsItem[] = [
    {
      id: 'eindtermen',
      group,
      label: 'Eindtermen',
      intro: INTRO.eindtermen,
      version,
      render: (b) => renderEindtermen(b, api, vak, bestuur),
    },
    {
      id: 'leerlijn',
      group,
      label: LEERLIJN,
      intro: INTRO.leerlijn,
      version,
      render: (b) => renderLeerlijn(b, api, vak, bestuur),
    },
  ];
  const alles: SettingsItem[] = [
    {
      id: 'taxonomieen',
      aliases: ['rtti'],
      group,
      label: 'Taxonomieën',
      intro: INTRO.taxonomieen,
      render: (b, ctx) => renderTaxonomieen(b, ctx, { sectie: vak }),
    },
    {
      id: 'combinaties',
      group,
      label: COMBINATIES,
      intro: INTRO.combinaties,
      version: () => store.generation(),
      render: (b) => renderCombinaties(b, api, vak),
    },
    ...lijsten,
    {
      id: 'sectie',
      group,
      label: 'Sectie',
      intro: INTRO.sectie,
      render: (b) => renderSectieOverview(b, vak),
    },
  ];
  const menu = settingsMenu(SECTIE_SETTINGS, bestuur ? alles : lijsten);
  mount(container, menu);
  await menu.ready;
}
