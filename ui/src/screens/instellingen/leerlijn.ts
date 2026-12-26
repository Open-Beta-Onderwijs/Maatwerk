// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › Doorlopende leerlijn (step M5.6, boards 140 and 142 A): which onderwerpen come in
// which jaarlaag and periode, in hoofdstukken. One plan per vak, schoolsoort and programme (M5
// decision 48). Who may change it follows Eindtermen (decision 50), and so does the choice on top.
// Every change saves at once, on the newest file. `leerlijn-raster.ts` draws the grid.

import type { MaatwerkApi } from '../../bridge/api';
import type {
  EindtermenCatalogus,
  EindtermenLijst,
  Hoofdstuk,
  Leerlijn,
  LeerlijnStand,
  LijstStand,
} from '../../domain/eindtermen';
import { lijstVan } from '../../domain/eindtermen-lijst';
import {
  hoofdstukNaam,
  periodeTekst,
  plaatsHoofdstuk,
  planVan,
  stap,
  verwijderHoofdstuk,
  type Richting,
} from '../../domain/leerlijn';
import {
  keuzeBoom,
  leerlijnItems,
  type KeuzeDomein,
  type LeerlijnItem,
  type LeerlijnItems,
} from '../../domain/leerlijn-items';
import { aantalPeriodes } from '../../domain/periodes';
import { confirmDialog } from '../../components/dialog';
import { aantal, probleemVan } from '../../modals/eindtermen/pagina';
import { openHoofdstuk } from '../../modals/leerlijn/hoofdstuk';
import { openInplannen } from '../../modals/leerlijn/inplannen';
import { jaarlagen, type Gezegd } from '../../modals/leerlijn/pagina';
import { toast } from '../../shell/toast';
import { Store } from '../../store';
import { installGradeTips } from '../../overview/tooltip';
import { h } from '../../utils/dom';
import { legenda, raster, rest, tip, type Raster } from './leerlijn-raster';
import { cardButton } from './card';
import { PaginaBasis } from './pagina-basis';
import {
  kiesProgramma,
  klein,
  nietGeopend,
  renderPerLijst,
  segment,
  soortNaam,
  type LijstKeuze,
} from './per-lijst';

export type LeerlijnApi = Pick<
  MaatwerkApi,
  'eindtermenCatalogus' | 'eindtermenLijst' | 'leerlijnLijst'
>;

type Programma = EindtermenCatalogus['programmas'][number];

/** Renders the page; `own` is the sectie of the login, null for the admin (who picks one). */
export const renderLeerlijn = (
  body: HTMLElement,
  api: LeerlijnApi,
  own: string | null,
  wijzigt: boolean,
): Promise<void> =>
  renderPerLijst(body, api, own, wijzigt, async (k) => {
    const programma = kiesProgramma(k.catalogus.programmas);
    let stand: LeerlijnStand;
    try {
      stand = await api.leerlijnLijst(k.vraag, programma?.id ?? null);
    } catch (e) {
      const welke = `${k.vak.naam} (${klein(soortNaam(k.soorten))})`;
      return nietGeopend(`De leerlijn van ${welke} kan niet worden geopend.`, e, own);
    }
    return new Pagina(body, api, k, programma, stand);
  });

class Pagina extends PaginaBasis implements Raster {
  readonly paden: readonly string[];
  readonly periodes: number;
  readonly titel: string;
  readonly vak;
  readonly schoolsoorten: readonly string[];
  readonly programma: string | null;
  stand: LeerlijnStand;
  plan!: Leerlijn;
  lijst!: EindtermenLijst;
  items!: LeerlijnItems;
  boom!: KeuzeDomein[];
  protected readonly naHerladen = ['nieuw'];
  protected override readonly wat = 'eindtermen en geen leerlijn';
  private tips: (() => void) | null = null;

  constructor(
    body: HTMLElement,
    private readonly api: LeerlijnApi,
    keuze: LijstKeuze,
    private readonly gekozen: Programma | undefined,
    stand: LeerlijnStand,
  ) {
    super(body, keuze);
    this.periodes = aantalPeriodes(keuze.school);
    this.titel = keuze.titel;
    this.vak = keuze.vak;
    this.schoolsoorten = keuze.soorten;
    this.programma = gekozen?.id ?? null;
    this.stand = stand;
    this.paden = [`leerlijn/${stand.id}.json`, `eindtermen/${keuze.stand.id}.json`];
    this.zet(keuze.stand, stand);
  }

  private zet(lijst: LijstStand, stand: LeerlijnStand): void {
    const { catalogus } = this.keuze;
    this.lijst = lijstVan(lijst);
    this.items = leerlijnItems(catalogus, this.lijst, lijst.nummers);
    this.boom = keuzeBoom(catalogus, this.lijst, lijst.nummers, this.programma);
    this.stand = stand;
    this.plan = planVan(stand, this.programma);
  }

  protected async lees(): Promise<void> {
    const { vraag } = this.keuze;
    this.zet(
      ...(await Promise.all([
        this.api.eindtermenLijst(vraag),
        this.api.leerlijnLijst(vraag, this.programma),
      ])),
    );
  }

  protected gewijzigd(pad: string): string {
    return pad.startsWith('leerlijn/')
      ? 'heeft deze leerlijn intussen gewijzigd.'
      : 'heeft de onderwerpen intussen gewijzigd.';
  }

  override stop(): void {
    super.stop();
    this.tips?.();
  }

  protected inhoud(): HTMLElement[] {
    // Again with every drawing: a tooltip that is open goes with its onderwerp.
    this.tips?.();
    this.tips = installGradeTips(this.body, (key) => tip(this, key));
    // Without a plan a docent only hears who makes it.
    const toont = this.plan.hoofdstukken.length > 0 || this.mag;
    const los = toont ? rest(this) : null;
    return [
      this.balk(),
      ...(this.plan.hoofdstukken.length ? [] : [this.leeg()]),
      ...(toont
        ? [h('div', { class: `ll-vlak${los ? ' ll-vlak--rest' : ''}` }, raster(this), los)]
        : []),
    ];
  }

  bewaar(change: (plan: Leerlijn) => void, done?: Gezegd): Promise<boolean> {
    return this.sla(
      () => Store.updateLeerlijn(this.stand, this.programma, change),
      (data) => {
        this.plan = data;
      },
      done,
    );
  }

  /** The changes from the grid, one after the other: a key can be pressed while one is saved. */
  private rij: Promise<void> = Promise.resolve();
  private achteraan(doe: () => Promise<void>): Promise<void> {
    return (this.rij = this.rij.then(doe, doe));
  }

  wijzig(change: (plan: Leerlijn) => void, gezegd: Gezegd, ...focus: string[]): Promise<void> {
    return this.achteraan(() => this.wijzigNu(change, gezegd, ...focus));
  }

  private async wijzigNu(
    change: (plan: Leerlijn) => void,
    gezegd: Gezegd,
    ...focus: string[]
  ): Promise<void> {
    const wrong = probleemVan(this.plan, change);
    if (wrong) return toast(wrong, 'error');
    const na = structuredClone(this.plan);
    change(na);
    // Dropped where it was: nothing to save.
    if (JSON.stringify(na.hoofdstukken) === JSON.stringify(this.plan.hoofdstukken)) return;
    if (!(await this.bewaar(change))) return;
    this.zeg(typeof gezegd === 'function' ? gezegd() : gezegd);
    this.verder(...focus);
  }

  stapNaar(id: string, richting: Richting) {
    const grenzen = { jaarlagen: jaarlagen(this), aantal: this.periodes };
    // A colleague can have removed it while the keys were still busy.
    if (!this.plan.hoofdstukken.some((x) => x.id === id)) return null;
    return stap(this.plan, id, richting, grenzen);
  }

  verzet(id: string, richting: Richting, focus: string): Promise<void> {
    return this.achteraan(async () => {
      const naar = this.stapNaar(id, richting);
      if (!naar) return this.zeg('Verder kan niet.');
      const hs = this.plan.hoofdstukken.find((x) => x.id === id)!;
      await this.wijzigNu(
        (plan) => plaatsHoofdstuk(plan, id, naar),
        `“${hoofdstukNaam(hs)}” staat nu in klas ${naar.jaarlaag}, ${periodeTekst(naar.periodes)}.`,
        focus,
      );
    });
  }

  planIn(item: LeerlijnItem, van: string | null): void {
    openInplannen(this, item, van);
  }

  bewerk(hs: Hoofdstuk | null, bij?: string): void {
    openHoofdstuk(this, { hs, ...(bij === undefined ? {} : { bij }) });
  }

  async verwijder(hs: Hoofdstuk): Promise<void> {
    const los = hs.naam === undefined;
    const ok = await confirmDialog(
      'De onderwerpen zelf blijven bestaan. Wat nergens anders in de leerlijn staat, komt bij ' +
        '“Nog niet ingepland”.',
      {
        title: los ? 'Dit blok verwijderen?' : `“${hoofdstukNaam(hs)}” verwijderen?`,
        okLabel: 'Verwijderen',
        danger: true,
      },
    );
    if (!ok) return this.terug();
    if (await this.bewaar((plan) => verwijderHoofdstuk(plan, hs.id), 'Hoofdstuk verwijderd.'))
      this.focus('nieuw');
  }

  private leeg(): HTMLElement {
    const tekst = !this.mag
      ? 'Er is nog geen leerlijn gemaakt. De voorzitter of secretaris van de sectie doet dat.'
      : this.boom.length
        ? 'Er staat nog niets in deze leerlijn.'
        : 'Er staat nog niets in deze leerlijn. Vul eerst bij Eindtermen eigen domeinen met onderwerpen in.';
    return h('p', { class: 'et-leeg' }, tekst);
  }

  private nieuw(): HTMLElement {
    const knop = cardButton('+ Hoofdstuk', 'btn btn--primary btn--sm');
    knop.dataset.f = 'nieuw';
    knop.addEventListener('click', () => this.bewerk(null));
    return knop;
  }

  /** The programmes side by side (a choice), what the marks mean, and what there is. */
  private balk(): HTMLElement {
    const { programmas } = this.keuze.catalogus;
    const hoofdstukken = this.plan.hoofdstukken.filter((x) => x.naam !== undefined).length;
    const tellen = [
      ...(programmas.length > 1
        ? []
        : [this.gekozen ? 'Huidig programma' : 'Geen examenprogramma']),
      aantal(this.periodes, 'periode', 'periodes'),
      aantal(hoofdstukken, 'hoofdstuk', 'hoofdstukken'),
    ];
    return h(
      'div',
      { class: 'll-balken' },
      programmas.length > 1 &&
        segment(
          'Programma',
          programmas.map((p) => [p.id, `${p.naam} · klas ${p.jaarlagen.join(', ')}`] as const),
          this.programma ?? '',
          (id) => {
            kiesProgramma(programmas, id);
            void this.keuze.opnieuw(`Programma:${id}`);
          },
        ),
      h(
        'div',
        { class: 'et-regel' },
        legenda(),
        h('span', { class: 'll-tel' }, tellen.join(' · ')),
        this.mag && this.nieuw(),
      ),
    );
  }
}
