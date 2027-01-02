// SPDX-License-Identifier: AGPL-3.0-or-later

// The lists of the Opdrachten genereren modal (variant B, decision 167, board 106): the
// koppelingen as one table (observaties, grade cards and question cards, each a row with its
// opdrachten below), the students per class on the right, and the shared footer (decision 168).

import { esc } from '../../utils/html';
import {
  cijferCardReason,
  examObsIds,
  opdrachtFitsVak,
  puntenText,
  vraagLabel,
} from '../../domain/opdrachten';
import type { Assignment } from '../../domain/opdrachten';
import { offeredOpdrachten } from '../../domain/opdrachten-filter';
import { tweeNiveaus } from '../../domain/norm-keuze';
import type { CijferCard, Observatie, Opdracht } from '../../domain/types';
import { Store } from '../../store';
import { countLabel, fmtOnder, fmtPunten, includedStudents, pairKey, type OgState } from './state';
import { compareStudents, fullName } from '../../domain/ids';
import { versionName } from '../../domain/versies';

const WARN_ICON =
  '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M12 3 2 20h20L12 3ZM12 10v4M12 17h.01"/></svg>';
const CHEVRON =
  '<svg class="og-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>';

/** "Geen passende opdracht" in --danger with the ways out (board 106). */
const noCandidates = (obs: boolean) => `
  <div class="og-none">
    <span class="og-none-text">${WARN_ICON}Geen passende opdracht</span>
    <button type="button" class="btn btn--text btn--sm" data-action="og-ignore-filter"
      data-obs-filter="${obs ? '1' : ''}">Filter negeren</button>
    <button type="button" class="btn btn--text btn--sm" data-action="og-new-opdracht">Opdracht maken</button>
  </div>`;

/**
 * A list of opdrachten to tick (the two switches decide which, F-36); `data` are the checkbox's
 * data attributes. Under an observatie (`obsId`) the linked opdrachten come first.
 */
function opdrachtItems(state: OgState, selected: string[], data: string, obsId?: string): string {
  const { exam } = state;
  const candidates = offeredOpdrachten(Store.getOpdrachtenSync() as Opdracht[], {
    filter: state.filter,
    selected,
    fits: (o) => Store.opdrachtMatchesExam(o, exam),
    vakOk: (o) => opdrachtFitsVak(o, exam.subject ?? Store.getActiveSubject()),
    obsId,
  }).sort(
    (a, b) =>
      Number(!a.linked) - Number(!b.linked) ||
      versionName(a.opdracht).localeCompare(versionName(b.opdracht), 'nl'),
  );
  if (!candidates.length) return noCandidates(obsId !== undefined);
  return candidates
    .map(({ opdracht: o, fits, linked }) => {
      const tags = [
        linked ? '' : 'niet gekoppeld aan deze observatie',
        fits ? '' : 'past niet bij vak/jaarlaag/schoolsoort van de toets',
      ].filter(Boolean);
      return `
            <label class="og-op-item"${o.beschrijving ? ` title="${esc(o.beschrijving)}"` : ''}>
              <input type="checkbox" ${data} data-op="${esc(o.id)}" ${selected.includes(o.id) ? 'checked' : ''} />
              <span class="og-op-name">${esc(versionName(o))}</span>
              ${tags.length ? `<span class="og-tag">${esc(tags.join(' · '))}</span>` : ''}
            </label>`;
    })
    .join('');
}

/** The student count right of a row; "· krijgen niets" in --danger when nothing is linked. */
function countHtml(n: number | undefined, selected: string[]): string {
  if (n === undefined) return '<span class="og-count"></span>';
  if (n > 0 && !selected.length)
    return `<span class="og-count og-count--none" title="Geen opdracht gekoppeld: deze leerlingen krijgen hiervoor niets.">${n} · krijgen niets</span>`;
  return `<span class="og-count muted">${countLabel(n)}</span>`;
}

/**
 * Don't replace a field the user is typing in (a background refresh). A ticked checkbox is no
 * typing: its row redraws, so the count and "krijgen niets" follow at once.
 */
function isEditing(list: Element): boolean {
  const active = document.activeElement as HTMLInputElement | null;
  if (!active || !list.contains(active)) return false;
  return active.tagName === 'SELECT' || (active.tagName === 'INPUT' && active.type !== 'checkbox');
}

const grens = (card: CijferCard, id: string) =>
  `<input type="text" inputmode="decimal" class="og-cijfer-input" data-action="og-cijfer-onder"
              data-card="${id}" value="${fmtOnder(card.onder)}" aria-label="Cijfergrens" />`;

function renderCijferList(el: HTMLElement, state: OgState): void {
  const list = el.querySelector('.og-cijfer-list')!;
  if (isEditing(list)) return;
  const reasonIcon = cijferCardReason({ onder: 0 }).icon;
  const niveaus = tweeNiveaus(state.exam);
  list.innerHTML = state.cijfer
    .map((card) => {
      const selected = card.opdrachten ?? [];
      const nStudents = state.assignments?.cijferStudents?.[card.id]?.length;
      const card_ = esc(card.id);
      return `
      <div class="og-obs">
        <div class="og-obs-head">
          <span class="og-obs-icon" aria-hidden="true">${reasonIcon}</span>
          ${
            niveaus
              ? `<span class="og-obs-name og-cijfer-head">Cijfer
            <select class="og-vraag-select" data-action="og-cijfer-voor" data-card="${card_}" aria-label="Welk cijfer">${niveaus
              .map((n) => `<option${n === card.voor ? ' selected' : ''}>${n}</option>`)
              .join('')}</select>
            onder
            ${grens(card, card_)}
          </span>`
              : `<label class="og-obs-name og-cijfer-head">Cijfer onder
            ${grens(card, card_)}
          </label>`
          }
          ${countHtml(nStudents, selected)}
          <button type="button" class="btn btn--text og-cijfer-remove" data-action="og-cijfer-remove"
            data-card="${card_}" title="Verwijder deze cijfergrens" aria-label="Verwijder deze cijfergrens">✕</button>
        </div>
        <div class="og-op-list">${opdrachtItems(state, selected, `data-action="og-couple-cijfer" data-card="${card_}"`)}</div>
      </div>`;
    })
    .join('');
}

/** F-14: "Vraag <select> onder <n> punten" rows. */
function renderVraagList(el: HTMLElement, state: OgState): void {
  const list = el.querySelector('.og-vraag-list')!;
  if (isEditing(list)) return;
  const { exam } = state;
  const questions = exam.questions ?? [];
  list.innerHTML = state.vraag
    .map((card) => {
      const selected = card.opdrachten ?? [];
      const nStudents = state.assignments?.vraagStudents?.[card.id]?.length;
      const card_ = esc(card.id);
      const max = questions.find((q) => q.id === card.vraag)?.max_points;
      const options = questions
        .map(
          (q) =>
            `<option value="${esc(q.id)}"${q.id === card.vraag ? ' selected' : ''}>${esc(vraagLabel(exam, q.id))}</option>`,
        )
        .join('');
      return `
      <div class="og-obs" data-vraag-card="${card_}">
        <div class="og-obs-head">
          <span class="og-obs-icon" aria-hidden="true">🔢</span>
          <span class="og-obs-name og-cijfer-head">Vraag
            <select class="og-vraag-select" data-action="og-vraag-vraag" data-card="${card_}" aria-label="Vraag">${options}</select>
            onder
            <input type="text" inputmode="decimal" class="og-cijfer-input" data-action="og-vraag-onder"
              data-card="${card_}" value="${fmtPunten(card.onder)}" aria-label="Puntengrens" />
            punten
            ${max === undefined ? '' : `<span class="muted og-vraag-max">(max. ${esc(puntenText(max))}; N telt mee, leeg niet)</span>`}
          </span>
          ${countHtml(nStudents, selected)}
          <button type="button" class="btn btn--text og-cijfer-remove" data-action="og-vraag-remove"
            data-card="${card_}" title="Verwijder deze vraaggrens" aria-label="Verwijder deze vraaggrens">✕</button>
        </div>
        <div class="og-op-list">${opdrachtItems(state, selected, `data-action="og-couple-vraag" data-card="${card_}"`)}</div>
      </div>`;
    })
    .join('');
}

export function renderObsList(el: HTMLElement, state: OgState): void {
  renderCijferList(el, state);
  renderVraagList(el, state);
  const { exam, coupling, assignments } = state;
  const obsById = Object.fromEntries(
    (Store.getObservatiesSync(exam.subject ?? Store.getActiveSubject()) as Observatie[]).map(
      (o) => [o.id, o],
    ),
  );
  // A PO: its general and category observaties (step 23).
  const rows = examObsIds(exam).map((obsId) => {
    const obs = obsById[obsId];
    if (!obs) return '';
    const selected = coupling[obsId] ?? [];
    const nStudents = assignments?.obsStudents?.[obsId]?.length;
    const items = opdrachtItems(
      state,
      selected,
      `data-action="og-couple" data-obs="${esc(obsId)}"`,
      obsId,
    );
    return `
      <div class="og-obs">
        <div class="og-obs-head">
          <span class="og-obs-icon" aria-hidden="true">${esc(obs.icon)}</span>
          <span class="og-obs-name" title="${esc(obs.uitleg ?? '')}">${esc(obs.naam)}</span>
          ${countHtml(nStudents, selected)}
        </div>
        <div class="og-op-list">${items}</div>
      </div>`;
  });
  el.querySelector('.og-obs-list')!.innerHTML =
    rows.join('') ||
    '<p class="hint og-no-obs">Er zijn geen observaties gekoppeld aan deze toets. Voeg ze toe via "Toets bewerken", of koppel opdrachten aan een cijfer- of vraaggrens hieronder.</p>';
}

/** One row of the student list: a student with one opdracht (user, 2026-12-10). */
export interface StudentRow {
  assignment: Assignment;
  item: Assignment['items'][number];
  key: string;
}

/**
 * The rows per class (classes in list order): a student with two opdrachten is listed twice,
 * sorted by achternaam, then by opdracht name.
 */
export function rowsByClass(students: Assignment[]): [string, StudentRow[]][] {
  const out = new Map<string, StudentRow[]>();
  for (const a of students) {
    const name = a.group?.name ?? 'Zonder groep';
    const rows = a.items.map((item) => ({
      assignment: a,
      item,
      key: pairKey(a.student.id, item.opdracht.id),
    }));
    out.set(name, [...(out.get(name) ?? []), ...rows]);
  }
  for (const rows of out.values()) {
    rows.sort(
      (x, y) =>
        compareStudents(x.assignment.student, y.assignment.student) ||
        versionName(x.item.opdracht).localeCompare(versionName(y.item.opdracht), 'nl'),
    );
  }
  return [...out];
}

/**
 * The students right (board 106): per class a row with a chevron (collapse), a class checkbox
 * and "9 van 9"; per student and opdracht a row (ticked per opdracht), the observation icons
 * before the opdracht name. The search keeps the classes with a match, opened.
 */
export function renderStudentList(el: HTMLElement, state: OgState): void {
  const list = el.querySelector('.og-student-list')!;
  const students = state.assignments?.students ?? [];
  if (!students.length) {
    list.innerHTML =
      '<p class="hint">Geen enkele leerling krijgt een opdracht. Koppel opdrachten aan de observaties, cijfergrenzen of vraaggrenzen links, of geef leerlingen observaties in het scoreoverzicht.</p>';
    renderSummary(el, state);
    return;
  }
  const q = state.search;
  let html = '';
  for (const [className, all] of rowsByClass(students)) {
    const shown = q
      ? all.filter((r) => fullName(r.assignment.student).toLowerCase().includes(q))
      : all;
    if (!shown.length) continue;
    const on = all.filter((r) => !state.excluded.has(r.key)).length;
    const open = !!q || !state.collapsed.has(className);
    const rows = shown
      .map(({ assignment: { student }, item: { opdracht, obs }, key }) => {
        const name = versionName(opdracht);
        return `
        <label class="og-student">
          <input type="checkbox" data-action="og-student" data-key="${esc(key)}"
            ${state.excluded.has(key) ? '' : 'checked'} />
          <span class="og-student-name">${esc(fullName(student))}</span>
          <span class="og-chips"><span class="og-chip" title="${esc([name, ...obs.map((o) => o.naam)].join(' · '))}"><span class="og-chip-icons" aria-hidden="true">${obs
            .map((o) => esc(o.icon))
            .join('')}</span><span class="og-chip-name">${esc(name)}</span></span></span>
        </label>`;
      })
      .join('');
    const cls = esc(className);
    html += `
      <div class="og-class">
        <div class="og-group-head">
          <button type="button" class="og-class-toggle" data-action="og-class-toggle" data-class="${cls}"
            aria-expanded="${open}" aria-label="${open ? 'Inklappen' : 'Uitklappen'}: ${cls}">${CHEVRON}</button>
          <label class="og-class-check">
            <input type="checkbox" data-action="og-class" data-class="${cls}"${on === all.length ? ' checked' : ''}${on > 0 && on < all.length ? ' data-mixed' : ''} />
            <b>${cls}</b>
          </label>
          <span class="muted og-class-count">${on} van ${all.length}</span>
        </div>
        ${open ? `<div class="og-class-rows">${rows}</div>` : ''}
      </div>`;
  }
  list.innerHTML = html || '<p class="hint">Geen leerling gevonden.</p>';
  // A partly ticked class shows the mixed state (not stored in HTML).
  list.querySelectorAll<HTMLInputElement>('input[data-mixed]').forEach((b) => {
    b.indeterminate = true;
  });
  renderSummary(el, state);
}

/** The settings view's footer (decision 168, board 107): Antwoorden left; status and buttons right. */
export function settingsFooter(state: OgState): string {
  return `
    <label class="og-inline-check" data-align="start">
      <input type="checkbox" data-action="og-answers"${state.includeAnswers ? ' checked' : ''} /> Antwoorden meegeven
    </label>
    <span class="og-summary muted"></span>
    <button type="button" class="btn btn--secondary" data-action="og-key">Antwoordsleutel</button>
    <button type="button" class="btn btn--primary" data-action="og-generate">Genereren</button>`;
}

/**
 * The counts: "161 van 170 aan" (rows: a student per opdracht) above the students,
 * "n leerlingen · m opdrachten" in the footer.
 */
export function renderSummary(el: HTMLElement, state: OgState): void {
  const all = (state.assignments?.students ?? []).reduce((sum, e) => sum + e.items.length, 0);
  const included = includedStudents(state);
  const nOps = included.reduce((sum, e) => sum + e.items.length, 0);
  const count = el.querySelector('.og-lln-count');
  if (count) count.textContent = all ? `${nOps} van ${all} aan` : '';
  const summary = el.querySelector('.og-summary');
  if (summary)
    summary.textContent =
      `${included.length} ${included.length === 1 ? 'leerling' : 'leerlingen'} · ` +
      `${nOps} ${nOps === 1 ? 'opdracht' : 'opdrachten'}`;
  for (const action of ['og-generate', 'og-key']) {
    const btn = el.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
    if (btn) btn.disabled = state.busy || nOps === 0;
  }
}
