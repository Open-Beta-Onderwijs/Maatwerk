// SPDX-License-Identifier: AGPL-3.0-or-later

// What the windows of Instellingen › Eindtermen get from the page, and the question before the first
// save of all (M5 decision 107).

import { confirmDialog } from '../../components/dialog';
import type {
  EindtermenActie,
  EindtermenCatalogus,
  EindtermenGewijzigd,
  EindtermenLijst,
  EindtermenVraag,
  LijstStand,
} from '../../domain/eindtermen';
import type { Blad } from '../../domain/eindtermen-lijst';
import { plekNaam } from '../../domain/eindtermen-lijst';
import { Store, type School } from '../../store';
import { h } from '../../utils/dom';

/** The list that the page shows; the fields follow every save. */
export interface EindtermenPagina {
  readonly school: School;
  readonly sectie: string;
  readonly vraag: EindtermenVraag;
  /** `Wiskunde B · vwo & gymnasium`. */
  readonly titel: string;
  readonly catalogus: EindtermenCatalogus;
  readonly stand: LijstStand;
  readonly lijst: EindtermenLijst;
  readonly bladen: readonly Blad[];
  /**
   * Writes a change of the list and shows it: after the question about 1.3, on the newest file.
   * False when nothing was saved; the reason is on screen then.
   */
  bewaar(change: (l: EindtermenLijst) => void, done?: string): Promise<boolean>;
  /** The same for what the core does; null when nothing was saved. */
  actie(a: EindtermenActie, done?: string): Promise<EindtermenGewijzigd | null>;
  /** For a window's `onClose`: the focus back to where the window was opened. */
  terug(): void;
}

/**
 * Before a save that makes Maatwerk 1.3 read-only for the whole school. True: go on. Annuleren has
 * the focus, and nothing is written then.
 */
export const magOpslaan = (wat = 'eindtermen'): Promise<boolean> =>
  vraagVoor15(`Er zijn op school nog geen ${wat} opgeslagen.`);

/** The same for a toets with something new; `aanleiding` is the sentence that says what. */
export const vraagVoor15 = (aanleiding: string): Promise<boolean> => vraagVersie('1.5', aanleiding);

/** For what 1.5 does not know (M6 decision 70); `gevolg`: what it shows of this toets from then on. */
export const vraagVoor16 = (aanleiding: string, gevolg: string): Promise<boolean> =>
  vraagVersie('1.6', aanleiding, gevolg);

async function vraagVersie(
  versie: '1.5' | '1.6',
  aanleiding: string,
  gevolg = '',
): Promise<boolean> {
  // The demo has no colleagues and no other version.
  if (__MAATWERK_DEMO__) return true;
  // An unreadable `school.json` asks too: better once too often.
  if (!(await Store.eersteVoorVersie(`${versie}.0`).catch(() => true))) return true;
  return confirmDialog(
    `${aanleiding} Zodra je dit opslaat, kan iedereen met ` +
      'een oudere versie van Maatwerk alleen nog lezen. Dat geldt voor de hele school, ook voor andere secties.',
    {
      title: `Heeft iedereen Maatwerk ${versie}?`,
      okLabel: 'Toch opslaan',
      focus: 'cancel',
      detailsHtml:
        '<ul class="et-waarschuwing">' +
        '<li>Zij kunnen dan geen scores, toetsen en opdrachten meer opslaan.</li>' +
        (gevolg ? `<li>${gevolg}</li>` : '') +
        '<li>Je kunt dit niet terugdraaien.</li>' +
        `<li>Installeer daarom eerst Maatwerk ${versie} op elke computer. Weet je het niet zeker? Vraag het de beheerder.</li>` +
        (gevolg
          ? '<li>Wil je nog wachten? Annuleer en kies RTTI, N-term en Eén cijfer.</li>'
          : '') +
        '</ul>',
    },
  );
}

/** The places in a select, grouped by domein. */
export function plekOpties(bladen: readonly Blad[]): HTMLElement[] {
  const groups = new Map<string, HTMLOptGroupElement>();
  const out: HTMLElement[] = [];
  for (const b of bladen) {
    const option = h('option', { value: b.id }, plekNaam(b));
    if (b.id === b.domein.id) {
      out.push(option);
      continue;
    }
    let group = groups.get(b.domein.id);
    if (!group) {
      group = h('optgroup', { label: plekNaam({ ...b, ...b.domein }) });
      groups.set(b.domein.id, group);
      out.push(group);
    }
    group.append(option);
  }
  return out;
}

/** `1 onderwerp`, `3 onderwerpen`. */
export const aantal = (n: number, een: string, meer: string): string =>
  `${n} ${n === 1 ? een : meer}`;

/** Runs a change on a copy: what is wrong with it, or null. */
export const probleem = (
  p: EindtermenPagina,
  change: (l: EindtermenLijst) => void,
): string | null => probleemVan(p.lijst, change);

export function probleemVan<T>(data: T, change: (data: T) => void): string | null {
  try {
    change(structuredClone(data));
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
