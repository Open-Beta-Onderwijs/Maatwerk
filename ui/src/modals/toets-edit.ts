// SPDX-License-Identifier: AGPL-3.0-or-later

// Toets bewerken, a new attempt, and steps 2 and 3 of a new test (design spec 4.11): the fields
// with the groepen, the question table, and the observaties in tabs (M5 decisions 58 and 137), with the totals
// in the footer. A new test has its fields in step 1 (toets-nieuw.ts).

import { formSnapshot, guardModalClose, onModalCleanup, openModal } from '../shell/modals';
import { runSave } from '../components/button';
import { confirmDialog, type Dialog } from '../components/dialog';
import { yearSelects } from '../shell/year-selects';
import { toast } from '../shell/toast';
import { editedExam, type ExamForm } from '../domain/exam-edit';
import { pointTotals, questionSummary } from '../domain/exam-info';
import { normKeuze, normRegel } from '../domain/norm-keuze';
import { isPo } from '../domain/po';
import { CHANGE_AFTER_SCORES } from '../domain/question-locks';
import { numbered, type NumberedQuestion } from '../domain/question-structure';
import { niveauVan, opgeslagen, type TaxonomieKeuze, taxonomieVan } from '../domain/taxonomie';
import type { Exam } from '../domain/types';
import { renderToetsen } from '../screens/toetsen';
import { Store } from '../store';
import { wireSpinners } from '../utils/spinners';
import { chosenPeriode } from './exam-fields';
import { sluitOnderwerpKiezer } from './onderwerp-kiezer';
import { openNewExamModal } from './toets-nieuw';
import { gegevensHtml } from './toets-edit-gegevens';
import { meldWijziging, toetsKop } from './toets-edit-kop';
import { observatiesPaneel, wireObservaties } from './toets-edit-observaties';
import { onderwerpBron } from './toets-edit-onderwerpen';
import { slaToetsOp } from './toets-edit-opslaan';
import { wisNiveaus } from './taxonomie-keuze';
import { readTotalQuestions, totalMaximaChanged, totalPointsHtml } from './toets-edit-total';
import { wireVelden } from './toets-edit-velden';
import { VRAGEN_HTML, type VragenControls, wireVragen } from './toets-edit-vragen';
import { isTotalExam } from '../domain/total-exam';
import { examVakken } from '../domain/vakken';
import { scoredStudents } from './exam-groepen';
import { hasVakField } from './vak-field';

export async function openExamModal(
  existingId: string | null,
  afterSave: (() => void) | null = null,
): Promise<void> {
  const cfg = await Store.getConfig();
  const year: string = yearSelects().toetsenYear.getValue() || cfg.activeYear;
  await Store.loadYear(year);

  if (!existingId) {
    openNewExamModal(year, afterSave);
    return;
  }

  const found = (await Store.getExams(year)).find((e) => e.id === existingId);
  // A colleague deleted it before the list redrew (review 1.0 m53).
  if (!found) {
    toast('Deze toets bestaat niet meer.', 'info');
    return;
  }
  const exam: Exam = structuredClone(found);
  const hasScores: boolean = await Store.examHasScores(exam.id, year);
  const resits: Exam[] = Store.getResitsSync(exam.id, year);
  // Removing an observatie from the original also removes it from its attempts' scores.
  const attemptsHaveScores =
    hasScores ||
    (await Promise.all(resits.map((r) => Store.examHasScores(r.id, year)))).some(Boolean);
  const highest: Record<string, number> = hasScores
    ? await Store.highestEnteredScores(exam, year)
    : {};
  showExamEditor(exam, {
    year,
    afterSave,
    isEdit: true,
    hasScores,
    highest,
    attemptsHaveScores,
    scored: attemptsHaveScores
      ? await scoredStudents([exam.id, ...resits.map((r) => r.id)], year)
      : undefined,
    // Edited through the summary card, for every attempt at once.
    lockTopFields: !!exam.parent_id || resits.length > 0,
  });
}

export interface ExamEditorOptions {
  year: string;
  afterSave?: (() => void) | null;
  /** An existing exam; otherwise one that is being made. */
  isEdit?: boolean;
  hasScores?: boolean;
  /** The highest score entered per question id: a lower max is refused (decision 11). */
  highest?: Readonly<Record<string, number>>;
  /** This exam or one of its attempts has scores. */
  attemptsHaveScores?: boolean;
  /** The students with data for this exam or an attempt (`scoredStudents`). */
  scored?: ReadonlySet<string> | null;
  lockTopFields?: boolean;
  /** Creating an attempt of this original. */
  newAttemptOf?: Exam;
  /** A new test: back to step 1 with the exam as it is now. Its fields are there, not here. */
  terug?: (exam: Exam) => void;
}

export function showExamEditor(exam: Exam, opts: ExamEditorOptions): void {
  const {
    year: toetsYear,
    afterSave = null,
    isEdit = false,
    hasScores = false,
    highest = {},
    attemptsHaveScores = hasScores,
    scored,
    lockTopFields = false,
    newAttemptOf,
    terug,
  } = opts;
  const mode = exam.structureMode ?? 'roman';
  // "Alleen puntentotaal" (step 47): three steppers instead of the question table.
  const total = isTotalExam(exam);
  const stored = exam.questions as NumberedQuestion[];
  // The questions keep the numbers they have until the user changes the opgaven (M5.7b).
  const unnumbered = stored.some((q) => q.section == null || q.number == null);
  const questions = unnumbered && !total ? numbered(stored, mode) : stored;

  // A new test has no vak yet: the active one (as the Store saves it).
  const withVak: Exam = { ...exam, subject: exam.subject ?? Store.getActiveSubject() ?? undefined };
  // Several vakken (decision 188): chosen here, with attempts through the Verzamelkaart.
  const vakField = hasVakField(withVak);
  const outsideFamily = Store.getExamsSync(toetsYear, withVak.subject).filter(
    (e) => e.id !== exam.id && e.parent_id !== exam.id,
  );

  // An attempt's observaties are its original's (F-12): shown, not chosen.
  const obsLocked = !!exam.parent_id;
  const obsPaneel = observatiesPaneel(exam, withVak, !!terug);

  const stap = (n: number, naam: string) => (terug ? `${n} · ${naam}` : naam);
  const obsTab = (n: number) => stap(3, n ? `Observaties (${n})` : 'Observaties');
  const vragenTab = { id: 'vragen', label: stap(2, total ? 'Punten' : 'Vragen') };

  /** A panel per tab, in the order of the tabs. */
  const panels = {
    ...(terug
      ? {}
      : {
          gegevens: gegevensHtml(withVak, {
            family: lockTopFields,
            vakField,
            poging: !!newAttemptOf,
          }),
        }),
    vragen: total ? totalPointsHtml(exam, highest) : VRAGEN_HTML,
    observaties: obsPaneel.html,
  };
  /** Set once the window is there; the first tab is chosen before that. */
  let naarStap1 = () => {};

  openModal({
    ...toetsKop(exam, withVak, opts, outsideFamily),
    tabs: [
      { id: 'gegevens', label: terug ? '1 · Gegevens' : 'Gegevens en groepen' },
      vragenTab,
      { id: 'observaties', label: obsTab(0) },
    ],
    // A new test and a new attempt come from their own first step.
    activeTab: isEdit ? 'gegevens' : 'vragen',
    onTab: (id: string, d: Dialog) => {
      if (terug && id === 'gegevens') return naarStap1();
      d.el
        .querySelectorAll('.exam-edit-pane')
        .forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${id}`));
    },
    className: 'dlg--exam-edit',
    fixedHeight: true,
    key: 'exam-edit',
    bodyClass: 'exam-edit-body',
    footerHtml: `
      <span class="exam-edit-summary exam-edit-summary--regels"><span id="f-exam-summary"></span><span id="f-norm-regel"></span></span>
      <button class="btn btn--primary" id="f-esave">Opslaan</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>
    `,
    body: Object.entries(panels)
      .map(
        ([id, html]) =>
          `<div class="tab-pane exam-edit-pane" id="tab-${id}" role="tabpanel">${html}</div>`,
      )
      .join(''),
    onShow: (el: HTMLElement, d) => {
      if (isEdit) meldWijziging(exam, toetsYear, () => openExamModal(exam.id, afterSave));

      const summary = el.querySelector<HTMLElement>('#f-exam-summary')!;
      let vragen: VragenControls | null = null;
      const normRegelEl = el.querySelector<HTMLElement>('#f-norm-regel')!;
      const readQuestions = () =>
        total ? readTotalQuestions(el, questions) : (vragen?.read() ?? questions);
      const puntenNu = () => pointTotals(readQuestions()).normal;
      let taxonomie = taxonomieVan(exam);
      /** The questions and the norm in the footer (board 157). */
      const refreshSummary = () => {
        const opslag = taxonomie ? opgeslagen(taxonomie) : exam.taxonomie;
        summary.textContent = questionSummary(readQuestions(), total, opslag);
        normRegelEl.textContent = normRegel(velden?.norm() ?? normKeuze(exam), puntenNu());
      };
      const vragenGewijzigd = () => {
        velden?.puntenGewijzigd();
        refreshSummary();
      };
      /** Another taxonomie clears the levels, also of the attempts (M6 decision 69). */
      const magTaxonomie = async (nu: TaxonomieKeuze) => {
        const pogingen = isEdit ? Store.getResitsSync(exam.id, toetsYear) : [];
        const alle = [readQuestions(), ...pogingen.map((r) => r.questions)].flat();
        if (nu === taxonomie || !alle.some((q) => niveauVan(q, taxonomie))) return true;
        return wisNiveaus(taxonomie, pogingen.length > 0);
      };

      wireSpinners(el);
      // A new test has its fields in step 1.
      const velden = terug
        ? null
        : wireVelden(el, withVak, {
            year: toetsYear,
            others: outsideFamily,
            vakField,
            family: lockTopFields,
            scored,
            punten: puntenNu,
            magTaxonomie,
            onTaxonomie: (nu) => {
              taxonomie = nu;
              vragen?.zetTaxonomie(nu);
              refreshSummary();
            },
            onNorm: refreshSummary,
          });

      // Decision 11: a max or soort change of a question that may have scores asks once.
      const openedIds = new Set(stored.map((q) => q.id));
      let changeOk = false;
      const mayChange = async (q: NumberedQuestion): Promise<boolean> => {
        if (!hasScores || !openedIds.has(q.id) || changeOk) return true;
        changeOk = await confirmDialog(CHANGE_AFTER_SCORES, { okLabel: 'Doorgaan' });
        return changeOk;
      };

      onModalCleanup(sluitOnderwerpKiezer, d);
      // After `wireSpinners`: the steppers in the table are the table's own.
      if (!total)
        vragen = wireVragen(el, questions, {
          mode,
          taxonomie,
          hasScores,
          highest,
          mayChange,
          onderwerpen: onderwerpBron(d.el, withVak, toetsYear, {
            vakken: () => velden?.vakken() ?? examVakken(withVak),
            periode: () => (el.querySelector('.per-btn') ? chosenPeriode(el) : exam.periode),
          }),
          onChange: vragenGewijzigd,
        });
      refreshSummary();
      // A total exam: the steppers update the summary; no table to wire.
      const totalRow = el.querySelector<HTMLElement>('#f-total-points');
      for (const type of ['click', 'change', 'keyup'])
        totalRow?.addEventListener(type, vragenGewijzigd);

      const hasAttempts = isEdit && !exam.parent_id && Store.examHasResits(exam.id, toetsYear);
      const observaties = wireObservaties(el, obsPaneel, {
        scores: attemptsHaveScores,
        hasAttempts,
        onCount: (n) => {
          const tab = d.el.querySelector('[data-tab="observaties"]');
          if (tab) tab.textContent = obsTab(n);
        },
      });

      const opened = velden?.read();
      const openedRest = { questions: readQuestions(), obs: observaties.read() };
      /** The exam as a save writes it. A new test: step 1 made the rest. */
      const changed = (): Exam => {
        const rest = { questions: readQuestions(), obs: observaties.read() };
        if (!velden || !opened) return { ...exam, questions: rest.questions, obs_ids: rest.obs };
        const now: ExamForm = { ...velden.read(), ...rest };
        return editedExam(exam, { ...opened, ...openedRest }, now, {
          nieuw: !isEdit,
          family: lockTopFields,
          offered: obsPaneel.offered,
          scope: () => velden.scope(now.groepen),
        });
      };
      if (terug) naarStap1 = () => terug(changed());
      /** Says what is missing and shows where. */
      const missing = (text: string, tab: string, field: string) => {
        d.selectTab(tab);
        el.querySelector<HTMLElement>(field)?.focus();
        toast(text, 'error');
      };

      // One save per click; a refusal keeps the dialog open (review 1.0 M9).
      const saveBtn = el.querySelector<HTMLButtonElement>('#f-esave')!;
      saveBtn.addEventListener(
        'click',
        () =>
          void runSave(saveBtn, async () => {
            const vragenNu = readQuestions();
            if (!vragenNu.length)
              return missing(
                'Vul alle velden in en zorg voor minstens één vraag.',
                'vragen',
                '#f-addq',
              );
            const mist = velden?.missing(velden.read());
            if (mist) return missing(mist.text, 'gegevens', mist.field);
            // Decision 11: a changed maximum after scores asks first.
            if (
              total &&
              hasScores &&
              totalMaximaChanged(questions, vragenNu) &&
              !(await mayChange(questions[0]!))
            )
              return;
            const saved = await slaToetsOp(changed(), {
              year: toetsYear,
              exam,
              withVak,
              isEdit,
              hasAttempts,
              obsLocked,
              removedObs: observaties.removed,
            });
            if (!saved) return;
            d.close();
            toast('Toets opgeslagen.', 'success');
            if (afterSave) afterSave();
            else void renderToetsen();
          }),
      );

      // A new exam is unsaved as a whole; an existing one once its form changed.
      // Choosing questions for the bar is no change, so the table counts by what it would save.
      const state = () =>
        JSON.stringify([
          vragen?.read(),
          ...[...el.querySelectorAll<HTMLInputElement>('.q-punten .spin-val')].map((i) => i.value),
          ...[...el.querySelectorAll('.exam-gegevens, #f-total-points, #f-obs-group')].map((x) =>
            formSnapshot(x),
          ),
        ]);
      const initial = state();
      guardModalClose(() => !isEdit || state() !== initial);
    },
  });
}

export async function deleteExam(id: string): Promise<void> {
  const toetsYear: string =
    yearSelects().toetsenYear.getValue() || Store.getConfigSync().activeYear;
  if (Store.examHasResits(id, toetsYear)) {
    toast('Er zijn herkansingen gekoppeld aan deze toets. Verwijder die eerst.', 'error');
    return;
  }
  if (await Store.examHasScores(id, toetsYear)) {
    toast(
      'Er zijn scores ingevoerd voor deze toets, de toets kan dus niet worden verwijderd.',
      'error',
    );
    return;
  }
  // A PO says PO (review 22 n3).
  const what = isPo(Store.getExamsSync(toetsYear).find((e: Exam) => e.id === id)) ? 'PO' : 'Toets';
  if (!(await confirmDialog(`${what} verwijderen?`, { okLabel: 'Verwijderen', danger: true })))
    return;
  await Store.deleteExam(id, toetsYear);
  toast(`${what} verwijderd.`, 'info');
  void renderToetsen();
}
