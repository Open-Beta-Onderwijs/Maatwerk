// SPDX-License-Identifier: AGPL-3.0-or-later

// What Instellingen › Eindtermen and Doorlopende leerlijn share: the choice of the sectie (admin),
// the vak and the schoolsoort, and around the page of that list who may draw. Only the newest
// render of a pane draws, and the page hears when a colleague changes one of its files.

import { userMessage } from '../../bridge/errors';
import type { MaatwerkApi } from '../../bridge/api';
import { reportSave } from '../../components/button';
import type { EindtermenCatalogus, EindtermenVraag, LijstStand } from '../../domain/eindtermen';
import { currentSchoolYear } from '../../domain/ids';
import { SCHOOLSOORTEN } from '../../domain/schoolsoort';
import type { Vak } from '../../domain/types';
import { sectieKeys, sectieNaam, vakkenOf } from '../../domain/vakken';
import { isReadOnly } from '../../services/read-only';
import { Store, type School } from '../../store';
import * as Sync from '../../sync';
import { h } from '../../utils/dom';

type LijstApi = Pick<MaatwerkApi, 'eindtermenCatalogus' | 'eindtermenLijst'>;

/** What was looked at last, on either page: the other one follows. */
const gekozen = { sectie: '', vak: '', soort: '', programma: '' };
let keuzes = 0;
/** Goes up with every choice; part of the `version` of both pages in the settings menu. */
export const keuzeVersie = (): number => keuzes;
function kiesLijst(keuze: Partial<typeof gekozen>): void {
  Object.assign(gekozen, keuze);
  keuzes++;
}

/**
 * The programme whose plan is shown: the one that `id` picks, else what was picked before, else the
 * newest. Undefined for a vak without any.
 */
export function kiesProgramma<P extends { id: string }>(
  programmas: readonly P[],
  id?: string,
): P | undefined {
  if (id !== undefined) kiesLijst({ programma: id });
  return programmas.find((p) => p.id === gekozen.programma) ?? programmas.at(-1);
}

/** The schoolsoorten of a vak that share one list, with that list or why it did not open. */
interface Soort {
  soorten: string[];
  stand: LijstStand | null;
  fout: unknown;
}

/** `Vwo & gymnasium`. */
export const soortNaam = (soorten: readonly string[]): string =>
  soorten.map((s, i) => (i ? klein(s) : s)).join(' & ');
export const klein = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** A list that did not open: the schoolsoorten that normally share one. */
const PAREN: Partial<Record<string, string>> = { Gymnasium: 'Vwo', 'Vmbo-tl': 'Vmbo-gl' };

export async function laadSoorten(
  api: Pick<LijstApi, 'eindtermenLijst'>,
  vak: string,
  v: Vak,
): Promise<Soort[]> {
  const schooljaar = currentSchoolYear();
  const soorten = SCHOOLSOORTEN.filter((s) => v.schoolsoorten.includes(s));
  const read = await Promise.allSettled(
    soorten.map((schoolsoort) => api.eindtermenLijst({ vak, schoolsoort, schooljaar })),
  );
  const out = new Map<string, Soort>();
  soorten.forEach((s, i) => {
    const r = read[i]!;
    const stand = r.status === 'fulfilled' ? r.value : null;
    const key = stand ? stand.id : `fout:${PAREN[s] ?? s}`;
    const group = out.get(key);
    if (group) group.soorten.push(s);
    else out.set(key, { soorten: [s], stand, fout: r.status === 'rejected' ? r.reason : null });
  });
  return [...out.values()];
}

/** A segmented control; its buttons keep the focus over a redraw (`data-f`). */
export function segment(
  naam: string,
  opties: readonly (readonly [value: string, label: string])[],
  nu: string,
  kies: (value: string) => void,
  laadt: () => boolean = () => false,
): HTMLElement {
  return h(
    'div',
    { class: 'segmented et-segment', role: 'group', 'aria-label': naam },
    ...opties.map(([value, label]) =>
      h(
        'button',
        {
          type: 'button',
          class: 'segmented__opt',
          'aria-pressed': String(value === nu),
          'data-f': `${naam}:${value}`,
          // Also back to what is shown, while another choice still loads.
          onclick: () => (value !== nu || laadt()) && kies(value),
        },
        label,
      ),
    ),
  );
}

/** What a page is made from. */
export interface LijstKeuze {
  school: School;
  sectie: string;
  vraag: EindtermenVraag;
  vak: Vak;
  /** The schoolsoorten that share the list. */
  soorten: string[];
  /** `Wiskunde B · vwo & gymnasium`. */
  titel: string;
  catalogus: EindtermenCatalogus;
  stand: LijstStand;
  /** The controls, to stay on top of the page. */
  kop: HTMLElement;
  /** May change it. */
  mag: boolean;
  /** Renders the pane again; the focus to `data-f` after it. */
  opnieuw(focus?: string): Promise<void>;
}

/** The page of one list. */
export interface LijstPagina {
  /** The files whose changes it hears of. */
  readonly paden: readonly string[];
  teken(): void;
  /** Reads the newest files and draws. */
  ververs(): Promise<void>;
  collega(wie: string, pad: string): void;
  /** `school.json` changed. */
  schoolGewijzigd?(): void;
  stop(): void;
}

/** What stands on the page when a file does not open. */
export const nietGeopend = (zin: string, fout: unknown, own: string | null): HTMLElement =>
  h(
    'div',
    { class: 'inst-notice', role: 'alert' },
    h(
      'span',
      {},
      `${zin} ${userMessage(fout)} ` +
        (own
          ? 'Vraag de beheerder om hulp.'
          : 'Kijk bij Onderhoud wat er mis is; via Snapshots kun je een eerdere versie terugzetten.'),
    ),
  );

/** Ends the previous page's subscription in the same pane. */
const eind = new WeakMap<HTMLElement, () => void>();
/** The newest render of a pane; an older one that is still loading draws nothing. */
const beurt = new WeakMap<HTMLElement, symbol>();

/**
 * Renders the pane; `own` is the sectie of the login, null for the admin (who picks one). `maak`
 * gives the page of the chosen list, or an element that says why there is none.
 */
export async function renderPerLijst(
  body: HTMLElement,
  api: LijstApi,
  own: string | null,
  wijzigt: boolean,
  maak: (k: LijstKeuze) => LijstPagina | HTMLElement | Promise<LijstPagina | HTMLElement>,
): Promise<void> {
  const deze = Symbol();
  beurt.set(body, deze);
  const nieuwste = () => beurt.get(body) === deze;
  // From before the first read: what a colleague saves while the page loads counts too.
  let p: LijstPagina | null = null;
  const gewijzigd = new Set<string>();
  const off = Sync.on('other', (ev) => {
    if (!body.isConnected) return stop();
    if (!p) gewijzigd.add(ev.relPath);
    else if (p.paden.includes(ev.relPath))
      void Sync.changedByName(ev).then((wie) => p?.collega(wie, ev.relPath));
  });
  const offSchool = Sync.on('school', () => {
    if (body.isConnected) p?.schoolGewijzigd?.();
  });
  const stop = () => {
    off();
    offSchool();
    p?.stop();
  };
  /** Before the first drawing: until then the page that was there goes on, and is told of changes. */
  const neemOver = (): boolean => {
    if (!nieuwste()) {
      off();
      offSchool();
      return false;
    }
    eind.get(body)?.();
    eind.set(body, stop);
    return true;
  };

  const school = (await Store.loadSchool()) ?? {};
  const secties = sectieKeys(school);
  if (!own && !secties.includes(gekozen.sectie)) gekozen.sectie = secties[0] ?? '';
  const sectie = own ?? gekozen.sectie;
  const vakken = vakkenOf(sectie, school);
  const [vak, vakData] = vakken.find(([k]) => k === gekozen.vak) ?? vakken[0] ?? [];
  const soorten = vak !== undefined && vakData ? await laadSoorten(api, vak, vakData) : [];
  const soort = soorten.find((s) => s.soorten.includes(gekozen.soort)) ?? soorten[0];

  const opnieuw = (focus?: string) => {
    const klaar = renderPerLijst(body, api, own, wijzigt, maak);
    const mijn = beurt.get(body);
    return klaar.then(() => {
      if (focus && beurt.get(body) === mijn) zoek(focus)?.focus();
    }, reportSave);
  };
  const zoek = (f: string) =>
    [...body.querySelectorAll<HTMLElement>('[data-f]')].find((x) => x.dataset.f === f);

  const mag = wijzigt && !isReadOnly();
  const kies = h(
    'select',
    { id: 'et-sectie', 'data-no-dirty': '' },
    ...secties.map((k) => h('option', { value: k }, sectieNaam(k, school))),
  );
  kies.value = sectie;
  kies.addEventListener('change', () => {
    kiesLijst({ sectie: kies.value });
    void opnieuw().then(() => body.querySelector<HTMLElement>('#et-sectie')?.focus());
  });
  const kop = h(
    'div',
    { class: 'et-kop' },
    !own &&
      h(
        'span',
        { class: 'vakken-bar' },
        h('label', { for: 'et-sectie', class: 'combi-sectie__label' }, 'Sectie'),
        kies,
      ),
    vakken.length > 1 &&
      segment(
        'Vak',
        vakken.map(([k, v]) => [k, v.naam] as const),
        vak ?? '',
        (value) => {
          kiesLijst({ vak: value });
          void opnieuw(`Vak:${value}`);
        },
        () => !nieuwste(),
      ),
    soort &&
      segment(
        'Schoolsoort',
        soorten.map((s) => [s.soorten[0]!, soortNaam(s.soorten)] as const),
        soort.soorten[0]!,
        (value) => {
          kiesLijst({ soort: value });
          void opnieuw(`Schoolsoort:${value}`);
        },
        () => !nieuwste(),
      ),
    !mag && h('span', { class: 'et-pil et-lezen' }, 'Alleen lezen'),
  );

  const toon = (el: HTMLElement) => {
    if (neemOver()) body.replaceChildren(kop, el);
  };
  const melding = (text: string) => toon(h('p', { class: 'et-leeg' }, text));
  if (vak === undefined || !vakData)
    return melding('Deze sectie heeft nog geen vakken. De beheerder regelt dat onder Secties.');
  if (!soort)
    return melding(
      `${vakData.naam} heeft nog geen schoolsoorten. De beheerder regelt dat onder Vakken.`,
    );
  const welke = klein(soortNaam(soort.soorten));
  if (!soort.stand)
    return toon(
      nietGeopend(
        `De eindtermen van ${vakData.naam} (${welke}) kunnen niet worden geopend.`,
        soort.fout,
        own,
      ),
    );

  const vraag: EindtermenVraag = {
    vak,
    schoolsoort: soort.soorten[0]!,
    schooljaar: currentSchoolYear(),
  };
  const gemaakt = await maak({
    school,
    sectie,
    vraag,
    vak: vakData,
    soorten: soort.soorten,
    titel: `${vakData.naam} · ${welke}`,
    catalogus: await api.eindtermenCatalogus(vraag),
    stand: soort.stand,
    kop,
    mag,
    opnieuw,
  });
  if (gemaakt instanceof HTMLElement) return toon(gemaakt);
  if (!neemOver()) return gemaakt.stop();
  p = gemaakt;
  p.teken();
  if (p.paden.some((x) => gewijzigd.has(x))) await p.ververs();
}
