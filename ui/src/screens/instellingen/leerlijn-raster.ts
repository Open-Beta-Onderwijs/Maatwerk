// SPDX-License-Identifier: AGPL-3.0-or-later

// The grid of Instellingen › Doorlopende leerlijn (board 142 A): a row per jaarlaag, a column per
// periode, the hoofdstukken over one or two of them, and "Nog niet ingepland". A (sub)domein that
// is partly chosen stands in grey around its onderwerpen (user, 2026-12-26); a whole one looks as
// an onderwerp does and says "heel". The tooltip tells where a new onderwerp goes.

import type { Hoofdstuk, LeerlijnStand } from '../../domain/eindtermen';
import { hoofdstukNaam, inTijd, periodeTekst } from '../../domain/leerlijn';
import {
  blokken,
  geheel,
  waarHeel,
  type Blok,
  type LeerlijnItem,
} from '../../domain/leerlijn-items';
import { hogerePeriodes } from '../../domain/periodes';
import { ICONS } from '../../utils/icons';
import { menuKnop, type MenuItem } from './menu-knop';
import { jaarlagen, type LeerlijnPagina } from '../../modals/leerlijn/pagina';
import type { TipContent } from '../../overview/tooltip';
import { h } from '../../utils/dom';

/** The page as the grid sees it. */
export interface Raster extends LeerlijnPagina {
  readonly mag: boolean;
  readonly stand: LeerlijnStand;
  /** "Hoofdstuk bewerken", at the (sub)domein `bij`; null: a new one. */
  bewerk(hs: Hoofdstuk | null, bij?: string): void;
  verwijder(hs: Hoofdstuk): Promise<void>;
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

function chip(x: LeerlijnItem, plaats: Plaats, metCode: boolean): HTMLElement {
  const heel = plaats && geheel(x);
  const keer = plaats && (plaats.herhaling ? 'herhaling' : 'introductie');
  const uitleg = heel && plaats ? uitlegHeel(x) : null;
  return h(
    'li',
    { class: klasse(x, plaats) },
    h(
      'span',
      {
        class: 'll-chip__naam',
        ...(uitleg && plaats
          ? {
              tabindex: 0,
              role: 'note',
              'data-tip': `heel|${plaats.hoofdstuk.id}|${x.id}`,
              'aria-description': uitleg,
            }
          : { title: keer ? `${x.naam} (${keer})` : null }),
      },
      plaats?.herhaling && icoon(),
      metCode && x.code && h('b', {}, x.code),
      h('span', { class: 'll-chip__tekst' }, x.naam),
      heel && h('span', { class: 'll-heel' }, h('span', { class: 'et-stil' }, ' '), heel),
      keer && h('span', { class: 'et-stil' }, ` (${keer})`),
    ),
  );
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
    return chip(x, plaats, !onder || x.soort !== 'onderwerp');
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
    const waar = p.mag ? 'ze staan bij “Nog niet ingepland”' : 'ze zijn dan nog niet ingepland';
    return `${eerst} Nieuwe onderwerpen komen niet vanzelf in dit hoofdstuk; ${waar}.`;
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

function kaartMenu(p: Raster, hs: Hoofdstuk): MenuItem[] {
  return [
    { icon: ICONS.pen, label: 'Bewerken', run: () => p.bewerk(hs) },
    'sep',
    { icon: ICONS.trash, label: 'Verwijderen', danger: true, run: () => void p.verwijder(hs) },
  ];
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
      h('span', { class: 'll-kaart__naam' }, naam),
      p.mag && menuKnop(naam, `menu:${hs.id}`, () => kaartMenu(p, hs), ' et-menu--chip'),
    ),
    list.length
      ? h('ul', { class: 'll-chips' }, ...inhoud(p, hs, list, null))
      : h('span', { class: 'll-kaart__leeg' }, 'Nog geen onderwerpen'),
  );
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
    ...jaarlagen(p).map((j) =>
      h(
        'div',
        { class: 'll-rij', role: 'group', 'aria-label': `Klas ${j}` },
        h('span', { class: 'll-klas' }, j),
        h(
          'div',
          { class: 'll-cellen', 'data-klas': j },
          h(
            'div',
            { class: 'll-kolommen', 'aria-hidden': 'true' },
            ...nummers.map(() => h('span')),
          ),
          ...inTijd(p.plan)
            .filter((x) => x.jaarlaag === j)
            .map((x) => kaart(p, x)),
        ),
      ),
    ),
  );
  el.style.setProperty('--ll-n', String(kolommen));
  return el;
}

/** "Nog niet ingepland", per domein; null when all of it has a place. */
export function rest(p: Raster): HTMLElement | null {
  const open = p.stand.nietIngepland.flatMap((id) => p.items.get(id) ?? []);
  if (!open.length) return null;
  const groepen = new Map<string, LeerlijnItem[]>();
  for (const x of open) {
    const d = x.boven.at(-1) ?? x.id;
    groepen.set(d, [...(groepen.get(d) ?? []), x]);
  }
  return h(
    'section',
    { class: 'll-rest', 'aria-label': 'Nog niet ingepland' },
    h('h3', {}, 'Nog niet ingepland'),
    ...[...groepen].flatMap(([id, list]) => {
      const kop = naamMetCode(p.items.get(id) ?? { code: '', naam: 'Zonder domein' });
      return [
        h('h4', { class: 'll-rest__kop' }, kop),
        h('ul', { class: 'll-chips', 'aria-label': kop }, ...list.map((x) => chip(x, null, true))),
      ];
    }),
  );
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
