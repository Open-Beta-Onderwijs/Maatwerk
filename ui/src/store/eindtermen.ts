// SPDX-License-Identifier: AGPL-3.0-or-later

/**
 * The lists of eindtermen and the leerlijnen (1.5): what the page writes itself goes through `update`, so it is redone
 * on the newest file when a colleague saved first. The rest is the core's `eindtermen_wijzig`.
 */

import type {
  EindtermenActie,
  EindtermenGewijzigd,
  EindtermenLijst,
  EindtermenVraag,
  Leerlijn,
  LeerlijnStand,
  LijstStand,
} from '../domain/eindtermen';
import { lijstVan } from '../domain/eindtermen-lijst';
import { planVan } from '../domain/leerlijn';
import { compareVersions } from '../domain/changelog';
import { changed } from './cache';
import { serialize, stampMeta, update } from './io';

const pathOf = (stand: Pick<LijstStand, 'id'>): string => `eindtermen/${stand.id}.json`;

/** Applies `change` to the newest version of the list; throwing from it writes nothing. */
export function updateEindtermen(
  stand: Pick<LijstStand, 'id' | 'schoolsoorten'>,
  change: (lijst: EindtermenLijst) => void,
): Promise<EindtermenLijst> {
  return update<EindtermenLijst>(pathOf(stand), (_current, onDisk) => {
    const lijst = structuredClone(lijstVan({ ...stand, data: onDisk }));
    change(lijst);
    return stampMeta(lijst, onDisk);
  });
}

/** The same for a leerlijn (step M5.6); `programma` null: a vak without one. */
export function updateLeerlijn(
  stand: Pick<LeerlijnStand, 'id' | 'schoolsoorten'>,
  programma: string | null,
  change: (plan: Leerlijn) => void,
): Promise<Leerlijn> {
  return update<Leerlijn>(`leerlijn/${stand.id}.json`, (_current, onDisk) => {
    const plan = structuredClone(planVan({ ...stand, data: onDisk }, programma));
    change(plan);
    return stampMeta(plan, onDisk);
  });
}

/** Loading, copying and removing; after the page's own queued saves of the list. */
export function wijzigEindtermen(
  stand: Pick<LijstStand, 'id'>,
  vraag: EindtermenVraag,
  actie: EindtermenActie,
): Promise<EindtermenGewijzigd> {
  return serialize(pathOf(stand), async () => {
    const result = await window.maatwerk.eindtermenWijzig(vraag, actie);
    changed();
    return result;
  });
}

/** `EINDTERMEN_MIN_APP_VERSION` of the core. */
const EINDTERMEN_VERSIE = '1.5.0';

/**
 * Whether a save of a list now raises `minAppVersion`, which makes Maatwerk 1.3 read-only for the
 * whole school (M5 decision 107). Read from disk: a colleague's save can have done it already.
 */
export async function eersteEindtermen(): Promise<boolean> {
  const school = await window.maatwerk.readJson('school.json');
  const min = (school as { minAppVersion?: unknown } | null)?.minAppVersion;
  return typeof min !== 'string' || compareVersions(min, EINDTERMEN_VERSIE) < 0;
}
