// SPDX-License-Identifier: AGPL-3.0-or-later

// The cards of Instellingen › Eindtermen (board 141 A): a domein that folds open, its subdomeinen
// with the text of the eindtermen, and the onderwerpen as chips; under one the panel with its use.

import { userMessage } from '../../bridge/errors';
import { reportSave } from '../../components/button';
import type {
  CatalogusDomein,
  EigenDomein,
  EindtermenGebruik,
  OnderwerpPlekken,
  EindtermenLijst,
  EindtermenMelding,
  Onderwerp,
  Suggestie,
} from '../../domain/eindtermen';
import {
  bladNaam,
  hernoemEigen,
  live,
  neemVoorstel,
  onder,
  plekNaam,
  schuifEigen,
  schuifOnderwerp,
  voegOnderwerpToe,
  voegSubdomeinToe,
  zonderPlek,
  type Blad,
} from '../../domain/eindtermen-lijst';
import { openNaam } from '../../modals/eindtermen/domein';
import { plaatsTekst, verwijder } from '../../modals/eindtermen/gebruik';
import { opdrachtRegels, toetsRegels, type Regel } from '../../modals/eindtermen/plekken';
import { programmasDieVervallen } from '../../modals/eindtermen/meldingen';
import {
  openOnderwerp,
  type OnderwerpVeld,
  type VakBladen,
} from '../../modals/eindtermen/onderwerp';
import { aantal, probleem, type EindtermenPagina } from '../../modals/eindtermen/pagina';
import { toast } from '../../shell/toast';
import { h } from '../../utils/dom';
import { ICONS } from '../../utils/icons';
import { menuKnop, PIJL, type MenuItem } from './menu-knop';

/** The page as the cards see it. */
export interface Kaarten extends EindtermenPagina {
  readonly mag: boolean;
  /** The domeinen that are open. */
  readonly open: Set<string>;
  /** The onderwerp whose use is shown. */
  info: string | null;
  /** The place that has the field for a new onderwerp, and what is typed in it. */
  erbij: string | null;
  erbijTekst: string;
  teken(): void;
  focus(f: string): boolean;
  /** The focus to the first of these that is there, unless the user went on elsewhere. */
  verder(...fs: string[]): void;
  gebruik(): Promise<EindtermenGebruik>;
  plekken(onderwerp: string): Promise<OnderwerpPlekken>;
  bovenbouw(): Promise<VakBladen[]>;
  doe(
    knop: HTMLButtonElement,
    change: (l: EindtermenLijst) => void,
    done: string,
    ...daarna: string[]
  ): void;
  /** Says it to a screen reader only. */
  zeg(text: string): void;
}

const pil = (text: string, soort = ''): HTMLElement =>
  h('span', { class: `et-pil${soort ? ` et-pil--${soort}` : ''}` }, text);

/** More eindtermen than this under one item fold away. */
const MAX_EINDTERMEN = 3;

function eindtermen(d: Pick<CatalogusDomein, 'eindtermen'>): HTMLElement[] {
  const regels = d.eindtermen.map((e) =>
    h('p', { class: 'et-eindterm' }, e.code ? `Eindterm ${e.code}: ${e.tekst}` : e.tekst),
  );
  if (regels.length <= MAX_EINDTERMEN) return regels;
  return [
    h(
      'details',
      { class: 'et-eindtermen' },
      h('summary', {}, `${regels.length} eindtermen`),
      ...regels,
    ),
  ];
}

/** Saves a move; the focus stays at the menu of what moved. */
function schuif(p: Kaarten, f: string, naam: string, change: (l: EindtermenLijst) => void): void {
  void p.bewaar(change).then((ok) => {
    p.focus(f);
    if (ok) p.zeg(`"${naam}" verplaatst.`);
  });
}

/** The items that move something one place; at the end they say why not. */
function schuifItems(
  p: Kaarten,
  row: readonly { id: string }[],
  id: string,
  naam: string,
  f: string,
  change: (by: -1 | 1) => (l: EindtermenLijst) => void,
  [eerder, later]: readonly [icon: string, label: string][],
): MenuItem[] {
  const at = row.findIndex((x) => x.id === id);
  const item = ([icon, label]: readonly [string, string], by: -1 | 1): MenuItem => ({
    icon,
    label,
    disabled: row[at + by] ? null : by < 0 ? 'Staat al vooraan' : 'Staat al achteraan',
    run: () => schuif(p, f, naam, change(by)),
  });
  return [item(eerder!, -1), item(later!, 1)];
}

// ── Onderwerpen ───────────────────────────────────────────────────────────────────────────────

function wijzig(p: Kaarten, o: Onderwerp, veld: OnderwerpVeld): void {
  p.bovenbouw().then((b) => openOnderwerp(p, o, veld, b), reportSave);
}

async function weg(p: Kaarten, id: string, naam: string, daarna: string): Promise<void> {
  try {
    if (!(await verwijder(p, () => p.gebruik(), id, naam))) return p.terug();
    // An onderwerp without a place has no "+ Onderwerp".
    if (!p.focus(daarna)) p.focus('eigen-domein');
    const archief = [
      ...p.lijst.onderwerpen,
      ...p.lijst.domeinen.flatMap((d) => [d, ...(d.subdomeinen ?? [])]),
    ].some((x) => x.id === id);
    toast(archief ? `"${naam}" staat nu in het archief.` : `"${naam}" is verwijderd.`, 'success');
  } catch (e) {
    reportSave(e);
  }
}

function vervaltBadge(p: Kaarten, o: Onderwerp): HTMLElement | null {
  const m = p.stand.meldingen.find((x) => x.soort === 'vervalt' && x.onderwerp === o.id);
  return m?.soort === 'vervalt' ? pil(`Vervalt na examenjaar ${m.tm}`, 'warn') : null;
}

function onderwerpMenu(p: Kaarten, b: Blad | null, o: Onderwerp): MenuItem[] {
  const f = `menu:${o.id}`;
  return [
    { icon: ICONS.pen, label: 'Hernoemen', run: () => wijzig(p, o, 'naam') },
    { icon: ICONS.overview, label: 'Verplaatsen', run: () => wijzig(p, o, 'onder') },
    ...(b?.eigen
      ? [{ icon: ICONS.stack, label: 'Bereidt voor op…', run: () => wijzig(p, o, 'bereidt') }]
      : []),
    ...(b
      ? schuifItems(
          p,
          onder(p.lijst, b.id),
          o.id,
          o.naam,
          f,
          (by) => (l) => schuifOnderwerp(l, o.id, by),
          [
            [PIJL.links, 'Naar voren'],
            [PIJL.rechts, 'Naar achteren'],
          ],
        )
      : []),
    'sep',
    {
      icon: ICONS.trash,
      label: 'Verwijderen',
      danger: true,
      run: () => void weg(p, o.id, o.naam, `plus:${o.onder}`),
    },
  ];
}

function chip(p: Kaarten, b: Blad | null, o: Onderwerp): HTMLElement {
  const on = p.info === o.id;
  return h(
    'li',
    { class: `et-chip${on ? ' et-chip--open' : ''}${p.mag ? '' : ' et-chip--lezen'}` },
    h(
      'button',
      {
        type: 'button',
        class: 'et-chip__naam',
        title: 'Gebruik bekijken',
        'aria-expanded': String(on),
        'data-f': `naam:${o.id}`,
        onclick: () => {
          p.info = on ? null : o.id;
          p.teken();
        },
      },
      o.naam,
    ),
    vervaltBadge(p, o),
    p.mag && menuKnop(o.naam, `menu:${o.id}`, () => onderwerpMenu(p, b, o), ' et-menu--chip'),
  );
}

/** A suggestion that is not in the list yet (bestuur only). */
function voorstel(p: Kaarten, s: Suggestie, volgende: Suggestie | undefined): HTMLElement {
  const knop = h(
    'button',
    {
      type: 'button',
      class: 'btn btn--primary et-chip__voeg',
      'aria-label': `${s.naam} toevoegen`,
      'data-f': `nieuw:${s.id}`,
    },
    'Toevoegen',
  );
  knop.addEventListener('click', () =>
    p.doe(
      knop,
      (l) => neemVoorstel(l, s),
      `"${s.naam}" toegevoegd.`,
      ...(volgende ? [`nieuw:${volgende.id}`] : []),
      `plus:${s.onder}`,
      'erbij',
    ),
  );
  return h(
    'li',
    { class: 'et-chip et-chip--nieuw' },
    h('span', { class: 'et-chip__naam' }, s.naam),
    pil('Nieuw', 'accent'),
    knop,
  );
}

/** "+ Onderwerp", or its field: Enter adds and leaves the field open for the next one. */
function erbij(p: Kaarten, b: Blad): HTMLElement {
  if (p.erbij !== b.id)
    return h(
      'li',
      {},
      h(
        'button',
        {
          type: 'button',
          class: 'et-erbij',
          'aria-label': `Onderwerp toevoegen bij ${bladNaam(b)}`,
          'data-f': `plus:${b.id}`,
          onclick: () => {
            p.erbij = b.id;
            p.erbijTekst = '';
            p.teken();
            p.focus('erbij');
          },
        },
        '+ Onderwerp',
      ),
    );
  const veld = h('input', {
    type: 'text',
    value: p.erbijTekst,
    placeholder: 'Naam van het onderwerp',
    'aria-label': `Nieuw onderwerp bij ${bladNaam(b)}`,
    autocomplete: 'off',
    'data-f': 'erbij',
  });
  veld.addEventListener('input', () => (p.erbijTekst = veld.value));
  const klaar = () => {
    p.erbij = null;
    p.erbijTekst = '';
    p.teken();
    p.focus(`plus:${b.id}`);
  };
  let bezig = false;
  const voeg = async () => {
    const naam = veld.value.trim();
    if (!naam || bezig) return naam ? undefined : veld.focus();
    const change = (l: EindtermenLijst) => void voegOnderwerpToe(l, b.id, naam);
    const wrong = probleem(p, change);
    if (wrong) {
      toast(wrong, 'error');
      return veld.focus();
    }
    bezig = true;
    try {
      // Empty at once: the next name can be typed while this one is saved.
      p.erbijTekst = '';
      veld.value = '';
      if (await p.bewaar(change)) p.zeg(`"${naam}" toegevoegd.`);
      else if (p.erbij === b.id && !p.erbijTekst) p.erbijTekst = naam;
      else toast(`"${naam}" is niet toegevoegd.`, 'error');
      p.teken();
      p.verder('erbij');
    } finally {
      bezig = false;
    }
  };
  veld.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      void voeg();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      klaar();
    }
  });
  return h(
    'li',
    { class: 'et-invoer' },
    veld,
    h(
      'button',
      { type: 'button', class: 'btn btn--primary btn--sm', onclick: () => void voeg() },
      'Toevoegen',
    ),
    h('button', { type: 'button', class: 'btn btn--text btn--sm', onclick: klaar }, 'Klaar'),
  );
}

// ── The use of one onderwerp ──────────────────────────────────────────────────────────────────

/** More names than this in a column fold away. */
const MAX_REGELS = 5;

function gebruikLijst(regels: readonly Regel[]): HTMLElement[] {
  const ul = (rows: readonly Regel[]) =>
    h(
      'ul',
      { class: 'et-gebruik__lijst' },
      ...rows.map((r) =>
        h('li', {}, h('span', {}, r.naam), r.meer && h('span', { class: 'et-uitleg' }, r.meer)),
      ),
    );
  const rest = regels.slice(MAX_REGELS);
  return [
    ...(regels.length ? [ul(regels.slice(0, MAX_REGELS))] : []),
    ...(rest.length
      ? [h('details', { class: 'et-eindtermen' }, h('summary', {}, `Nog ${rest.length}`), ul(rest))]
      : []),
  ];
}

function gebruikPaneel(p: Kaarten, b: Blad | null, o: Onderwerp): HTMLElement {
  const kolom = (kop: string, regels: readonly Regel[], leeg: string, dicht = '') =>
    h(
      'div',
      { class: 'et-gebruik__kolom' },
      h('span', { class: 'et-gebruik__kop' }, kop),
      ...gebruikLijst(regels),
      (dicht || !regels.length) && h('span', { class: 'et-uitleg' }, dicht || leeg),
    );
  const dicht = (n: number, een: string, meer: string) =>
    n ? `${aantal(n, een, meer)} die je niet kunt openen` : '';
  const cijfers = h('div', { class: 'et-gebruik__kolommen', 'aria-busy': 'true' }, 'Laden…');
  Promise.all([p.gebruik(), p.plekken(o.id)]).then(
    ([{ perId, compleet }, plekken]) => {
      const g = perId[o.id] ?? { toetsen: 0, vragen: 0, opdrachten: 0, leerlijn: [] };
      cijfers.removeAttribute('aria-busy');
      cijfers.replaceChildren(
        kolom(
          `Opdrachten (${g.opdrachten})`,
          opdrachtRegels(plekken),
          'Nog geen opdrachten',
          dicht(plekken.dichteOpdrachten, 'opdracht', 'opdrachten'),
        ),
        kolom(
          `Toetsvragen (${g.vragen})`,
          toetsRegels(plekken),
          'Nog geen toetsvragen',
          dicht(plekken.dichteToetsen, 'toets', 'toetsen'),
        ),
        kolom(
          'Doorlopende leerlijn',
          g.leerlijn.map((x) => ({ naam: plaatsTekst(x) })),
          'Nog niet ingepland',
        ),
      );
      if (!compleet)
        cijfers.after(
          h(
            'p',
            { class: 'et-uitleg' },
            'Niet alle bestanden konden worden gelezen: het kan meer zijn.',
          ),
        );
    },
    (e: unknown) => cijfers.replaceChildren(`Laden mislukt: ${userMessage(e)}`),
  );
  const bereidt = o.bereidtVoorOp ?? [];
  const regel = bereidt.length > 0 && h('p', { class: 'et-gebruik__bereidt' });
  if (regel)
    p.bovenbouw().then(
      (vakken) => {
        const namen = bereidt.map((id) => {
          for (const v of vakken) {
            const x = v.bladen.find((y) => y.id === id);
            if (x) return `${v.vak}, ${plekNaam(x)}`;
          }
          return 'een onderdeel dat deze versie niet kent';
        });
        regel.append(h('b', {}, 'Bereidt voor op: '), namen.join('; '));
      },
      () => regel.remove(),
    );
  const knop = (label: string, run: () => void) =>
    h(
      'button',
      {
        type: 'button',
        class: 'btn btn--secondary btn--sm',
        'data-f': `gebruik-${label}`,
        onclick: run,
      },
      label,
    );
  return h(
    'div',
    { class: 'et-gebruik', role: 'region', 'aria-label': `Gebruik van ${o.naam}` },
    h(
      'div',
      { class: 'et-gebruik__top' },
      h('b', { class: 'et-gebruik__naam' }, o.naam),
      p.mag && knop('Hernoemen', () => wijzig(p, o, 'naam')),
      p.mag && knop('Verplaatsen', () => wijzig(p, o, 'onder')),
      p.mag && knop('Verwijderen', () => void weg(p, o.id, o.naam, `plus:${b?.id ?? ''}`)),
      h(
        'button',
        {
          type: 'button',
          class: 'btn btn--icon',
          'aria-label': 'Sluiten',
          title: 'Sluiten',
          onclick: () => {
            p.info = null;
            p.teken();
            p.focus(`naam:${o.id}`);
          },
        },
        '✕',
      ),
    ),
    cijfers,
    regel,
  );
}

/** The chips of one place, with the panel of the one that is open. */
function chips(p: Kaarten, b: Blad | null, list: readonly Onderwerp[]): HTMLElement[] {
  const nieuw =
    p.mag && b
      ? p.catalogus.programmas
          .flatMap((x) => x.suggesties)
          .filter(
            (s) =>
              s.onder === b.id &&
              p.stand.meldingen.some((m) => m.soort === 'nieuw' && m.id === s.id),
          )
      : [];
  const open = list.find((o) => o.id === p.info);
  const plek = b ? bladNaam(b) : 'onbekende plek';
  return [
    ...(list.length || nieuw.length || p.mag
      ? [
          h(
            'ul',
            { class: 'et-chips', 'aria-label': `Onderwerpen van ${plek}` },
            ...list.map((o) => chip(p, b, o)),
            ...nieuw.map((s, i) => voorstel(p, s, nieuw[i + 1] ?? nieuw[i - 1])),
            p.mag && b && erbij(p, b),
          ),
        ]
      : [h('p', { class: 'et-uitleg' }, 'Nog geen onderwerpen.')]),
    ...(open ? [gebruikPaneel(p, b, open)] : []),
  ];
}

// ── Domeinen ──────────────────────────────────────────────────────────────────────────────────

function eigenMenu(
  p: Kaarten,
  d: EigenDomein,
  row: readonly EigenDomein[],
  sub: boolean,
): MenuItem[] {
  return [
    {
      icon: ICONS.pen,
      label: 'Hernoemen',
      run: () =>
        openNaam(p, {
          titel: sub ? 'Subdomein hernoemen' : 'Domein hernoemen',
          label: 'Naam',
          naam: d.naam,
          knop: 'Opslaan',
          change: (l, naam) => hernoemEigen(l, d.id, naam),
          done: (naam) => `Heet nu "${naam}".`,
        }),
    },
    ...(sub ? [] : [{ icon: ICONS.plus, label: 'Eigen subdomein', run: () => nieuwSub(p, d) }]),
    ...schuifItems(p, row, d.id, d.naam, `menu:${d.id}`, (by) => (l) => schuifEigen(l, d.id, by), [
      [PIJL.op, 'Naar boven'],
      [PIJL.neer, 'Naar beneden'],
    ]),
    'sep',
    {
      icon: ICONS.trash,
      label: 'Verwijderen',
      danger: true,
      run: () => void weg(p, d.id, d.naam, 'eigen-domein'),
    },
  ];
}

function nieuwSub(p: Kaarten, d: EigenDomein): void {
  const mee = d.subdomeinen?.length ? 0 : onder(p.lijst, d.id).length;
  openNaam(p, {
    titel: 'Eigen subdomein',
    label: 'Naam',
    uitleg: mee
      ? `Het eerste subdomein van "${d.naam}": ${mee === 1 ? 'het onderwerp van het domein komt' : `de ${mee} onderwerpen van het domein komen`} eronder te staan.`
      : null,
    knop: 'Subdomein toevoegen',
    change: (l, naam) => void voegSubdomeinToe(l, d.id, naam),
    done: (naam) => `Subdomein "${naam}" toegevoegd.`,
  });
}

interface Deel {
  blad: Blad;
  /** The heading; null when the place is the domein itself. */
  kop: HTMLElement[] | null;
  tekst: HTMLElement[];
}

function deelEl(p: Kaarten, { blad, kop, tekst }: Deel): HTMLElement {
  return h(
    'div',
    { class: 'et-sub', 'data-plek': blad.id },
    h(
      'div',
      { class: 'et-sub__kop' },
      ...(kop
        ? [
            h('span', { class: `et-sub__code${blad.eigen ? ' et-eigen' : ''}` }, blad.code),
            h('h5', { class: 'et-sub__naam' }, blad.naam),
            ...kop,
          ]
        : [h('span', { class: 'et-uitleg' }, 'Hele domein (geen subdomeinen)')]),
    ),
    ...tekst,
    ...chips(p, blad, onder(p.lijst, blad.id)),
  );
}

interface Domein {
  id: string;
  code: string;
  naam: string;
  eigen: boolean;
  pillen: HTMLElement[];
  menu: HTMLElement | null;
  /** Between the head and the places. */
  tekst: HTMLElement[];
  delen: Deel[];
  /** Whether the places are subdomeinen. */
  subs: number;
  voet: HTMLElement | null;
}

function kaart(p: Kaarten, d: Domein): HTMLElement {
  const on = p.open.has(d.id);
  const ids = new Set(d.delen.map((x) => x.blad.id));
  const hier = live(p.lijst.onderwerpen).filter((o) => ids.has(o.onder));
  const telMelding = (
    list: readonly EindtermenMelding[],
    raak: (m: EindtermenMelding) => boolean,
  ) => list.filter(raak).length;
  const weg = telMelding(
    p.stand.meldingen,
    (m) => m.soort === 'vervalt' && hier.some((o) => o.id === m.onderwerp),
  );
  const suggesties = p.catalogus.programmas.flatMap((x) => x.suggesties);
  const nieuw = p.mag
    ? telMelding(p.stand.meldingen, (m) => {
        const s = m.soort === 'nieuw' && suggesties.find((x) => x.id === m.id);
        return !!s && ids.has(s.onder);
      })
    : 0;
  const tel = [
    ...(d.subs ? [aantal(d.subs, 'subdomein', 'subdomeinen')] : []),
    aantal(hier.length, 'onderwerp', 'onderwerpen'),
  ].join(' · ');
  const inhoud = `et-d-${d.id}`;
  const knop = h(
    'button',
    {
      type: 'button',
      class: 'et-domein__knop',
      'aria-expanded': String(on),
      'aria-controls': on ? inhoud : null,
      'data-f': `domein:${d.id}`,
      onclick: () => {
        if (on) p.open.delete(d.id);
        else p.open.add(d.id);
        p.teken();
      },
    },
    h('span', { class: 'et-chevron', 'aria-hidden': 'true' }),
    h('span', { class: `et-code et-code--${d.eigen ? 'domein' : 'vast'}` }, d.code),
    h('span', { class: 'et-domein__naam' }, d.naam),
    d.eigen && pil('Eigen', 'eigen'),
    ...d.pillen,
    weg > 0 && pil(`${weg} vervalt`, 'warn'),
    nieuw > 0 && pil(`${nieuw} nieuw`, 'accent'),
    h('span', { class: 'et-domein__tel' }, tel),
  );
  return h(
    'section',
    { class: 'et-domein-kaart', 'aria-label': `Domein ${d.code}` },
    h('div', { class: 'et-domein__kop' }, knop, d.menu),
    on &&
      h(
        'div',
        { id: inhoud },
        d.tekst.length > 0 && h('div', { class: 'et-sub' }, ...d.tekst),
        ...d.delen.map((x) => deelEl(p, x)),
        d.voet,
      ),
  );
}

const ceTekst = (e: string): string => (e === 'CE+SE' ? 'CE + SE' : e);

function vast(d: CatalogusDomein, tm: number | undefined): Domein {
  const domein = { id: d.id, code: d.code, naam: d.naam };
  const pillen = (x: CatalogusDomein) => [
    ...(x.examen ? [pil(ceTekst(x.examen))] : []),
    ...(x.keuze ? [pil('Keuze')] : []),
  ];
  const blad = (x: CatalogusDomein): Blad => ({
    id: x.id,
    code: x.code,
    naam: x.naam,
    eigen: false,
    domein,
  });
  return {
    ...domein,
    eigen: false,
    pillen: [
      ...(d.subdomeinen.length ? (d.keuze ? [pil('Keuze')] : []) : pillen(d)),
      ...(tm === undefined ? [] : [pil(`Vervalt na examenjaar ${tm}`, 'warn')]),
    ],
    menu: null,
    tekst: d.subdomeinen.length ? eindtermen(d) : [],
    delen: d.subdomeinen.length
      ? d.subdomeinen.map((s) => ({ blad: blad(s), kop: pillen(s), tekst: eindtermen(s) }))
      : [{ blad: blad(d), kop: null, tekst: eindtermen(d) }],
    subs: d.subdomeinen.length,
    voet: null,
  };
}

function eigen(p: Kaarten, d: EigenDomein): Domein {
  const code = p.stand.nummers[d.id] ?? 'X';
  const subs = live(d.subdomeinen);
  const menu = (x: EigenDomein, row: readonly EigenDomein[], sub: boolean) =>
    p.mag ? menuKnop(x.naam, `menu:${x.id}`, () => eigenMenu(p, x, row, sub)) : null;
  const delen = p.bladen
    .filter((b) => b.eigen && b.domein.id === d.id)
    .map((b): Deel => {
      const s = subs.find((x) => x.id === b.id);
      const m = s && menu(s, subs, true);
      return { blad: b, kop: s ? (m ? [m] : []) : null, tekst: [] };
    });
  return {
    id: d.id,
    code,
    naam: d.naam,
    eigen: true,
    pillen: [],
    menu: menu(d, live(p.lijst.domeinen), false),
    tekst: [],
    delen,
    subs: subs.length,
    voet: p.mag
      ? h(
          'div',
          { class: 'et-sub et-sub--voet' },
          h(
            'button',
            {
              type: 'button',
              class: 'et-plus',
              'aria-label': `Eigen subdomein bij ${code} ${d.naam}`,
              'data-f': `sub:${d.id}`,
              onclick: () => nieuwSub(p, d),
            },
            '+ Eigen subdomein',
          ),
        )
      : null,
  };
}

/** The headings and cards of the page. */
export function domeinKaarten(p: Kaarten): HTMLElement[] {
  const { programmas } = p.catalogus;
  const einde = new Map(programmasDieVervallen(p).map((x) => [x.id, x]));
  const out: HTMLElement[] = [];
  const kop = (text: string, cls = '') => out.push(h('h4', { class: `et-kopje${cls}` }, text));
  for (const x of programmas) {
    kop(
      programmas.length > 1
        ? `Examenprogramma ${x.naam}, klas ${x.jaarlagen.join(', ')}`
        : 'Examenprogramma',
    );
    const weg = einde.get(x.id);
    const tm = (id: string) => (weg?.meldingen.some((m) => m.id === id) ? weg.tm : undefined);
    out.push(...x.domeinen.map((d) => kaart(p, vast(d, tm(d.id)))));
  }
  const own = live(p.lijst.domeinen);
  if (own.length) {
    kop('Van de sectie', ' et-eigen');
    out.push(...own.map((d) => kaart(p, eigen(p, d))));
  }
  const los = zonderPlek(p.lijst, p.bladen);
  if (los.length) {
    kop('Zonder plek');
    out.push(
      h(
        'section',
        { class: 'et-domein-kaart', 'aria-label': 'Zonder plek' },
        h(
          'div',
          { class: 'et-sub et-sub--los' },
          h(
            'p',
            { class: 'et-uitleg' },
            'Het domein van deze onderwerpen staat niet in deze versie van Maatwerk, of hoort niet meer bij het vak.' +
              (p.mag ? ' Je kunt ze verplaatsen.' : ''),
          ),
          ...chips(p, null, los),
        ),
      ),
    );
  }
  if (!programmas.length && !own.length && !los.length)
    out.push(
      h(
        'p',
        { class: 'et-leeg' },
        p.mag
          ? 'Dit vak heeft geen examenprogramma. Maak zelf domeinen voor de stof van de sectie, of kopieer ze van een andere lijst.'
          : 'Dit vak heeft geen examenprogramma, en de sectie heeft nog geen eigen domeinen gemaakt.',
      ),
    );
  return out;
}
