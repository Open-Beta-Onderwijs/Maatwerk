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
import { bladNaam } from '../../domain/eindtermen-lijst';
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
export async function magOpslaan(): Promise<boolean> {
  // The demo has no colleagues and no other version.
  if (__MAATWERK_DEMO__) return true;
  // An unreadable `school.json` asks too: better once too often.
  if (!(await Store.eersteEindtermen().catch(() => true))) return true;
  return confirmDialog(
    'Er zijn op school nog geen eindtermen opgeslagen. Zodra je dit opslaat, kan iedereen met ' +
      'Maatwerk 1.3 of ouder alleen nog lezen. Dat geldt voor de hele school, ook voor andere secties.',
    {
      title: 'Heeft iedereen Maatwerk 1.5?',
      okLabel: 'Toch opslaan',
      danger: true,
      focus: 'cancel',
      detailsHtml:
        '<ul class="et-waarschuwing">' +
        '<li>Collega’s met een oudere versie kunnen dan geen scores, toetsen en opdrachten meer opslaan.</li>' +
        '<li>Je kunt dit niet terugdraaien.</li>' +
        '<li>Installeer daarom eerst Maatwerk 1.5 op elke computer. Weet je het niet zeker? Vraag het de beheerder.</li>' +
        '</ul>',
    },
  );
}

/** The places in a select, grouped by domein. */
export function plekOpties(bladen: readonly Blad[]): HTMLElement[] {
  const groups = new Map<string, HTMLOptGroupElement>();
  const out: HTMLElement[] = [];
  for (const b of bladen) {
    const option = h('option', { value: b.id }, bladNaam(b));
    if (b.id === b.domein.id) {
      out.push(option);
      continue;
    }
    let group = groups.get(b.domein.id);
    if (!group) {
      group = h('optgroup', { label: bladNaam(b.domein) });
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
export function probleem(p: EindtermenPagina, change: (l: EindtermenLijst) => void): string | null {
  try {
    change(structuredClone(p.lijst));
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}
