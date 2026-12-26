// SPDX-License-Identifier: AGPL-3.0-or-later

// The field Onderwerpen of Opdracht bewerken (step M5.8, design spec 4.12): the chips of what the
// opdracht has, and the picker of the question table. What is of another sectie is shown and stays:
// only that sectie can open its lists (M5 decision 50).

import { opdrachtKoppelingen, type OpdrachtKoppeling } from '../domain/opdracht-onderwerpen';
import { vakkenOf } from '../domain/vakken';
import { onModalCleanup, onModalSync } from '../shell/modals';
import type { Dialog } from '../components/dialog';
import { Store } from '../store';
import { laadVoorOpdrachten, type OpdrachtStand } from '../store/onderwerpen';
import { onderwerpChip, tekenChips, wachtChip } from './onderwerp-chips';
import { openOnderwerpKiezer, sluitOnderwerpKiezer } from './onderwerp-kiezer';

export const ONDERWERPEN_VELD = `
  <div class="form-group">
    <span class="form-label" id="op-ow-label">Onderwerpen <span class="form-label-hint">· optioneel</span></span>
    <div class="opd-ow" id="op-ow-group" role="group" aria-labelledby="op-ow-label">
      <ul class="q-chips" role="list" aria-label="Gekozen onderwerpen" hidden></ul>
      <button type="button" class="q-ow__plus" aria-label="+ Onderwerp" aria-haspopup="dialog" aria-expanded="false" title="Onderwerp kiezen">+ Onderwerp</button>
    </div>
  </div>`;

/** The fields that say which lists there are; empty: not chosen. */
interface Gekozen {
  ss: string[];
  vak: string[];
  jl: string[];
}

export interface OnderwerpenVeld {
  /** As they are saved, in the order in which they were linked. */
  ids(): string[];
  /** Schoolsoort, vakken or jaarlagen changed. */
  ververs(): void;
}

const ANDERE_SECTIE =
  'Dit onderwerp is van een andere sectie. Alleen die sectie kan het loskoppelen.';
const MISSCHIEN_ANDERS =
  'Maatwerk kent dit onderwerp niet. Het kan van een andere sectie zijn en blijft daarom gekoppeld.';

export function wireOnderwerpenVeld(
  d: Dialog,
  /** The stored opdracht; null for a new one. */
  opdracht: { id: string; vakken?: string[]; onderwerpen?: string[] } | null,
  gekozen: () => Gekozen,
): OnderwerpenVeld {
  const groep = d.el.querySelector<HTMLElement>('#op-ow-group')!;
  const lijst = groep.querySelector<HTMLElement>('.q-chips')!;
  const knop = groep.querySelector<HTMLElement>('.q-ow__plus')!;
  let ids = [...(opdracht?.onderwerpen ?? [])];
  let stand: OpdrachtStand | null = null;
  let fout = false;

  const admin = Store.isAdminActive();
  const sectie = admin ? '' : (Store.getActiveSubject() ?? '');
  const eigen = new Set(vakkenOf(sectie).map(([key]) => key));
  /** Another sectie has it too, or had it. */
  const gedeeld = () =>
    [...(opdracht?.vakken ?? []), ...gekozen().vak].some((vak) => !eigen.has(vak));

  /** Why it stays, for who may not take it away. */
  function vast(k: OpdrachtKoppeling, compleet: boolean): string | null {
    if (admin) return null;
    if (k.elders) return ANDERE_SECTIE;
    return k.onbekend && compleet && gedeeld() ? MISSCHIEN_ANDERS : null;
  }

  function teken(): void {
    const van = stand;
    const chips = van
      ? opdrachtKoppelingen(van.onderwerpen, ids, van.namen).map((k) => {
          const reden = vast(k, van.compleet);
          return onderwerpChip(k, {
            compleet: van.compleet,
            ...(reden
              ? { vast: reden }
              : {
                  weg: () => {
                    ids = ids.filter((id) => !k.ids.includes(id));
                    teken();
                  },
                }),
          });
        })
      : ids.length
        ? [wachtChip(fout)]
        : [];
    tekenChips(lijst, knop, chips);
  }

  /** The lists of what is chosen, read once until something changes. */
  let gelezen: { key: string; stand: Promise<OpdrachtStand> } | null = null;
  const laad = (): Promise<OpdrachtStand> => {
    const { ss, vak, jl } = gekozen();
    const vraag = {
      sectie,
      vakken: admin ? vak : vak.filter((v) => eigen.has(v)),
      schoolsoorten: ss,
      jaarlagen: jl,
    };
    const key = JSON.stringify(vraag);
    if (gelezen?.key !== key) {
      const nieuw = laadVoorOpdrachten(vraag, opdracht ? [opdracht] : [], ids);
      gelezen = { key, stand: nieuw };
      nieuw.catch(() => {
        if (gelezen?.stand === nieuw) gelezen = null;
      });
    }
    return gelezen.stand;
  };
  const lees = async (): Promise<OpdrachtStand> => {
    const deze = laad();
    try {
      const nieuw = await deze;
      // Another choice was made meanwhile: that one is drawn.
      if (gelezen?.stand === deze) {
        fout = false;
        if (stand !== nieuw) {
          stand = nieuw;
          teken();
        }
      }
      return nieuw;
    } catch (e) {
      if (!gelezen) {
        fout = true;
        teken();
      }
      throw e;
    }
  };
  // The names are needed only when there are some.
  const ververs = () => {
    if (stand || ids.length) void lees().catch(() => {});
  };

  knop.addEventListener('click', () =>
    openOnderwerpKiezer({
      anker: knop,
      in: d.el,
      naam: 'Onderwerp kiezen',
      jaarlagen: gekozen().jl,
      periode: null,
      zonderVak: 'Kies eerst een vak bij Vakken.',
      laad: lees,
      stand: (k, { onderwerpen }) => (onderwerpen.heeft(ids, k) ? 'aan' : 'uit'),
      zet: (k, aan, { onderwerpen }) => {
        ids = aan ? onderwerpen.erbij(ids, k) : onderwerpen.eraf(ids, k);
        teken();
      },
    }),
  );
  onModalCleanup(sluitOnderwerpKiezer, d);
  onModalSync(
    'other',
    (ev) => {
      if (!/^(eindtermen|leerlijn)\//.test(ev.relPath)) return;
      gelezen = null;
      ververs();
    },
    d,
  );
  teken();
  ververs();
  return { ids: () => [...ids], ververs };
}
