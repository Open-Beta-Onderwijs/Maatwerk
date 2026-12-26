// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › Doorlopende leerlijn (step M5.6, boards 140 and 142 A): which onderwerpen come in
// which jaarlaag and periode, in hoofdstukken. One plan per vak, schoolsoort and programme (M5
// decision 48). Who may change it follows Eindtermen (decision 50), and so does the choice on top.
// Every change saves at once, on the newest file. `leerlijn-raster.ts` draws the grid.

import type { MaatwerkApi } from '../../bridge/api';
import type {
  EindtermenCatalogus,
  EindtermenLijst,
  Leerlijn,
  LeerlijnStand,
  LijstStand,
} from '../../domain/eindtermen';
import { lijstVan } from '../../domain/eindtermen-lijst';
import { planVan } from '../../domain/leerlijn';
import {
  keuzeBoom,
  leerlijnItems,
  type KeuzeDomein,
  type LeerlijnItems,
} from '../../domain/leerlijn-items';
import { aantalPeriodes } from '../../domain/periodes';
import { aantal } from '../../modals/eindtermen/pagina';
import { installGradeTips } from '../../overview/tooltip';
import { h } from '../../utils/dom';
import { legenda, raster, rest, tip, type Raster } from './leerlijn-raster';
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
  readonly vak;
  readonly schoolsoorten: readonly string[];
  readonly programma: string | null;
  stand: LeerlijnStand;
  plan!: Leerlijn;
  lijst!: EindtermenLijst;
  items!: LeerlijnItems;
  boom!: KeuzeDomein[];
  protected readonly naHerladen = ['nieuw'];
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
    const los = this.mag ? rest(this) : null;
    return [
      this.balk(),
      ...(this.plan.hoofdstukken.length ? [] : [this.leeg()]),
      ...(this.plan.hoofdstukken.length || this.mag
        ? [h('div', { class: `ll-vlak${los ? ' ll-vlak--rest' : ''}` }, raster(this), los)]
        : []),
    ];
  }

  private leeg(): HTMLElement {
    const tekst = !this.mag
      ? 'Er is nog geen leerlijn gemaakt. De voorzitter of secretaris van de sectie doet dat.'
      : this.boom.length
        ? 'Er staat nog niets in deze leerlijn.'
        : 'Er staat nog niets in deze leerlijn. Vul eerst bij Eindtermen eigen domeinen met onderwerpen in.';
    return h('p', { class: 'et-leeg' }, tekst);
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
      ),
    );
  }
}
