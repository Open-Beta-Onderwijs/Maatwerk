// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › Eindtermen (step M5.5, boards 139 and 141 A): the domeinen of the examenprogramma,
// which are fixed, with the onderwerpen and own domeinen of the sectie. The voorzitter and
// secretaris change their own sectie, the admin picks one, a docent reads (M5 decision 50). Every
// change saves at once, on the newest file. `eindtermen-kaarten.ts` draws the cards.

import { userMessage } from '../../bridge/errors';
import type { MaatwerkApi } from '../../bridge/api';
import { reportSave, runSave } from '../../components/button';
import type {
  EindtermenActie,
  EindtermenGebruik,
  EindtermenGewijzigd,
  EindtermenLijst,
  EindtermenVraag,
  LijstStand,
} from '../../domain/eindtermen';
import { bladen, catalogusBladen, lijstVan, live } from '../../domain/eindtermen-lijst';
import { currentSchoolYear } from '../../domain/ids';
import { SCHOOLSOORTEN } from '../../domain/schoolsoort';
import type { Vak } from '../../domain/types';
import { sectieKeys, sectieNaam, vakkenOf } from '../../domain/vakken';
import { openEigenDomein } from '../../modals/eindtermen/domein';
import { heeftInhoud, openKopieren, type KopieBron } from '../../modals/eindtermen/kopieren';
import { openLaden } from '../../modals/eindtermen/laden';
import { meldingTekst } from '../../modals/eindtermen/meldingen';
import type { VakBladen } from '../../modals/eindtermen/onderwerp';
import { aantal, magOpslaan } from '../../modals/eindtermen/pagina';
import { openWijzigingen } from '../../modals/eindtermen/wijzigingen';
import { isReadOnly } from '../../services/read-only';
import { toast } from '../../shell/toast';
import { Store } from '../../store';
import * as Sync from '../../sync';
import { h } from '../../utils/dom';
import { cardButton } from './card';
import { domeinKaarten, type Kaarten } from './eindtermen-kaarten';

export type EindtermenApi = Pick<
  MaatwerkApi,
  'eindtermenCatalogus' | 'eindtermenLijst' | 'eindtermenGebruik'
>;

/** What was looked at last. */
const gekozen = { sectie: '', vak: '', soort: '' };
/** Per list the domeinen that are open. */
const open = new Map<string, Set<string>>();

/** The schoolsoorten of a vak that share one list, with that list or why it did not open. */
interface Soort {
  soorten: string[];
  stand: LijstStand | null;
  fout: unknown;
}

const soortNaam = (soorten: readonly string[]): string =>
  soorten.map((s, i) => (i ? s.charAt(0).toLowerCase() + s.slice(1) : s)).join(' & ');
/** A number stays on the line of its word. */
const NBSP = String.fromCharCode(160);
const klein = (s: string): string => s.charAt(0).toLowerCase() + s.slice(1);

/** A list that did not open: the schoolsoorten that normally share one. */
const PAREN: Partial<Record<string, string>> = { Gymnasium: 'Vwo', 'Vmbo-tl': 'Vmbo-gl' };

async function laadSoorten(api: EindtermenApi, vak: string, v: Vak): Promise<Soort[]> {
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
function segment(
  naam: string,
  opties: readonly (readonly [value: string, label: string])[],
  nu: string,
  kies: (value: string) => void,
  laadt: () => boolean,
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

/** Ends the previous page's subscription in the same pane. */
const eind = new WeakMap<HTMLElement, () => void>();
/** The newest render of a pane; an older one that is still loading draws nothing. */
const beurt = new WeakMap<HTMLElement, symbol>();

/** Renders the page; `own` is the sectie of the login, null for the admin (who picks one). */
export async function renderEindtermen(
  body: HTMLElement,
  api: EindtermenApi,
  own: string | null,
  wijzigt: boolean,
): Promise<void> {
  const deze = Symbol();
  beurt.set(body, deze);
  const nieuwste = () => beurt.get(body) === deze;
  // From before the first read: what a colleague saves while the page loads counts too.
  let p: Pagina | null = null;
  const gewijzigd = new Set<string>();
  const off = Sync.on('other', (ev) => {
    if (!body.isConnected) return stop();
    if (!p) gewijzigd.add(ev.relPath);
    else if (ev.relPath === pathOf(p)) void Sync.changedByName(ev).then((wie) => p?.collega(wie));
  });
  const stop = () => {
    off();
    p?.stop();
  };
  /** Before the first drawing: until then the page that was there goes on, and is told of changes. */
  const neemOver = (): boolean => {
    if (!nieuwste()) {
      off();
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
    const klaar = renderEindtermen(body, api, own, wijzigt);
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
    gekozen.sectie = kies.value;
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
          gekozen.vak = value;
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
          gekozen.soort = value;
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
  if (!soort.stand)
    return toon(
      h(
        'div',
        { class: 'inst-notice', role: 'alert' },
        h(
          'span',
          {},
          `De eindtermen van ${vakData.naam} (${klein(soortNaam(soort.soorten))}) kunnen niet worden geopend. ${userMessage(soort.fout)} ` +
            (own
              ? 'Vraag de beheerder om hulp.'
              : 'Kijk bij Onderhoud wat er mis is; via Snapshots kun je een eerdere versie terugzetten.'),
        ),
      ),
    );

  const vraag: EindtermenVraag = {
    vak,
    schoolsoort: soort.soorten[0]!,
    schooljaar: currentSchoolYear(),
  };
  const catalogus = await api.eindtermenCatalogus(vraag);
  if (!neemOver()) return;
  p = new Pagina(
    body,
    api,
    kop,
    { school, sectie, vraag, vakNaam: vakData.naam, soortNaam: klein(soortNaam(soort.soorten)) },
    mag,
    catalogus,
    soort.stand,
    opnieuw,
  );
  p.teken();
  if (gewijzigd.has(pathOf(p))) await p.ververs();
}

const pathOf = (p: Pagina): string => `eindtermen/${p.stand.id}.json`;

interface Welke {
  school: Kaarten['school'];
  sectie: string;
  vraag: EindtermenVraag;
  vakNaam: string;
  soortNaam: string;
}

class Pagina implements Kaarten {
  readonly school;
  readonly sectie;
  readonly vraag;
  readonly titel: string;
  lijst!: EindtermenLijst;
  bladen!: Kaarten['bladen'];
  open!: Set<string>;
  info: string | null = null;
  erbij: string | null = null;
  erbijTekst = '';
  private stil = h('p', { class: 'et-stil', role: 'status' });
  private wie: string | null = null;
  /** `data-f` of the control that opened the window. */
  private van = '';
  /** Another page has taken the pane: a save that ends now draws nothing here. */
  private gestopt = false;

  constructor(
    private readonly body: HTMLElement,
    private readonly api: EindtermenApi,
    private readonly kop: HTMLElement,
    private readonly welke: Welke,
    readonly mag: boolean,
    readonly catalogus: Kaarten['catalogus'],
    public stand: LijstStand,
    private readonly opnieuw: (focus?: string) => Promise<void>,
  ) {
    this.school = welke.school;
    this.sectie = welke.sectie;
    this.vraag = welke.vraag;
    this.titel = `${welke.vakNaam} · ${welke.soortNaam}`;
    this.zet(stand);
    this.open = open.get(stand.id) ?? new Set(this.eersteOpen());
    open.set(stand.id, this.open);
    body.addEventListener('click', this.onthoud, true);
  }

  private onthoud = (e: Event): void => {
    const f = (e.target as Element).closest<HTMLElement>('[data-f]')?.dataset.f;
    if (f) this.van = f;
  };

  stop(): void {
    this.gestopt = true;
    this.body.removeEventListener('click', this.onthoud, true);
  }

  private zet(stand: LijstStand): void {
    const known = new Set(this.lijst?.domeinen.map((d) => d.id));
    this.stand = stand;
    this.lijst = lijstVan(stand);
    // An own domein that comes in shows what is in it.
    if (this.open) for (const d of this.lijst.domeinen) if (!known.has(d.id)) this.open.add(d.id);
    this.bladen = bladen(this.catalogus, this.lijst, stand.nummers);
  }

  /** At first: the own domeinen, and the first domein of the programme that has something. */
  private eersteOpen(): string[] {
    const used = new Set(live(this.lijst.onderwerpen).map((o) => o.onder));
    const vast = catalogusBladen(this.catalogus);
    const eerste = vast.find((b) => used.has(b.id)) ?? vast[0];
    return [...(eerste ? [eerste.domein.id] : []), ...live(this.lijst.domeinen).map((d) => d.id)];
  }

  teken(): void {
    if (this.gestopt) return;
    if (!this.body.isConnected && this.body.childElementCount) return;
    const focus = document.activeElement;
    const f = focus instanceof HTMLElement && this.body.contains(focus) ? focus.dataset.f : null;
    const veld = focus instanceof HTMLInputElement && f === 'erbij' ? focus : null;
    const cursor = veld && ([veld.selectionStart, veld.selectionEnd] as const);
    const tekst = this.mag ? meldingTekst(this, klein(this.welke.vakNaam)) : null;
    this.body.replaceChildren(
      this.kop,
      ...(this.wie ? [this.collegaBalk(this.wie)] : []),
      ...(tekst ? [this.meldingBalk(tekst)] : []),
      this.balk(),
      ...domeinKaarten(this),
      ...(this.mag
        ? [
            h(
              'div',
              {},
              h(
                'button',
                {
                  type: 'button',
                  class: 'et-plus et-plus--domein',
                  'data-f': 'eigen-domein',
                  onclick: () => openEigenDomein(this),
                },
                '+ Eigen domein',
              ),
            ),
          ]
        : []),
      this.stil,
    );
    if (f) this.focus(f);
    // Who types while a save ends goes on where the cursor was.
    const nu = document.activeElement;
    if (cursor && nu instanceof HTMLInputElement && nu.value === veld.value)
      nu.setSelectionRange(...cursor);
  }

  focus(f: string): boolean {
    if (this.gestopt) return false;
    const el = [...this.body.querySelectorAll<HTMLElement>('[data-f]')].find(
      (x) => x.dataset.f === f,
    );
    el?.focus();
    if (el instanceof HTMLInputElement) el.setSelectionRange(el.value.length, el.value.length);
    return !!el;
  }

  /** The focus to the first of `fs` that is there, unless the user went on elsewhere on the page. */
  verder(...fs: string[]): void {
    const nu = document.activeElement;
    if (nu instanceof HTMLElement && this.body.contains(nu) && !nu.matches(':disabled')) return;
    fs.some((f) => this.focus(f));
  }

  terug = (): void => {
    if (this.gestopt) return;
    const now = document.activeElement;
    if (now && now !== document.body && now.isConnected && !this.body.contains(now)) return;
    if (!this.focus(this.van)) this.body.querySelector<HTMLElement>('[data-f]')?.focus();
  };

  private meldingBalk(tekst: string): HTMLElement {
    const knop = cardButton('Wijzigingen bekijken');
    knop.dataset.f = 'wijzigingen';
    knop.addEventListener('click', () => openWijzigingen(this));
    return h('div', { class: 'inst-notice', role: 'status' }, h('span', {}, tekst), knop);
  }

  private collegaBalk(wie: string): HTMLElement {
    const knop = cardButton('Opnieuw laden');
    knop.addEventListener('click', () => void this.herlaad());
    const naam = wie.charAt(0).toUpperCase() + wie.slice(1);
    return h(
      'div',
      { class: 'inst-notice', role: 'status', id: 'et-collega' },
      h('span', {}, `${naam} heeft deze lijst intussen gewijzigd.`),
      knop,
    );
  }

  /** "Opnieuw laden": the newest list, with what is typed and open still there. */
  private async herlaad(): Promise<void> {
    try {
      await this.ververs();
    } catch {
      return this.opnieuw(); // which says why
    }
    this.verder('erbij', 'klap', 'eigen-domein');
    this.zeg('De nieuwste lijst staat er.');
  }

  collega(wie: string): void {
    this.wie = wie;
    this.teken();
  }

  /** The line with what there is, and the two windows that fill the list. */
  private balk(): HTMLElement {
    const { programmas } = this.catalogus;
    const vast = programmas.reduce((n, x) => n + x.domeinen.length, 0);
    const eigen = live(this.lijst.domeinen).length;
    const tellen = [
      ...(vast ? [aantal(vast, 'domein', 'domeinen')] : []),
      ...(eigen || !vast ? [aantal(eigen, 'eigen domein', 'eigen domeinen')] : []),
      aantal(live(this.lijst.onderwerpen).length, 'onderwerp', 'onderwerpen'),
    ]
      .map((x) => x.replaceAll(' ', NBSP))
      .join(', ');
    const soort =
      programmas.length > 1
        ? `${programmas.length} programma’s naast elkaar`
        : programmas.length
          ? 'Huidig programma'
          : 'Geen examenprogramma';
    const kopieer = cardButton('Kopieer onderwerpen van…');
    kopieer.dataset.f = 'kopieer';
    kopieer.addEventListener('click', () =>
      openKopieren(this, {
        bronnen: () => this.bronnen(),
        catalogus: (v) => this.api.eindtermenCatalogus(v),
      }),
    );
    const laden = cardButton('Voorgestelde onderwerpen laden…');
    laden.dataset.f = 'laden';
    laden.addEventListener('click', () => openLaden(this));
    const ids = [
      ...programmas.flatMap((x) => x.domeinen.map((d) => d.id)),
      ...live(this.lijst.domeinen).map((d) => d.id),
    ];
    const alle = ids.length > 0 && ids.every((id) => this.open.has(id));
    const klap = h(
      'button',
      { type: 'button', class: 'btn btn--text btn--sm', 'data-f': 'klap' },
      alle ? 'Alles dichtklappen' : 'Alles openklappen',
    );
    klap.addEventListener('click', () => {
      for (const id of ids)
        if (alle) this.open.delete(id);
        else this.open.add(id);
      this.teken();
    });
    return h(
      'div',
      { class: 'et-regel' },
      h('span', { class: 'et-regel__tel' }, `${soort} · ${tellen}`),
      h(
        'div',
        { class: 'et-regel__knoppen' },
        ids.length > 1 && klap,
        this.mag && kopieer,
        this.mag && programmas.some((x) => x.suggesties.length) && laden,
      ),
    );
  }

  private async bronnen(): Promise<KopieBron[]> {
    const vakken = vakkenOf(this.sectie, this.school);
    const eerst = [
      ...vakken.filter(([k]) => k === this.vraag.vak),
      ...vakken.filter(([k]) => k !== this.vraag.vak),
    ];
    const all = await Promise.all(
      eerst.map(async ([vak, v]) =>
        (await laadSoorten(this.api, vak, v)).flatMap(({ soorten, stand }): KopieBron[] =>
          stand && stand.id !== this.stand.id && heeftInhoud(stand)
            ? [
                {
                  vraag: { ...this.vraag, vak, schoolsoort: soorten[0]! },
                  titel: `${v.naam} · ${klein(soortNaam(soorten))}`,
                  stand,
                },
              ]
            : [],
        ),
      ),
    );
    return all.flat();
  }

  gebruik(): Promise<EindtermenGebruik> {
    return this.api.eindtermenGebruik(this.vraag);
  }

  private bovenbouwen: Promise<VakBladen[]> | null = null;
  /** The programmes of the sectie's vakken for this schoolsoort, for "Bereidt voor op". */
  bovenbouw(): Promise<VakBladen[]> {
    return (this.bovenbouwen ??= Promise.all(
      vakkenOf(this.sectie, this.school)
        .filter(([, v]) => v.schoolsoorten.includes(this.vraag.schoolsoort))
        .map(async ([vak, v]) => {
          const c = await this.api.eindtermenCatalogus({ ...this.vraag, vak });
          return { vak: v.naam, bladen: catalogusBladen(c) };
        }),
    ).then((all) => all.filter((x) => x.bladen.length)));
  }

  /** After a save, or one that was refused: the newest list. */
  async ververs(): Promise<void> {
    const stand = await this.api.eindtermenLijst(this.vraag);
    this.zet(stand);
    this.klaar();
  }

  private klaar(): void {
    this.wie = null;
    if (this.info && !live(this.lijst.onderwerpen).some((o) => o.id === this.info))
      this.info = null;
    this.teken();
  }

  /** Reports a refused save; the page shows what is on disk then. */
  private async mislukt(e: unknown): Promise<void> {
    reportSave(e);
    if (isReadOnly()) await this.opnieuw();
    else await this.ververs().catch(() => undefined);
  }

  async bewaar(change: (l: EindtermenLijst) => void, done?: string): Promise<boolean> {
    if (!(await magOpslaan())) return false;
    let data: EindtermenLijst;
    try {
      data = await Store.updateEindtermen(this.stand, change);
    } catch (e) {
      await this.mislukt(e);
      return false;
    }
    try {
      await this.ververs();
    } catch (e) {
      // It was saved: show that, and do not let it be tried again.
      this.zet({ ...this.stand, data });
      this.klaar();
      toast(
        `Opgeslagen, maar de lijst kan nu niet opnieuw worden gelezen. ${userMessage(e)}`,
        'error',
      );
      return true;
    }
    if (done) toast(done, 'success');
    return true;
  }

  async actie(a: EindtermenActie, done?: string): Promise<EindtermenGewijzigd | null> {
    if (!(await magOpslaan())) return null;
    let result: EindtermenGewijzigd;
    try {
      result = await Store.wijzigEindtermen(this.stand, this.vraag, a);
    } catch (e) {
      await this.mislukt(e);
      return null;
    }
    this.zet(result.stand);
    this.klaar();
    if (done) toast(done, 'success');
    return result;
  }

  zeg(text: string): void {
    this.stil.textContent = text;
  }

  /** A save from a button on the page itself, once per click; then the focus to it or `daarna`. */
  doe(
    knop: HTMLButtonElement,
    change: (l: EindtermenLijst) => void,
    done: string,
    ...daarna: string[]
  ): void {
    void runSave(knop, () => this.bewaar(change, done)).then(() =>
      this.verder(knop.dataset.f ?? '', ...daarna),
    );
  }
}
