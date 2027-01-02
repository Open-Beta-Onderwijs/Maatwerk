// SPDX-License-Identifier: AGPL-3.0-or-later

// MODAL: Opdrachten genereren (opened from an exam card on the Toetsen screen).
//
// Couples the exam's observaties to opdrachten (exam.opdrachten), and grade cards "Cijfer onder …"
// (exam.opdrachtenCijfer) and question cards "Vraag … onder … punten" (exam.opdrachtenVraag,
// F-14) too, shows which students receive which opdracht and compiles them into one PDF: one
// block per student, ordered by group and name, each starting on an odd page.

import { userMessage } from '../../bridge/errors';
import { changedByName } from '../../sync';
import {
  closeModal,
  onModalCleanup,
  onModalSync,
  openModal,
  showReloadNotice,
} from '../../shell/modals';
import { toast } from '../../shell/toast';
import type { Dialog } from '../../components/dialog';
import { isPrintRequest } from '../../utils/pdf-frame';
import { round1 } from '../../domain/core';
import { parseDecimal } from '../../domain/format';
import { tweeNiveaus } from '../../domain/norm-keuze';
import type { CijferCard, Exam, Niveau, VraagCard } from '../../domain/types';
import { opdrachtenFilterOf } from '../../domain/opdrachten-filter';
import { isTotalExam } from '../../domain/total-exam';
import { Store } from '../../store';
import { opaqueId } from '../../domain/v2';
import { printOutput } from '../rapport';
import { openOpdrachtModal } from '../opdracht-edit';
import { generate } from './generate';
import {
  renderObsList,
  renderStudentList,
  renderSummary,
  rowsByClass,
  settingsFooter,
} from './lists';
import { couplingJson, fmtOnder, fmtPunten, pairKey, type OgState } from './state';

export async function openOpdrachtenGenererenModal(examId: string, year: string): Promise<void> {
  const exam = (Store.getExamsSync(year) as Exam[]).find((e) => e.id === examId);
  if (!exam) return;
  const subject = exam.subject ?? Store.getActiveSubject()!;
  await Promise.all([Store.getOpdrachten(), Store.getObservaties(subject)]);

  const state: OgState = {
    exam,
    coupling: Store.getOpdrachtCoupling(exam),
    cijfer: Store.getOpdrachtCijferCards(exam),
    vraag: Store.getOpdrachtVraagCards(exam),
    savedJson: '',
    filter: opdrachtenFilterOf(exam),
    excluded: new Set(),
    includeAnswers: true,
    assignments: null,
    busy: false,
    collapsed: new Set(),
    search: '',
  };
  state.savedJson = couplingJson(state);
  // A total exam's P, B, D are no questions to link (decision 99).
  const hasQuestions = !!exam.questions?.length && !isTotalExam(exam);

  openModal({
    key: 'opdrachten-genereren',
    title: 'Opdrachten genereren',
    subtitle: exam.title,
    className: 'modal-pdf modal-og',
    fixedHeight: true,
    // Variant B (decision 167, board 106): the koppelingen left, the students right, half each
    // and each with its own scroll (user, 2026-12-10); one shared footer (decision 168).
    body: `
     <div class="og-root">
     <div class="og-settings">
       <section class="og-kop" aria-labelledby="og-kop-title">
         <div class="og-kop-head">
           <h3 id="og-kop-title">Koppelingen</h3>
           <span class="muted">welke opdracht krijgt een leerling, en waarom</span>
         </div>
         <div class="og-filter">
           <label class="og-inline-check" title="Ook opdrachten voor een ander vak, een andere jaarlaag of schoolsoort">
             <input type="checkbox" data-action="og-negeer-jaarlaag"${state.filter.negeerJaarlaag ? ' checked' : ''} /> Negeer jaarlaag &amp; schoolsoort
           </label>
           <label class="og-inline-check" title="Bij een observatie ook opdrachten die niet aan die observatie gekoppeld zijn">
             <input type="checkbox" data-action="og-negeer-observatie"${state.filter.negeerObservatie ? ' checked' : ''} /> Negeer observatie
           </label>
         </div>
         <div class="og-table">
           <div class="og-obs-list"></div>
           <div class="og-cijfer-list"></div>
           <div class="og-vraag-list"></div>
           <div class="og-card-add">
             <button type="button" class="btn btn--text btn--sm" data-action="og-cijfer-add">+ Cijfer onder … toevoegen</button>
             ${
               hasQuestions
                 ? `<button type="button" class="btn btn--text btn--sm" data-action="og-vraag-add">+ Vraag onder … punten toevoegen</button>`
                 : ''
             }
           </div>
         </div>
         <p class="og-kop-hint">Een leerling met meer observaties krijgt één opdracht met alles erin. Wijzig je hier iets, dan rekent de lijst rechts meteen mee.</p>
       </section>
       <section class="og-lln" aria-labelledby="og-lln-title">
         <div class="og-lln-head">
           <h3 id="og-lln-title">Leerlingen</h3>
           <span class="og-lln-count muted"></span>
           <span class="og-spacer"></span>
           <input type="search" class="og-search" placeholder="Zoek leerling" aria-label="Zoek leerling" data-action="og-search" />
           <span class="og-student-toggles">
             <button type="button" class="btn btn--text" data-action="og-all-on">Alles aan</button>
             <button type="button" class="btn btn--text" data-action="og-all-off">Alles uit</button>
           </span>
         </div>
         <div class="og-student-list"><div class="rapport-spinner">Leerlingen worden geladen…</div></div>
       </section>
     </div>
     <div class="og-result" hidden>
       <div class="rapport-modal-content og-result-content"></div>
     </div>
     </div>`,
    onShow: (el: HTMLElement, d: Dialog) => initModal(el, d, state, year),
    onClose: () => saveCoupling(state, year),
  });
}

// ── Recomputing and saving ────────────────────────────────────────────────────

// Recompute who gets what (after a coupling change or a background change).
let recomputeSeq = 0;
async function recompute(el: HTMLElement, state: OgState, year: string): Promise<void> {
  const seq = ++recomputeSeq;
  const assignments = await Store.getOpdrachtAssignments(
    state.exam,
    year,
    state.coupling,
    state.cijfer,
    state.vraag,
  );
  if (seq !== recomputeSeq || !el.isConnected) return;
  state.assignments = assignments;
  renderObsList(el, state);
  renderStudentList(el, state);
}

async function saveCoupling(state: OgState, year: string): Promise<void> {
  const json = couplingJson(state);
  if (json === state.savedJson) return;
  try {
    state.exam = await Store.setExamOpdrachten(
      state.exam.id,
      state.coupling,
      year,
      state.exam.subject,
      state.cijfer,
      state.vraag,
      state.filter,
    );
    state.savedJson = json;
  } catch (e) {
    toast(`Koppeling kon niet worden opgeslagen. ${userMessage(e)}`, 'error');
  }
}

/** A new grade card: with two marks for the first level that has none yet, else the lower. */
function newCijferCard(state: OgState): CijferCard {
  const niveaus = tweeNiveaus(state.exam);
  const voor = niveaus?.find((n) => !state.cijfer.some((c) => c.voor === n)) ?? niveaus?.[0];
  return { id: opaqueId('cijfer'), onder: 5.5, ...(voor ? { voor } : {}), opdrachten: [] };
}

/** A new question card: the first question, below half its points (rounded up). */
function newVraagCard(exam: Exam): VraagCard {
  const q = exam.questions[0]!;
  return {
    id: opaqueId('vraag'),
    vraag: q.id,
    // Punten, not a grade: the UI may round it (decision 224).
    onder: Math.max(1, Math.ceil(q.max_points / 2)),
    opdrachten: [],
  };
}

/** Ticks or unticks `op` in `list`. */
const toggled = (list: string[] | undefined, op: string, on: boolean): string[] => [
  ...(list ?? []).filter((id) => id !== op),
  ...(on ? [op] : []),
];

// ── Wiring ────────────────────────────────────────────────────────────────────

function onChange(el: HTMLElement, state: OgState, year: string, t: HTMLInputElement): void {
  const cijferCard = () => state.cijfer.find((c) => c.id === t.dataset.card);
  const vraagCard = () => state.vraag.find((c) => c.id === t.dataset.card);
  switch (t.dataset.action) {
    case 'og-negeer-jaarlaag':
    case 'og-negeer-observatie':
      if (t.dataset.action === 'og-negeer-jaarlaag') state.filter.negeerJaarlaag = t.checked;
      else state.filter.negeerObservatie = t.checked;
      renderObsList(el, state);
      break;
    case 'og-answers':
      state.includeAnswers = t.checked;
      break;
    case 'og-couple': {
      const obs = t.dataset.obs!;
      state.coupling[obs] = toggled(state.coupling[obs], t.dataset.op!, t.checked);
      void recompute(el, state, year);
      break;
    }
    case 'og-couple-cijfer':
    case 'og-couple-vraag': {
      const card = t.dataset.action === 'og-couple-cijfer' ? cijferCard() : vraagCard();
      if (!card) break;
      card.opdrachten = toggled(card.opdrachten, t.dataset.op!, t.checked);
      void recompute(el, state, year);
      break;
    }
    case 'og-cijfer-onder': {
      const card = cijferCard();
      if (!card) break;
      const n = parseDecimal(t.value);
      if (t.value.trim() === '' || isNaN(n) || n <= 1 || n > 10) {
        toast('Vul een cijfergrens in tussen 1,0 en 10,0.', 'error');
        t.value = fmtOnder(card.onder);
        break;
      }
      card.onder = round1(n);
      t.value = fmtOnder(card.onder);
      t.blur(); // lets the refresh re-render the card
      void recompute(el, state, year);
      break;
    }
    case 'og-cijfer-voor': {
      const card = cijferCard();
      if (!card) break;
      card.voor = t.value as Niveau;
      t.blur(); // lets the refresh re-render the card
      void recompute(el, state, year).then(() => {
        // Back to the field, unless the user went on.
        if (document.activeElement === document.body)
          el.querySelector<HTMLElement>(
            `[data-action="og-cijfer-voor"][data-card="${CSS.escape(card.id)}"]`,
          )?.focus();
      });
      break;
    }
    case 'og-vraag-vraag': {
      const card = vraagCard();
      if (!card) break;
      card.vraag = t.value;
      t.blur();
      void recompute(el, state, year);
      break;
    }
    case 'og-vraag-onder': {
      const card = vraagCard();
      if (!card) break;
      const n = parseDecimal(t.value);
      // Above 0 (nothing is below 0 points); at most a point above the question's maximum.
      if (t.value.trim() === '' || isNaN(n) || n <= 0 || n > 1000) {
        toast('Vul een puntengrens in groter dan 0.', 'error');
        t.value = fmtPunten(card.onder);
        break;
      }
      // Punten, not a grade: rounded to hundredths in the UI (decision 224).
      card.onder = Math.round(n * 100) / 100;
      t.value = fmtPunten(card.onder);
      t.blur();
      void recompute(el, state, year);
      break;
    }
    case 'og-student':
      if (t.checked) state.excluded.delete(t.dataset.key!);
      else state.excluded.add(t.dataset.key!);
      renderStudentList(el, state); // the class's "n van m" and checkbox follow
      break;
    case 'og-class':
      for (const [name, rows] of rowsByClass(state.assignments?.students ?? [])) {
        if (name !== t.dataset.class) continue;
        for (const { key } of rows) {
          if (t.checked) state.excluded.delete(key);
          else state.excluded.add(key);
        }
      }
      renderStudentList(el, state);
      break;
  }
}

/** Back from the result view to the koppelingen (the footer's "← Terug naar koppelingen"). */
function showSettings(el: HTMLElement, dialog: Dialog, state: OgState): void {
  el.querySelector<HTMLElement>('.og-result')!.hidden = true;
  el.querySelector<HTMLElement>('.og-settings')!.hidden = false;
  el.querySelector('.og-result-content')!.innerHTML = '';
  dialog.setFooterHtml(settingsFooter(state));
  renderSummary(el, state);
}

function onClick(
  el: HTMLElement,
  dialog: Dialog,
  state: OgState,
  year: string,
  target: HTMLElement,
): void {
  const actionEl = target.closest<HTMLElement>('[data-action]');
  const action = actionEl?.dataset.action;
  const save = () => saveCoupling(state, year);
  switch (action) {
    case 'og-generate':
      void generate(el, dialog, state, year, 'student', save);
      break;
    case 'og-key':
      void generate(el, dialog, state, year, 'key', save);
      break;
    case 'og-close':
      closeModal();
      break;
    case 'og-class-toggle': {
      const name = actionEl!.dataset.class!;
      if (state.collapsed.has(name)) state.collapsed.delete(name);
      else state.collapsed.add(name);
      renderStudentList(el, state);
      el.querySelector<HTMLElement>(
        `[data-action="og-class-toggle"][data-class="${CSS.escape(name)}"]`,
      )?.focus();
      break;
    }
    case 'og-ignore-filter': {
      // "Geen passende opdracht": switch the filters off that hide candidates (board 106).
      state.filter.negeerJaarlaag = true;
      if (actionEl!.dataset.obsFilter) state.filter.negeerObservatie = true;
      el.querySelector<HTMLInputElement>('[data-action="og-negeer-jaarlaag"]')!.checked =
        state.filter.negeerJaarlaag;
      el.querySelector<HTMLInputElement>('[data-action="og-negeer-observatie"]')!.checked =
        state.filter.negeerObservatie;
      renderObsList(el, state);
      break;
    }
    case 'og-new-opdracht':
      void openOpdrachtModal(null, () => {
        if (!el.isConnected) return;
        renderObsList(el, state);
        void recompute(el, state, year);
      });
      break;
    case 'og-cijfer-add':
      state.cijfer.push(newCijferCard(state));
      renderObsList(el, state);
      void recompute(el, state, year);
      break;
    case 'og-vraag-add':
      state.vraag.push(newVraagCard(state.exam));
      renderObsList(el, state);
      void recompute(el, state, year);
      break;
    case 'og-cijfer-remove':
      state.cijfer = state.cijfer.filter((c) => c.id !== actionEl!.dataset.card);
      renderObsList(el, state);
      void recompute(el, state, year);
      break;
    case 'og-vraag-remove':
      state.vraag = state.vraag.filter((c) => c.id !== actionEl!.dataset.card);
      renderObsList(el, state);
      void recompute(el, state, year);
      break;
    case 'og-back':
      if (!state.busy) showSettings(el, dialog, state);
      break;
    case 'og-all-on':
    case 'og-all-off':
      for (const { student, items } of state.assignments?.students ?? []) {
        for (const { opdracht } of items) {
          const key = pairKey(student.id, opdracht.id);
          if (action === 'og-all-on') state.excluded.delete(key);
          else state.excluded.add(key);
        }
      }
      renderStudentList(el, state);
      break;
  }
}

/** `el`: the whole dialog (body and footer). */
function initModal(el: HTMLElement, dialog: Dialog, state: OgState, year: string): void {
  const { exam } = state;
  const subject = exam.subject ?? Store.getActiveSubject()!;
  dialog.setFooterHtml(settingsFooter(state));

  el.addEventListener('change', (e) => onChange(el, state, year, e.target as HTMLInputElement));
  el.addEventListener('click', (e) => onClick(el, dialog, state, year, e.target as HTMLElement));
  // The student search (board 106): the classes with a match, opened.
  el.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.dataset.action !== 'og-search') return;
    state.search = t.value.trim().toLowerCase();
    renderStudentList(el, state);
  });

  // The PDF viewer's "Afdrukken" button: a named copy in rapporten/<schooljaar>/,
  // opened in the system viewer (ADR-0002 section 9).
  const onMessage = (e: MessageEvent) => {
    if (isPrintRequest(e) && state.printPath) void printOutput(state.printPath, state.printName);
  };
  window.addEventListener('message', onMessage);
  onModalCleanup(() => window.removeEventListener('message', onMessage));

  // Background changes by colleagues. Scores, groups, students and opdrachten only
  // change who gets what: recompute silently. A change to this exam reloads.
  let timer: ReturnType<typeof setTimeout> | undefined;
  const refresh = () => {
    clearTimeout(timer);
    timer = setTimeout(() => void recompute(el, state, year), 400);
  };
  onModalCleanup(() => clearTimeout(timer));
  onModalSync('scores', (ev) => {
    if (ev.year === year && ev.subject === subject) refresh();
  });
  onModalSync('students', (ev) => {
    if (ev.year === year) refresh();
  });
  onModalSync('group', (ev) => {
    if (ev.year === year) refresh();
  });
  onModalSync('opdracht', refresh);
  onModalSync('observatie', refresh);
  onModalSync('exam', async (ev) => {
    if (ev.id !== exam.id || ev.year !== year) return;
    const who = await changedByName(ev);
    if (!ev.after) {
      state.savedJson = couplingJson(state); // nothing left to save to
      showReloadNotice(`Deze toets is verwijderd door ${who}.`, closeModal);
      return;
    }
    // Keep our unsaved coupling choices; the reopened modal starts from the
    // exam as it is now.
    showReloadNotice(
      `Deze toets is gewijzigd door ${who}. Het venster wordt opnieuw geladen.`,
      async () => {
        await saveCoupling(state, year);
        void openOpdrachtenGenererenModal(exam.id, year);
      },
    );
  });

  renderObsList(el, state);
  void recompute(el, state, year);
}
