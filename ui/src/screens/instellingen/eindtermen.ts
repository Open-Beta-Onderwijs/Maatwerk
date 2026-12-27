// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › Eindtermen (step M5.5, boards 139 and 141 A): the domeinen of the examenprogramma,
// which are fixed, with the onderwerpen and own domeinen of the sectie. The voorzitter and
// secretaris change their own sectie, the admin picks one, a docent reads (M5 decision 50). Every
// change saves at once, on the newest file. `eindtermen-kaarten.ts` draws the cards, `per-lijst.ts`
// the choice of the vak and schoolsoort.

import type { MaatwerkApi } from '../../bridge/api';
import { runSave } from '../../components/button';
import type {
  EindtermenActie,
  EindtermenGebruik,
  OnderwerpPlekken,
  EindtermenGewijzigd,
  EindtermenLijst,
  LijstStand,
} from '../../domain/eindtermen';
import { bladen, catalogusBladen, lijstVan, live } from '../../domain/eindtermen-lijst';
import { tellingVan } from '../../domain/onderwerp-resultaten';
import type { Telling } from '../../domain/statistics';
import { vakkenOf } from '../../domain/vakken';
import { openEigenDomein } from '../../modals/eindtermen/domein';
import { heeftInhoud, openKopieren, type KopieBron } from '../../modals/eindtermen/kopieren';
import { openLaden } from '../../modals/eindtermen/laden';
import { meldingTekst } from '../../modals/eindtermen/meldingen';
import type { VakBladen } from '../../modals/eindtermen/onderwerp';
import { aantal, magOpslaan } from '../../modals/eindtermen/pagina';
import { openWijzigingen } from '../../modals/eindtermen/wijzigingen';
import { toast } from '../../shell/toast';
import { Store } from '../../store';
import { h } from '../../utils/dom';
import { cardButton } from './card';
import { domeinKaarten, type Kaarten } from './eindtermen-kaarten';
import { PaginaBasis } from './pagina-basis';
import { klein, laadSoorten, renderPerLijst, soortNaam, type LijstKeuze } from './per-lijst';
import { tellingKaart } from './telling-kaart';

export type EindtermenApi = Pick<
  MaatwerkApi,
  'eindtermenCatalogus' | 'eindtermenLijst' | 'eindtermenGebruik' | 'onderwerpPlekken'
>;

/** Per list the domeinen that are open. */
const open = new Map<string, Set<string>>();
/** A number stays on the line of its word. */
const NBSP = String.fromCharCode(160);

/** Renders the page; `own` is the sectie of the login, null for the admin (who picks one). */
export const renderEindtermen = (
  body: HTMLElement,
  api: EindtermenApi,
  own: string | null,
  wijzigt: boolean,
): Promise<void> => renderPerLijst(body, api, own, wijzigt, (k) => new Pagina(body, api, k));

class Pagina extends PaginaBasis implements Kaarten {
  readonly school;
  readonly sectie;
  readonly vraag;
  readonly titel: string;
  readonly catalogus;
  readonly paden: readonly string[];
  stand!: LijstStand;
  lijst!: EindtermenLijst;
  bladen!: Kaarten['bladen'];
  open!: Set<string>;
  info: string | null = null;
  erbij: string | null = null;
  erbijTekst = '';
  private telling: Telling;
  protected readonly naHerladen = ['erbij', 'klap', 'eigen-domein'];

  constructor(
    body: HTMLElement,
    private readonly api: EindtermenApi,
    keuze: LijstKeuze,
  ) {
    super(body, keuze);
    this.school = keuze.school;
    this.sectie = keuze.sectie;
    this.vraag = keuze.vraag;
    this.titel = keuze.titel;
    this.catalogus = keuze.catalogus;
    this.paden = [`eindtermen/${keuze.stand.id}.json`];
    this.telling = tellingVan(this.school.secties?.[this.sectie]);
    this.zet(keuze.stand);
    this.open = open.get(this.stand.id) ?? new Set(this.eersteOpen());
    open.set(this.stand.id, this.open);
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

  protected inhoud(): HTMLElement[] {
    const tekst = this.mag ? meldingTekst(this, klein(this.keuze.vak.naam)) : null;
    return [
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
      tellingKaart(this.telling, this.mag, (t) => this.bewaarTelling(t)),
    ];
  }

  /** The choice of the sectie; a folder of 1.3 keeps it, so there is no question before it. */
  private async bewaarTelling(t: Telling): Promise<void> {
    await Store.updateSchool((s) => {
      const sectie = s.secties?.[this.sectie];
      if (!sectie) throw new Error('Deze sectie bestaat niet meer. Open Instellingen opnieuw.');
      sectie.onderwerpTelling = t;
    });
    this.telling = t;
  }

  /** A colleague can have made the choice of the card. */
  schoolGewijzigd(): void {
    const nu = tellingVan(Store.getSchoolSync().secties?.[this.sectie]);
    if (nu === this.telling) return;
    this.telling = nu;
    this.teken();
  }

  private meldingBalk(tekst: string): HTMLElement {
    const knop = cardButton('Wijzigingen bekijken');
    knop.dataset.f = 'wijzigingen';
    knop.addEventListener('click', () => openWijzigingen(this));
    return h('div', { class: 'inst-notice', role: 'status' }, h('span', {}, tekst), knop);
  }

  protected gewijzigd(): string {
    return 'heeft deze lijst intussen gewijzigd.';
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

  plekken(onderwerp: string): Promise<OnderwerpPlekken> {
    return this.api.onderwerpPlekken(this.vraag, onderwerp);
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

  protected async lees(): Promise<void> {
    this.zet(await this.api.eindtermenLijst(this.vraag));
  }

  protected override bijgewerkt(): void {
    if (this.info && !live(this.lijst.onderwerpen).some((o) => o.id === this.info))
      this.info = null;
  }

  bewaar(change: (l: EindtermenLijst) => void, done?: string): Promise<boolean> {
    return this.sla(
      () => Store.updateEindtermen(this.stand, change),
      (data) => this.zet({ ...this.stand, data }),
      done,
    );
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
