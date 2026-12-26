// SPDX-License-Identifier: AGPL-3.0-or-later

// What the windows of Instellingen › Doorlopende leerlijn get from the page.

import type { EindtermenLijst, Hoofdstuk, Leerlijn } from '../../domain/eindtermen';
import { jaarlagenVan } from '../../domain/leerlijn';
import type { KeuzeDomein, LeerlijnItems } from '../../domain/leerlijn-items';
import type { Vak } from '../../domain/types';

/** What is said after a save; a function when that follows from the change. */
export type Gezegd = string | (() => string);

/** The plan that the page shows; the fields follow every save. */
export interface LeerlijnPagina {
  /** `Wiskunde B · vwo & gymnasium`. */
  readonly titel: string;
  readonly vak: Vak;
  readonly schoolsoorten: readonly string[];
  /** How many the school has. */
  readonly periodes: number;
  readonly plan: Leerlijn;
  readonly lijst: EindtermenLijst;
  readonly items: LeerlijnItems;
  /** What this plan can take from. */
  readonly boom: readonly KeuzeDomein[];
  /**
   * Writes a change of the plan and shows it, on the newest file. False when nothing was saved; the
   * reason is on screen then.
   */
  bewaar(change: (plan: Leerlijn) => void, done?: Gezegd): Promise<boolean>;
  /** For a window's `onClose`: the focus back to where the window was opened. */
  terug(): void;
}

export const jaarlagen = (p: LeerlijnPagina): string[] =>
  jaarlagenVan(p.vak.jaarlagen, p.schoolsoorten, p.plan);

/** `4 · P2`, `4 · P2-3`: short, for beside an onderwerp. */
export const plekKort = (x: Pick<Hoofdstuk, 'jaarlaag' | 'periodes'>): string =>
  `${x.jaarlaag} · P${x.periodes.join('-')}`;
