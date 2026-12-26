// SPDX-License-Identifier: AGPL-3.0-or-later

// The Opdracht card (design spec 4.17, board 58, PLAN-2 decision 47): name and ⋮, the description,
// the onderwerpen (M5.8, one line: fit-onderwerpen.ts), "<schoolsoort> · <vakken>", and a bottom row with the jaarlagen and the linked observaties'
// icons. Pure: the screen (opdrachten.ts) wires the clicks.
//
// Versions (step 52, spec docs/archive/phase-2/design/step-52-versies.md section 3, board 88 B): a card
// with a letter has a badge before the name; a group is one card (the "face": the lowest letter,
// or the version in the preview) with the others drawn behind it and a pill on its bottom edge,
// followed by its tray (opdrachten/versions.ts opens it).

import { compareNames } from '../../domain/ids';
import { cardMenuButton } from '../../components/card-menu';
import { esc } from '../../components/dialog';
import { subjectDisplayName } from '../../domain/rapport';
import { koppelingNaam } from '../../domain/onderwerp-keuze';
import type { OpdrachtKoppeling } from '../../domain/opdracht-onderwerpen';
import type { Observatie, Opdracht } from '../../domain/types';
import { letterOf } from '../../domain/versies';
import { jaarlagenBoxes, metaLine } from '../cards/item-card';

export interface OpdFields extends Opdracht {
  beschrijving?: string;
}

/** What the cards name. */
export interface CardBron {
  obs: ReadonlyMap<string, Observatie>;
  /** Left out: no opdracht has an onderwerp. */
  onderwerpen?: (o: OpdFields) => readonly OpdrachtKoppeling[];
}

/** One chip per onderwerp; "+3" for what does not fit is filled in by fit-onderwerpen.ts. */
function onderwerpenHtml(koppelingen: readonly OpdrachtKoppeling[]): string {
  if (!koppelingen.length) return '';
  const chips = koppelingen.map((k) => {
    const soort = k.elders ? 'vast' : k.onbekend || k.archief ? 'oud' : k.eigen ? 'eigen' : '';
    const uitleg = k.elders
      ? `${k.naam} (van een andere sectie)`
      : k.archief
        ? `${koppelingNaam(k)} (verwijderd uit de lijst)`
        : koppelingNaam(k);
    const code = k.code ? `<b>${k.soort === 'onderwerp' ? '' : 'heel '}${esc(k.code)} </b>` : '';
    return `<li class="q-chip${soort && ` q-chip--${soort}`}" title="${esc(uitleg)}"><span class="q-chip__naam">${code}${esc(k.naam)}</span></li>`;
  });
  return `<div class="icard-ow"><ul class="q-chips" role="list" aria-label="Onderwerpen">${chips.join('')}</ul><span class="icard-ow-rest" aria-hidden="true" hidden></span></div>`;
}

/** "Havo, Vwo · Natuurkunde, Scheikunde"; a missing part is left out, both missing: "". */
export function opdMetaLine(o: OpdFields): string {
  return metaLine(o.schoolsoort, o.vakken);
}

/** The parts of the line, for opdrachten/fit-vakken.ts; one vak is never counted. */
function fitAttrs(o: OpdFields): string {
  if ((o.vakken?.length ?? 0) < 2) return '';
  const names = o.vakken!.map((v) => subjectDisplayName(v));
  return ` data-soorten="${esc((o.schoolsoort ?? []).join(', '))}" data-vakken="${esc(JSON.stringify(names))}"`;
}

/** Sort: lowest jaarlaag first (none last), then the name. */
export function compareOpdrachten(a: OpdFields, b: OpdFields): number {
  const low = (o: OpdFields) =>
    Math.min(...(o.jaarlagen?.length ? o.jaarlagen.map(Number) : [Infinity]));
  const la = low(a);
  const lb = low(b);
  if (la !== lb) return la < lb ? -1 : 1;
  return compareNames(a.naam, b.naam);
}

/** The letter badge before the name (spec 3); "" without a letter. */
function versionBadge(o: OpdFields): string {
  const l = letterOf(o);
  return l
    ? `<span class="vbadge" title="Versie ${esc(l)}"><span class="skel-sr">Versie </span>${esc(l)}</span>`
    : '';
}

/** A group on the grid: its face, the others behind it, and the pill. */
export interface StackInfo {
  group: string;
  /** Versions in the group (in scope). */
  n: number;
  /** Versions that match the filters (spec 8); n when all do. */
  matching: number;
  /** The tray's element id (the pill's `aria-controls`). */
  trayId: string;
  /** Every version's id in the group (in scope). */
  ids: string[];
  /** The versions that match the filters (spec 8). */
  matchingIds?: ReadonlySet<string>;
}

/** Whether `id` matches the filters, when that differs within the group (spec 8); else null. */
export function fitOf(info: StackInfo, id: string): boolean | null {
  if (!info.matchingIds || info.matching >= info.n) return null;
  return info.matchingIds.has(id);
}

/** The chip under the name of a version in an open group (spec 8); never colour alone. */
function fitChip(fit: boolean | null | undefined): string {
  if (fit === true)
    return '<span class="vfit-chip vfit-chip--yes"><span aria-hidden="true">✓ </span>Past bij de filters</span>';
  if (fit === false) return '<span class="vfit-chip vfit-chip--no">Past niet bij de filters</span>';
  return '';
}

/** The tray's title: "Versies van X", with the filter count when not all match (spec 8). */
export function trayTitle(naam: string, info: Pick<StackInfo, 'n' | 'matching'>): string {
  const base = `Versies van ${naam}`;
  return info.matching < info.n
    ? `${base} · ${info.matching} van ${info.n} versies voldoet aan filters`
    : base;
}

/** The pill's text (spec 3, 8): closed "3 versies ▾" or the filter count, open "Inklappen ▴". */
export function pillText(open: boolean, n: number, matching: number): string {
  if (open) return 'Inklappen ▴';
  return matching < n ? `${matching} van ${n} versies voldoet aan filters ▾` : `${n} versies ▾`;
}

export function opdCardHtml(
  o: OpdFields,
  bron: CardBron,
  stack?: StackInfo,
  fit: boolean | null = null,
): string {
  const onderwerpen = onderwerpenHtml(bron.onderwerpen?.(o) ?? []);
  const linked = (o.observaties ?? [])
    .map((id) => bron.obs.get(id))
    .filter(Boolean) as Observatie[];
  const icons = linked.length
    ? `<span class="icard-obs" role="img" aria-label="${esc(`Observaties: ${linked.map((x) => x.naam ?? '').join(', ')}`)}">${linked
        .map((x) => `<span title="${esc(x.naam ?? '')}">${esc(x.icon ?? '')}</span>`)
        .join('')}</span>`
    : '';
  const meta = opdMetaLine(o);
  return `
    <article class="icard icard--opd${onderwerpen && ' icard--ow'}${stack ? ` icard--stack${stack.n > 2 ? ' icard--stack3' : ''}` : ''}${fit === null ? '' : ` vfit vfit--${fit ? 'yes' : 'no'}`}" data-opd-card="${esc(o.id)}"${stack ? ` data-group="${esc(stack.group)}" data-versions="${esc(stack.ids.join(' '))}"` : ''} title="Klik voor een voorbeeld">
      <div class="icard-head">
        ${versionBadge(o)}<button type="button" class="icard-title" data-action="preview" data-id="${esc(o.id)}" title="${esc(o.naam ?? '')}" aria-controls="opd-preview" aria-expanded="false">${esc(o.naam ?? '')}</button>
        ${cardMenuButton({ action: 'opd-menu', id: o.id })}
      </div>
      ${fitChip(fit)}
      <div class="icard-desc">${esc(o.beschrijving ?? '')}</div>
      ${onderwerpen}
      <div class="icard-meta"${fitAttrs(o)}>${meta ? esc(meta) : '—'}</div>
      <div class="icard-foot">
        ${jaarlagenBoxes(o.jaarlagen)}
        <span class="icard-spacer"></span>
        ${icons}
      </div>
      ${
        stack
          ? `<button type="button" class="tstack-toggle vstack-pill" data-action="versions" data-group="${esc(stack.group)}" data-n="${stack.n}" data-matching="${stack.matching}" aria-expanded="false" aria-controls="${esc(stack.trayId)}" aria-label="${esc(`${stack.n} versies van ${o.naam ?? ''} tonen`)}">${esc(pillText(false, stack.n, stack.matching))}</button>`
          : ''
      }
    </article>`;
}

/**
 * The tray of a group (spec 3): the versions other than the face as cards, then (for a teacher
 * who may edit) the dashed tile "+ Versie D toevoegen". Closed it takes no room; versions.ts
 * opens it.
 */
export function versionTrayHtml(
  others: OpdFields[],
  bron: CardBron,
  face: OpdFields,
  info: StackInfo,
  add: { letter: string | null } | null,
): string {
  const title = trayTitle(face.naam ?? '', info);
  const cards = others.map(
    (o, k) =>
      `<div class="ttray-card" data-k="${k}" inert>${opdCardHtml(o, bron, undefined, fitOf(info, o.id))}</div>`,
  );
  if (add)
    cards.push(
      `<div class="ttray-card" data-k="${others.length}" inert><button type="button" class="vtray-add" data-action="add-version" data-id="${esc(face.id)}"${add.letter ? '' : ' disabled title="Er kan geen versie meer bij: Versie Z bestaat al."'}>+ ${add.letter ? `Versie ${esc(add.letter)} toevoegen` : 'Versie toevoegen'}</button></div>`,
    );
  return `
    <div class="ttray vtray" id="${esc(info.trayId)}" data-group="${esc(info.group)}" data-n="${cards.length}" role="group" aria-label="${esc(title)}">
      <svg class="ttray-outline" aria-hidden="true"><path/></svg>
      <div class="ttray-title" aria-hidden="true">${esc(title)}</div>
      <div class="ttray-cards">${cards.join('')}</div>
    </div>`;
}
