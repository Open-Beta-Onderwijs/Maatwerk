// SPDX-License-Identifier: AGPL-3.0-or-later

// The grid of Instellingen › Doorlopende leerlijn (board 142 A): a row per jaarlaag, a column per
// periode, the hoofdstukken over one or two of them, and "Nog niet ingepland". A (sub)domein that
// is partly chosen stands in grey around its onderwerpen (user, 2026-12-26); a whole one looks as
// an onderwerp does and says "heel". The tooltip tells where a new onderwerp goes.

import type { Hoofdstuk, LeerlijnStand } from '../../domain/eindtermen';
import {
  haalWeg,
  hoofdstukNaam,
  inTijd,
  ordenItems,
  periodeTekst,
  type HoofdstukPlek,
  type Richting,
} from '../../domain/leerlijn';
import {
  blokken,
  geheel,
  itemNaam,
  schuifBlok,
  volgorde,
  waarHeel,
  type Blok,
  type LeerlijnItem,
} from '../../domain/leerlijn-items';
import { hogerePeriodes } from '../../domain/periodes';
import { ICONS } from '../../utils/icons';
import { menuKnop, PIJL, type MenuItem } from './menu-knop';
import { jaarlagen } from '../../modals/leerlijn/pagina';
import { ontvang, ontvangTerug, sleepHoofdstuk, sleepItem, type Sleper } from './leerlijn-slepen';
import type { TipContent } from '../../overview/tooltip';
import { closeCardMenu, isCardMenuOpen, showCardMenu } from '../../components/card-menu';
import { h } from '../../utils/dom';

/** The page as the grid sees it. */
export interface Raster extends Sleper {
  readonly mag: boolean;
  readonly stand: LeerlijnStand;
  /** "Hoofdstuk bewerken", at the (sub)domein `bij`; null: a new one. */
  bewerk(hs: Hoofdstuk | null, bij?: string): void;
  verwijder(hs: Hoofdstuk): Promise<void>;
  /** "Inplannen", or "Verplaatsen" out of the hoofdstuk `van`. */
  planIn(item: LeerlijnItem, van: string | null): void;
  /** Where a step takes a hoofdstuk; null: no further. */
  stapNaar(id: string, richting: Richting): HoofdstukPlek | null;
  verzet(id: string, richting: Richting, focus: string): Promise<void>;
}

const HERHALING =
  '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 12a8 8 0 0 1 14-5.3L20 9M20 4v5h-5M20 12a8 8 0 0 1-14 5.3L4 15M4 20v-5h5"/></svg>';

function icoon(): HTMLElement {
  const el = h('span', { class: 'll-chip__icoon' });
  el.innerHTML = HERHALING;
  return el;
}

const naamMetCode = (x: Pick<LeerlijnItem, 'code' | 'naam'>): string =>
  [x.code, x.naam].filter(Boolean).join(' ');

// ── Onderwerpen ───────────────────────────────────────────────────────────────────────────────

/** Where an item stands; null: not planned yet. */
type Plaats = { hoofdstuk: Hoofdstuk; herhaling: boolean } | null;

const klasse = (x: LeerlijnItem, plaats: Plaats): string =>
  [
    'll-chip',
    !plaats && 'll-chip--rest',
    plaats?.herhaling && 'll-chip--herhaling',
    x.eigen && 'll-chip--eigen',
    x.soort !== 'onderwerp' && plaats && 'll-chip--heel',
  ]
    .filter(Boolean)
    .join(' ');

/** The menu of an onderwerp or whole (sub)domein in a hoofdstuk. */
function chipMenu(p: Raster, x: LeerlijnItem, hs: Hoofdstuk): MenuItem[] {
  const f = `chip:${hs.id}:${x.id}`;
  const schuif = (by: -1 | 1, icon: string, label: string): MenuItem => {
    const na = schuifBlok(zichtbaar(p, hs), x.id, by);
    return {
      icon,
      label,
      disabled: na ? null : by < 0 ? 'Staat al vooraan' : 'Staat al achteraan',
      run: () =>
        void p.wijzig(
          (plan) => ordenItems(plan, hs.id, volgorde(na ?? [])),
          `“${x.naam}” verplaatst.`,
          f,
        ),
    };
  };
  return [
    schuif(-1, PIJL.links, 'Naar voren'),
    schuif(1, PIJL.rechts, 'Naar achteren'),
    { icon: ICONS.move, label: 'Verplaatsen…', run: () => p.planIn(x, hs.id) },
    { icon: ICONS.copy, label: 'Nog een keer inplannen…', run: () => p.planIn(x, null) },
    ...(x.soort === 'onderwerp'
      ? []
      : [{ icon: ICONS.pen, label: 'Onderwerpen kiezen…', run: () => p.bewerk(hs, x.id) }]),
    'sep',
    {
      icon: ICONS.x,
      label: 'Uit dit hoofdstuk halen',
      run: () =>
        void p.wijzig(
          (plan) => haalWeg(plan, hs.id, x.id),
          `“${x.naam}” is uit het hoofdstuk gehaald.`,
          `rest:${x.id}`,
          `menu:${hs.id}`,
          'nieuw',
        ),
    },
  ];
}

function chip(p: Raster, x: LeerlijnItem, plaats: Plaats, metCode: boolean): HTMLElement {
  const hs = plaats?.hoofdstuk;
  const heel = plaats && geheel(x);
  const keer = plaats && (plaats.herhaling ? 'herhaling' : 'introductie');
  const inhoudVan = [
    plaats?.herhaling && icoon(),
    metCode && x.code && h('b', {}, x.code),
    h('span', { class: 'll-chip__tekst' }, x.naam),
    heel && h('span', { class: 'll-heel' }, h('span', { class: 'et-stil' }, ' '), heel),
    keer && h('span', { class: 'et-stil' }, ` (${keer})`),
  ];
  const attrs = {
    class: 'll-chip__naam',
    ...(hs && heel
      ? { 'data-tip': `heel|${hs.id}|${x.id}`, 'aria-description': uitlegHeel(x) }
      : { title: keer ? `${x.naam} (${keer})` : p.mag ? 'Inplannen' : null }),
  };
  const el = h('li', { class: klasse(x, plaats), 'data-item': x.id });
  if (!p.mag) {
    el.append(
      h('span', { ...attrs, ...(heel ? { tabindex: 0, role: 'note' } : {}) }, ...inhoudVan),
    );
    return el;
  }
  const knop = h(
    'button',
    {
      type: 'button',
      ...attrs,
      'data-f': hs ? `chip:${hs.id}:${x.id}` : `rest:${x.id}`,
      'aria-haspopup': hs ? 'menu' : 'dialog',
      'aria-expanded': hs ? 'false' : null,
    },
    ...inhoudVan,
  );
  knop.addEventListener('click', () => {
    if (!hs) p.planIn(x, null);
    else if (isCardMenuOpen(knop)) closeCardMenu();
    else void showCardMenu(knop, chipMenu(p, x, hs));
  });
  el.append(knop);
  sleepItem(el, itemNaam(x), x.id, hs?.id ?? null);
  return el;
}

/** A (sub)domein that is partly chosen: the weak link, around what is chosen of it. */
function deel(p: Raster, hs: Hoofdstuk, b: Extract<Blok, { deel: string }>): HTMLElement {
  const x = p.items.get(b.deel)!;
  const telling = `${b.gekozen} van ${b.van}`;
  return h(
    'li',
    { class: `ll-deel ll-deel--${x.soort}${x.eigen ? ' ll-deel--eigen' : ''}` },
    h(
      p.mag ? 'button' : 'span',
      {
        class: 'll-deel__kop',
        ...(p.mag
          ? {
              type: 'button',
              'data-f': `deel:${hs.id}:${x.id}`,
              onclick: () => p.bewerk(hs, x.id),
            }
          : { tabindex: 0, role: 'note' }),
        'data-tip': `deel|${hs.id}|${x.id}`,
        'aria-description': uitlegDeel(p, x, b),
      },
      h('b', {}, x.code),
      h('span', { class: 'll-deel__naam' }, x.naam),
      h('span', { class: 'll-deel__tel' }, telling),
    ),
    h(
      'ul',
      { class: 'll-chips', 'aria-label': `${naamMetCode(x)}: ${telling} gekozen` },
      ...inhoud(p, hs, b.in, x),
    ),
  );
}

function inhoud(
  p: Raster,
  hs: Hoofdstuk,
  list: readonly Blok[],
  onder: LeerlijnItem | null,
): HTMLElement[] {
  const herhaling = (id: string) =>
    p.stand.plaatsen.find((x) => x.hoofdstuk === hs.id && x.item === id)?.herhaling ?? false;
  return list.map((b) => {
    if ('deel' in b) return deel(p, hs, b);
    const x = p.items.get(b.item)!;
    const plaats = { hoofdstuk: hs, herhaling: herhaling(x.id) };
    return chip(p, x, plaats, !onder || x.soort !== 'onderwerp');
  });
}

// ── The tooltips ──────────────────────────────────────────────────────────────────────────────

const dit = (x: LeerlijnItem): string => (x.soort === 'domein' ? 'dit domein' : 'dit subdomein');

const uitlegHeel = (x: LeerlijnItem): string =>
  `Het hele ${x.soort} is gekozen. Nieuwe onderwerpen horen vanzelf bij dit hoofdstuk.`;

/** What becomes of a new onderwerp; it must be true when the whole stands somewhere else too. */
function uitlegDeel(p: Raster, x: LeerlijnItem, b: Extract<Blok, { deel: string }>): string {
  const alles = b.gekozen === b.van;
  const eerst = alles
    ? `Alle onderwerpen van ${dit(x)} zijn los gekozen.`
    : `Een deel van ${dit(x)} is gekozen.`;
  const elders = waarHeel(p.plan, p.items, x.id);
  if (elders)
    return (
      `${eerst} Nieuwe onderwerpen komen niet vanzelf in dit hoofdstuk; ze horen bij ` +
      `“${hoofdstukNaam(elders)}” (klas ${elders.jaarlaag}), waar het hele ${heelNaam(elders, x)} staat.`
    );
  if (x.soort === 'subdomein' || !b.in.some((y) => 'deel' in y || isGeheel(p, y.item))) {
    return `${eerst} Nieuwe onderwerpen komen niet vanzelf in dit hoofdstuk; ze staan bij “Nog niet ingepland”.`;
  }
  return b.in.some((y) => 'item' in y)
    ? `${eerst} Een nieuw onderwerp hoort alleen vanzelf bij dit hoofdstuk als het in een subdomein komt dat hier heel is gekozen.`
    : `${eerst} Nieuwe onderwerpen komen niet vanzelf in dit hoofdstuk.`;
}

const isGeheel = (p: Raster, id: string): boolean => p.items.get(id)?.soort !== 'onderwerp';

/** What stands there whole: the (sub)domein itself, or the domein that holds it. */
const heelNaam = (daar: Hoofdstuk, x: LeerlijnItem): string =>
  daar.items.includes(x.id) ? x.soort : 'domein';

/** The content of a tooltip; `key` is the `data-tip` that was drawn. */
export function tip(p: Raster, key: string): TipContent | null {
  const [soort, van, id = ''] = key.split('|');
  const hs = p.plan.hoofdstukken.find((x) => x.id === van);
  const x = p.items.get(id);
  if (!hs || !x) return null;
  if (soort === 'heel')
    return {
      head: naamMetCode(x),
      sub: `Heel ${x.soort}`,
      extra: [
        uitlegHeel(x),
        ...(x.inhoud.length
          ? [`Nu: ${x.inhoud.join(', ')}.`]
          : ['Er staan nog geen onderwerpen in.']),
      ],
      obs: null,
    };
  const b = vindDeel(zichtbaar(p, hs), id);
  return (
    b && {
      head: naamMetCode(x),
      sub: `${b.gekozen} van ${b.van} gekozen`,
      extra: [uitlegDeel(p, x, b)],
      obs: null,
    }
  );
}

function vindDeel(list: readonly Blok[], id: string): Extract<Blok, { deel: string }> | null {
  for (const b of list) {
    if ('item' in b) continue;
    const found = b.deel === id ? b : vindDeel(b.in, id);
    if (found) return found;
  }
  return null;
}

// ── The hoofdstukken ──────────────────────────────────────────────────────────────────────────

/** What is drawn of a hoofdstuk: what the core places, and the page can name. */
function zichtbaar(p: Raster, hs: Hoofdstuk): Blok[] {
  const er = new Set(p.stand.plaatsen.filter((x) => x.hoofdstuk === hs.id).map((x) => x.item));
  return blokken(
    p.boom,
    p.items,
    hs.items.filter((id) => er.has(id) && p.items.has(id)),
  );
}

const EIND: Record<Richting, string> = {
  eerder: 'Staat al in de eerste periode',
  later: 'Staat al in de laatste periode',
  omhoog: 'Staat al bovenaan',
  omlaag: 'Staat al onderaan',
};

function kaartMenu(p: Raster, hs: Hoofdstuk): MenuItem[] {
  const stap = (richting: Richting, icon: string, label: string): MenuItem => {
    const naar = p.stapNaar(hs.id, richting);
    return {
      icon,
      label: naar && naar.jaarlaag !== hs.jaarlaag ? `Naar klas ${naar.jaarlaag}` : label,
      disabled: naar ? null : EIND[richting],
      run: () => void p.verzet(hs.id, richting, `menu:${hs.id}`),
    };
  };
  return [
    { icon: ICONS.pen, label: 'Bewerken', run: () => p.bewerk(hs) },
    'sep',
    ...(p.periodes > 1
      ? [
          stap('eerder', PIJL.links, 'Een periode eerder'),
          stap('later', PIJL.rechts, 'Een periode later'),
        ]
      : []),
    stap('omhoog', PIJL.op, 'Omhoog'),
    stap('omlaag', PIJL.neer, 'Omlaag'),
    'sep',
    { icon: ICONS.trash, label: 'Verwijderen', danger: true, run: () => void p.verwijder(hs) },
  ];
}

const TOETSEN: Partial<Record<string, Richting>> = {
  ArrowLeft: 'eerder',
  ArrowRight: 'later',
  ArrowUp: 'omhoog',
  ArrowDown: 'omlaag',
};

/** The handle: the arrow keys move the hoofdstuk, as in Instellingen › Secties. */
function greep(p: Raster, hs: Hoofdstuk, naam: string): HTMLElement {
  const f = `greep:${hs.id}`;
  const knop = h(
    'button',
    {
      type: 'button',
      class: 'll-greep',
      'data-f': f,
      'aria-label': `${naam} verplaatsen (pijltoetsen)`,
      title: 'Slepen om te verplaatsen, of de pijltoetsen',
    },
    '⋮⋮',
  );
  knop.addEventListener('keydown', (e) => {
    const richting = TOETSEN[e.key];
    if (!richting) return;
    e.preventDefault();
    void p.verzet(hs.id, richting, f);
  });
  return knop;
}

function kaart(p: Raster, hs: Hoofdstuk): HTMLElement {
  const naam = hoofdstukNaam(hs);
  const los = hs.naam === undefined;
  const list = zichtbaar(p, hs);
  const el = h(
    'div',
    {
      class: `ll-kaart${los ? ' ll-kaart--los' : ''}`,
      role: 'group',
      'aria-label': `${naam}, klas ${hs.jaarlaag}, ${periodeTekst(hs.periodes)}`,
      'data-hs': hs.id,
    },
    h(
      'div',
      { class: 'll-kaart__kop' },
      p.mag && greep(p, hs, naam),
      h('span', { class: 'll-kaart__naam' }, naam),
      p.mag && menuKnop(naam, `menu:${hs.id}`, () => kaartMenu(p, hs), ' et-menu--chip'),
    ),
    list.length
      ? h('ul', { class: 'll-chips' }, ...inhoud(p, hs, list, null))
      : h('span', { class: 'll-kaart__leeg' }, 'Nog geen onderwerpen'),
  );
  if (p.mag) sleepHoofdstuk(el, naam, hs.id, hs.periodes.length || 1);
  el.style.gridColumn = `${hs.periodes[0] ?? 1} / span ${hs.periodes.length || 1}`;
  return el;
}

/** The grid itself; a higher periode than the school has shows only while something stands in it. */
export function raster(p: Raster): HTMLElement {
  const hoger = hogerePeriodes(
    p.periodes,
    p.plan.hoofdstukken.flatMap((x) => x.periodes),
  );
  const kolommen = Math.max(p.periodes, ...hoger);
  const nummers = Array.from({ length: kolommen }, (_, i) => i + 1);
  const el = h(
    'section',
    { class: 'll-raster', 'aria-label': 'Leerlijn per jaarlaag en periode' },
    h(
      'div',
      { class: 'll-raster__kop' },
      h('span', {}, 'Klas'),
      ...nummers.map((n) =>
        h(
          'span',
          n > p.periodes
            ? {
                class: 'll-raster__hoger',
                title: `De school werkt met ${p.periodes} ${p.periodes === 1 ? 'periode' : 'periodes'}.`,
              }
            : {},
          `Periode ${n}`,
        ),
      ),
    ),
    ...jaarlagen(p).map((j) => {
      const cellen = h(
        'div',
        { class: 'll-cellen' },
        h('div', { class: 'll-kolommen', 'aria-hidden': 'true' }, ...nummers.map(() => h('span'))),
        ...inTijd(p.plan)
          .filter((x) => x.jaarlaag === j)
          .map((x) => kaart(p, x)),
      );
      if (p.mag) ontvang(p, cellen, j, kolommen);
      return h(
        'div',
        { class: 'll-rij', role: 'group', 'aria-label': `Klas ${j}` },
        h('span', { class: 'll-klas' }, j),
        cellen,
      );
    }),
  );
  el.style.setProperty('--ll-n', String(kolommen));
  return el;
}

/** "Nog niet ingepland", per domein; null when all of it has a place. A docent only reads it. */
export function rest(p: Raster): HTMLElement | null {
  const open = p.stand.nietIngepland.flatMap((id) => p.items.get(id) ?? []);
  if (!open.length) return null;
  const groepen = new Map<string, LeerlijnItem[]>();
  for (const x of open) {
    const d = x.boven.at(-1) ?? x.id;
    groepen.set(d, [...(groepen.get(d) ?? []), x]);
  }
  const el = h(
    'section',
    { class: `ll-rest${p.mag ? '' : ' ll-rest--lezen'}`, 'aria-label': 'Nog niet ingepland' },
    h('h3', {}, 'Nog niet ingepland'),
    h(
      'p',
      { class: 'et-uitleg' },
      p.mag
        ? 'Sleep naar een hoofdstuk of een periode, of klik om een plek te kiezen.'
        : 'Wat hier staat, heeft nog geen plek in de leerlijn.',
    ),
    ...[...groepen].flatMap(([id, list]) => {
      const kop = naamMetCode(p.items.get(id) ?? { code: '', naam: 'Zonder domein' });
      return [
        h('h4', { class: 'll-rest__kop' }, kop),
        h(
          'ul',
          { class: 'll-chips', 'aria-label': kop },
          ...list.map((x) => chip(p, x, null, true)),
        ),
      ];
    }),
  );
  if (p.mag) ontvangTerug(p, el);
  return el;
}

/** What the looks mean. */
export function legenda(): HTMLElement {
  const uitleg = (cls: string, text: string, title: string, icon = false) =>
    h('span', { class: `ll-chip ${cls}`, title }, icon && icoon(), text);
  return h(
    'span',
    { class: 'll-legenda' },
    uitleg('', 'Introductie', 'De eerste keer'),
    uitleg('ll-chip--herhaling', 'Herhaling', 'Het komt terug', true),
    uitleg('ll-chip--eigen', 'Eigen', 'Uit een eigen domein van de sectie'),
    uitleg(
      'll-chip--deel',
      'Deel van een (sub)domein',
      'Niet alle onderwerpen zijn gekozen; nieuwe komen er niet vanzelf bij',
    ),
  );
}
