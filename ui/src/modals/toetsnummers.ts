// SPDX-License-Identifier: AGPL-3.0-or-later

// New toetsnummers for a change of the vakken, secties or combinations (M3 decision 90): the core
// makes the list, this dialog shows it, and nothing is saved before "Opslaan en nummeren". The
// core checks at saving that the list still holds; if not, the new one is shown. "Nummers
// herstellen" does the same for the double numbers an interrupted change left.

import { errorCode } from '../bridge/errors';
import type { Json } from '../bridge/api';
import { openDialog } from '../components/dialog';
import type { HernummerPlan, HernummerRij } from '../domain/vak-catalogue';
import { Store, type School } from '../store';
import { h } from '../utils/dom';

/** How often a change that others keep overtaking is tried again. */
const TRIES = 5;

const conflict = (e: unknown) => errorCode(e) === 'conflict';
const isEmpty = (p: HernummerPlan) => !p.toetsen.length && !p.andereJaren;
const toetsen = (n: number) => (n === 1 ? '1 toets' : `${n} toetsen`);

/** The rows under the heading of their category. */
function planTable(rows: readonly HernummerRij[]): HTMLElement {
  const koppen = [...new Set(rows.map((r) => r.kop))];
  return h(
    'table',
    { class: 'inst-table nummer-table' },
    h(
      'thead',
      {},
      h('tr', {}, ...['Nu', 'Wordt', 'Toets'].map((t) => h('th', { scope: 'col' }, t))),
    ),
    ...koppen.map((kop) =>
      h(
        'tbody',
        {},
        h('tr', {}, h('th', { colspan: 3, scope: 'rowgroup', class: 'nummer-table__kop' }, kop)),
        ...rows
          .filter((r) => r.kop === kop)
          .map((r) =>
            h(
              'tr',
              {},
              h('td', { class: 'nummer-table__nr' }, r.oud || '—'),
              h('td', { class: 'nummer-table__nr nummer-table__nr--new' }, r.nieuw),
              h('td', {}, r.titel),
            ),
          ),
      ),
    ),
  );
}

/** Asks to confirm the list. `changed`: an earlier list no longer held. */
function askPlan(
  plan: HernummerPlan,
  { changed, repair }: { changed: boolean; repair: boolean },
): Promise<boolean> {
  const n = plan.toetsen.length;
  const other = plan.andereJaren;
  const body = h(
    'div',
    { class: 'nummer-plan' },
    changed &&
      h(
        'p',
        { class: 'inst-notice', role: 'status' },
        'De gegevens zijn intussen gewijzigd. Dit is de nieuwe lijst; er is nog niets opgeslagen.',
      ),
    n > 0 &&
      h(
        'p',
        {},
        repair
          ? `In ${plan.schooljaar} staan nummers dubbel. ${toetsen(n)} ${n === 1 ? 'krijgt' : 'krijgen'} een nieuw nummer.`
          : `Door deze wijziging ${n === 1 ? 'krijgt' : 'krijgen'} ${toetsen(n)} van ${plan.schooljaar} een ander nummer. Scores, herkansingen, berichten en opdrachten blijven eraan gekoppeld.`,
      ),
    n > 0 && planTable(plan.toetsen),
    other > 0 &&
      h(
        'p',
        { class: 'inst-card__line' },
        `${toetsen(other)} van andere schooljaren ${other === 1 ? 'houdt het eigen nummer, maar toont' : 'houden hun nummer, maar tonen'} andere letters. Daar kan een nummer dan dubbel voorkomen.`,
      ),
  );
  return new Promise((resolve) => {
    let ok = false;
    openDialog({
      title: repair ? 'Nummers herstellen' : 'Nieuwe toetsnummers',
      size: 'form',
      dialogId: 'toetsnummers',
      body,
      onClose: () => resolve(ok),
      footer: [
        { label: 'Annuleren', onClick: 'close' },
        {
          label: repair ? 'Herstellen' : 'Opslaan en nummeren',
          variant: 'primary',
          id: 'nummeren',
          onClick: (d) => {
            ok = true;
            d.close();
          },
        },
      ],
    });
  });
}

/**
 * Saves a change of `school.json`, made on the newest file. When it gives exams another number the
 * list is confirmed first. False: cancelled, nothing is saved. `change` returns the new school (it
 * may run more than once) and throws when it no longer applies.
 */
export async function saveSchool(change: (school: School) => School): Promise<boolean> {
  let changed = false;
  for (let i = 1; ; i++) {
    Store.invalidateSchool();
    const old = (await Store.loadSchool()) ?? {};
    const next = change(structuredClone(old));
    const plan = await window.maatwerk.renumberPlan(next as Json);
    try {
      if (isEmpty(plan)) {
        // Nothing to confirm, but exams may change category with the same badge: only the core's
        // own write may do that. No exam is written, so only the school is read again.
        const done = await window.maatwerk.renumberApply(next as Json, plan.controle);
        Store.invalidateSchool();
        await Store.loadSchool();
        if (done.toegepast) return true;
      } else if (!(await askPlan(plan, { changed, repair: false }))) return false;
      else if (await applied(next as Json, plan)) return true;
    } catch (e) {
      if (!conflict(e) || i >= TRIES) throw e;
    }
    changed = true;
  }
}

/** The list of "Nummers herstellen"; null: no double numbers. */
export async function doubleNumbers(): Promise<HernummerPlan | null> {
  const plan = await window.maatwerk.renumberPlan(null);
  return plan.toetsen.length ? plan : null;
}

/** "Nummers herstellen": confirms and writes the list. False: cancelled. */
export async function repairNumbers(): Promise<boolean> {
  for (let changed = false; ; changed = true) {
    const plan = await doubleNumbers();
    if (!plan) return true;
    if (!(await askPlan(plan, { changed, repair: true }))) return false;
    if (await applied(null, plan)) return true;
  }
}

async function applied(school: Json | null, plan: HernummerPlan): Promise<boolean> {
  try {
    return (await window.maatwerk.renumberApply(school, plan.controle)).toegepast;
  } finally {
    // Also after a failure: the school may be saved and some numbers not.
    await Store.reloadSchoolAndExams();
  }
}
