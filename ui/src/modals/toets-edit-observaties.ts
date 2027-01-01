// SPDX-License-Identifier: AGPL-3.0-or-later

// The tab Observaties of the toets window: which observaties a toets can have, the chips, and the
// questions before one goes or comes once there are scores. An attempt shows those of its original.

import { confirmDialog } from '../components/dialog';
import { compareNames } from '../domain/ids';
import { obsHasToetstype } from '../domain/rubric';
import type { Exam } from '../domain/types';
import { fitsExamVakken } from '../domain/vakken';
import { Store } from '../store';
import { esc } from '../utils/html';
import { lockedObsBlock } from './exam-fields';

interface Observatie {
  id: string;
  naam?: string;
  icon?: string;
  jaarlagen?: unknown[];
  schoolsoort?: string[];
  toetstypes?: unknown;
  subjects?: string[];
  subject?: string;
}

const obsSubjects = (o: Observatie): string[] =>
  o.subjects?.length ? o.subjects : o.subject ? [o.subject] : [];

export interface ObservatiesPaneel {
  html: string;
  /** The ids that can be ticked; null: an attempt, its observaties are its original's (F-12). */
  offered: string[] | null;
  /** Those of the toets when the window opened. */
  before: string[];
}

/** `nieuw`: a new test, which can go back to step 1 for another vak. */
export function observatiesPaneel(exam: Exam, withVak: Exam, nieuw: boolean): ObservatiesPaneel {
  const before = [...(exam.obs_ids ?? [])];
  if (exam.parent_id) return { html: lockedObsBlock(exam.obs_ids), offered: null, before };
  const offered = (Store.getObservatiesSync() as Observatie[])
    .filter((o) => {
      // Tests offer only observaties of toetstype Toets (F-23, decision 23).
      if (!obsHasToetstype(o, 'toets')) return false;
      if (!(o.jaarlagen ?? []).map(String).includes(String(exam.jaarlaag))) return false;
      // One of the test's vakken (decision 188); a linked one stays listed, but not the choice
      // of a new test that went back to step 1 for another vak.
      if ((nieuw || !before.includes(o.id)) && !fitsExamVakken(obsSubjects(o), withVak))
        return false;
      const obsSS = o.schoolsoort ?? [];
      if (obsSS.length === 0) return true;
      return (exam.schoolsoort ?? []).some((ss) => obsSS.includes(ss));
    })
    .sort((a, b) => compareNames(a.naam, b.naam));
  const html = offered.length
    ? `
      <div class="exam-edit-obs">
        <p class="muted">Aangevinkte observaties kun je bij het invoeren van de scores per leerling geven.${nieuw ? ' Deze stap kun je overslaan: observaties toevoegen kan later ook.' : ''}</p>
        <div id="f-obs-group" class="exam-obs-chips">
          ${offered
            .map(
              (o) =>
                `<button type="button" class="tog-btn exam-obs-chip obs-sel-btn${before.includes(o.id) ? ' selected' : ''}" data-obs-id="${esc(o.id)}" aria-pressed="${before.includes(o.id)}"><span aria-hidden="true">${esc(o.icon)}</span>${esc(o.naam)}</button>`,
            )
            .join('')}
        </div>
      </div>`
    : '<p class="exam-edit-obs muted">Er zijn geen observaties voor deze schoolsoort, deze jaarlaag en dit vak.</p>';
  return { html, offered: offered.map((o) => o.id), before };
}

export interface ObservatiesControls {
  /** The ticked ids; empty for an attempt. */
  read(): string[];
  /** Those of the toets that the user took off after the question about the scores. */
  removed(): string[];
}

export function wireObservaties(
  el: HTMLElement,
  paneel: ObservatiesPaneel,
  o: {
    /** This toets or an attempt of it has scores. */
    scores: boolean;
    hasAttempts: boolean;
    /** How many the toets has, for the tab; at the start and after every change. */
    onCount: (n: number) => void;
  },
): ObservatiesControls {
  const read = () =>
    [...el.querySelectorAll<HTMLElement>('.obs-sel-btn.selected')].map(
      (b) => b.dataset.obsId ?? '',
    );
  const count = () => o.onCount(paneel.offered ? read().length : paneel.before.length);
  count();
  const deselected = new Set<string>();
  el.querySelectorAll<HTMLElement>('.obs-sel-btn').forEach((btn) =>
    btn.addEventListener('click', async () => {
      const obsId = btn.dataset.obsId ?? '';
      if (o.scores) {
        if (btn.classList.contains('selected')) {
          const where = o.hasAttempts ? 'deze toets en al zijn pogingen' : 'deze toets';
          const ok = await confirmDialog(
            `Weet je zeker dat je deze observatie wilt verwijderen uit de toets? Alle geregistreerde indicaties van deze observatie voor ${where} worden verwijderd.`,
            { okLabel: 'Verwijderen', danger: true },
          );
          if (!ok) return;
          deselected.add(obsId);
        } else {
          const ok = await confirmDialog(
            'Er zijn al scores ingevoerd voor deze toets. Een toegevoegde observatie kan achteraf niet meer worden verwijderd. Wil je doorgaan?',
            { okLabel: 'Doorgaan' },
          );
          if (!ok) return;
          deselected.delete(obsId);
        }
      }
      const on = btn.classList.toggle('selected');
      btn.setAttribute('aria-pressed', String(on));
      count();
    }),
  );
  return {
    read,
    // Ticked on and off again changes nothing (m1).
    removed: () => [...deselected].filter((id) => paneel.before.includes(id)),
  };
}
