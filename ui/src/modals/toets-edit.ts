// SPDX-License-Identifier: AGPL-3.0-or-later

// Toets bewerken and the question step of a new test or attempt (design spec
// 4.11): one top row, the question table with a sticky heading, the observaties
// and the totals in the footer.

import { changedByName } from '../sync';
import {
  closeModal,
  formSnapshot,
  guardModalClose,
  onModalSync,
  openModal,
  showReloadNotice,
} from '../shell/modals';
import { runSave } from '../components/button';
import { confirmDialog } from '../components/dialog';
import { esc } from '../utils/html';
import { yearSelects } from '../shell/year-selects';
import { toast } from '../shell/toast';
import { isTicked } from '../components/form';
import { attemptCode, questionSummary, resitObsIds } from '../domain/exam-info';
import { formatNTerm } from '../domain/format';
import { compareNames, nextQuestionId } from '../domain/ids';
import { isPo } from '../domain/po';
import { CHANGE_AFTER_SCORES } from '../domain/question-locks';
import { obsHasToetstype } from '../domain/rubric';
import {
  cascadeStructure,
  extractBoundaries,
  type NumberedQuestion,
  questionLabels,
} from '../domain/question-structure';
import { testBadgeClass } from '../domain/test-type';
import type { Exam, QuestionKind, Rtti } from '../domain/types';
import { renderToetsen } from '../screens/toetsen';
import { Store } from '../store';
import { spinnerValue, wireSpinners } from '../utils/spinners';
import {
  kindBoxFields,
  kindFields,
  LOCKED_TITLE,
  lockedObsBlock,
  segmented,
  showLockedWegingSe,
  stepperField,
  wireKindBoxes,
  wirePeriode,
} from './exam-fields';
import { examSteps, openNewExamModal } from './toets-nieuw';
import { readTotalQuestions, totalMaximaChanged, totalPointsHtml } from './toets-edit-total';
import { questionRow } from './toets-edit-row';
import { isTotalExam } from '../domain/total-exam';
import { examVakken, fitsExamVakken } from '../domain/vakken';
import {
  GROEPEN_FIELD,
  GROEPEN_MISSING,
  scoredStudents,
  scoredVakken,
  wireGroepen,
  type GroepenControls,
} from './exam-groepen';
import { renumberFor } from '../domain/renumber';
import { removeObsIndications } from './obs-removal';
import { askMissingVakken } from './obs-vakken';
import {
  hasVakField,
  VAK_MISSING,
  type VakControls,
  vakFieldHtml,
  wireVakField,
} from './vak-field';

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
  /** An existing exam; otherwise the last step of creating one. */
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
}

function badgeHtml(e: Exam): string {
  return `<span class="${testBadgeClass(e)}">${esc(attemptCode(e))}</span>`;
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
  } = opts;
  const mode = exam.structureMode ?? 'roman';
  // "Alleen puntentotaal" (step 47): three steppers instead of the question table.
  const total = isTotalExam(exam);
  const questions = exam.questions as NumberedQuestion[];
  // Ids the exam had when the editor opened: a colleague may enter scores for them meanwhile,
  // so a deleted id is never handed out again (review 10 m4).
  const openedIds = questions.map((q) => ({ id: q.id }));
  const boundaries = extractBoundaries(questions, mode);
  cascadeStructure(questions, boundaries, mode);

  // A new test has no vak yet: the active one (as the Store saves it).
  const withVak: Exam = { ...exam, subject: exam.subject ?? Store.getActiveSubject() ?? undefined };
  // Several vakken (decision 188): chosen here, with attempts through the Verzamelkaart.
  const vakField = hasVakField(withVak);
  const outsideFamily = Store.getExamsSync(toetsYear, withVak.subject).filter(
    (e) => e.id !== exam.id && e.parent_id !== exam.id,
  );

  // An attempt's observaties are its original's (F-12): shown, not chosen.
  const obsLocked = !!exam.parent_id;
  const obsBefore = [...(exam.obs_ids ?? [])];
  const allObs: Observatie[] = Store.getObservatiesSync();
  const availableObs = obsLocked
    ? []
    : allObs
        .filter((o) => {
          // Tests offer only observaties of toetstype Toets (F-23, decision 23).
          if (!obsHasToetstype(o, 'toets')) return false;
          if (!(o.jaarlagen ?? []).map(String).includes(String(exam.jaarlaag))) return false;
          // One of the test's vakken (decision 188); a linked one stays listed.
          if (!obsBefore.includes(o.id) && !fitsExamVakken(obsSubjects(o), withVak)) return false;
          const obsSS = o.schoolsoort ?? [];
          if (obsSS.length === 0) return true;
          return (exam.schoolsoort ?? []).some((ss) => obsSS.includes(ss));
        })
        .sort((a, b) => compareNames(a.naam, b.naam));

  const context = `Jaarlaag ${exam.jaarlaag} · ${(exam.schoolsoort ?? []).join(' / ') || '—'} · ${toetsYear}`;
  const isPta = exam.type === 'pta';
  const isDiag = !!exam.diagnostic;
  const weging = exam.weging ?? 1;
  const wegingSe = exam.weging_se ?? exam.weging ?? 1;

  const heading = isEdit
    ? {
        title: exam.title,
        leadHtml: exam.volgnummer ? badgeHtml(exam) : '',
        subtitle: `Toets bewerken · ${context}`,
      }
    : newAttemptOf
      ? {
          title: 'Nieuwe poging',
          subtitleHtml: `van ${badgeHtml(newAttemptOf)} ${esc(newAttemptOf.title)}`,
        }
      : { title: 'Nieuwe toets', subtitle: context, ...examSteps('vragen') };

  const obsSection = obsLocked
    ? lockedObsBlock(exam.obs_ids)
    : availableObs.length > 0
      ? `
      <div class="exam-edit-obs">
        <span class="exam-section-label">Observaties bij deze toets</span>
        <div id="f-obs-group" class="exam-obs-chips">
          ${availableObs
            .map(
              (o) =>
                `<button type="button" class="tog-btn exam-obs-chip obs-sel-btn${obsBefore.includes(o.id) ? ' selected' : ''}" data-obs-id="${esc(o.id)}" aria-pressed="${obsBefore.includes(o.id)}"><span aria-hidden="true">${esc(o.icon)}</span>${esc(o.naam)}</button>`,
            )
            .join('')}
        </div>
      </div>`
      : '';

  openModal({
    ...heading,
    className: 'dlg--exam-edit',
    fixedHeight: true,
    key: 'exam-edit',
    bodyClass: 'exam-edit-body',
    footerHtml: `
      <span class="exam-edit-summary" id="f-exam-summary"></span>
      <button class="btn btn--primary" id="f-esave">Opslaan</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>
    `,
    body: `
    <div class="form-row exam-edit-top">
      <div class="exam-edit-name u-mb-0 form-group">
        <label for="f-etitle2">Naam</label>
        <input id="f-etitle2" type="text" value="${esc(exam.title)}" />
      </div>
      ${kindBoxFields({ pta: 'f-epta-btn', diag: 'f-ediag-btn' }, { pta: isPta, diag: isDiag }, lockTopFields)}
      <div class="u-flex-none u-mb-0 form-group">
        <label>Periode</label>
        ${segmented('per-btn', 'per', [1, 2, 3, 4, 5], exam.periode, lockTopFields)}
      </div>
      ${vakField ? vakFieldHtml(withVak, lockTopFields ? LOCKED_TITLE : null) : ''}
      ${stepperField('Weging', 'f-eweging2', { value: weging, step: 0.5, min: 0, max: 100 }, lockTopFields)}
      ${stepperField('Weging SE', 'f-eweging-se2', { value: wegingSe, step: 0.5, min: 0, max: 100 }, lockTopFields)}
      ${stepperField('N-term', 'f-enterm2', { value: exam.n_term ?? 1, shown: formatNTerm(exam.n_term ?? 1), step: 0.1, min: 0, max: 3 })}
    </div>
    ${isEdit ? GROEPEN_FIELD : ''}
    ${
      total
        ? totalPointsHtml(exam, highest)
        : `<div class="questions-scroll">
      <table class="questions-table">
        <thead><tr>
          <th>Opgave</th>
          <th>Vr.</th>
          <th>Max punten</th>
          <th>B / D</th>
          <th>RTTI</th>
          <th aria-label="Verwijderen"></th>
        </tr></thead>
        <tbody id="f-qbody"></tbody>
      </table>
      <button type="button" class="btn btn--secondary exam-add-q" id="f-addq">+ Vraag toevoegen</button>
    </div>`
    }
    ${obsSection}
    `,
    onShow: (el: HTMLElement, d) => {
      // Someone else changed or removed this exam while it is being edited
      // (saving would be refused anyway, so reload with their version).
      if (isEdit) {
        onModalSync('exam', async (ev) => {
          if (ev.id !== exam.id || ev.year !== toetsYear) return;
          const who = await changedByName(ev);
          if (!ev.after) {
            showReloadNotice(`Deze toets is verwijderd door een collega.`, () => {
              closeModal();
              void renderToetsen();
            });
          } else {
            showReloadNotice(
              `Deze toets is gewijzigd door ${who}. Het venster wordt opnieuw geladen.`,
              () => openExamModal(exam.id, afterSave),
            );
          }
        });
      }

      const summary = el.querySelector<HTMLElement>('#f-exam-summary')!;
      const refreshSummary = () => {
        summary.textContent = total
          ? questionSummary(readTotalQuestions(el, questions), true)
          : questionSummary(questions);
      };

      wireSpinners(el);
      const vakControls: VakControls | null =
        vakField && !lockTopFields
          ? wireVakField(el, withVak, {
              others: outsideFamily,
              groups: Store.getGroupsSync(toetsYear),
              ...(isEdit
                ? {
                    groepen: () => groepen?.read(),
                    fixed: scoredVakken(withVak, toetsYear, scored),
                    onChange: () => groepen?.refresh(),
                  }
                : {}),
            })
          : null;
      const vakkenNow = () => vakControls?.read() ?? examVakken(withVak);
      const groepen: GroepenControls | null = isEdit
        ? wireGroepen(el, withVak, {
            year: toetsYear,
            others: outsideFamily,
            scope: () => {
              const vakken = vakkenNow();
              return vakControls && !vakken.length ? null : { vakken };
            },
            scored,
            locked: lockTopFields ? LOCKED_TITLE : null,
            next: el.querySelector<HTMLButtonElement>('#f-esave'),
            onChange: () => vakControls?.update(),
          })
        : null;
      /** The chosen groups, and the number they give an exam without a Vak field. */
      const groepenChange = (ids: string[] | undefined): Partial<Exam> => {
        if (!ids || vakControls) return {};
        const change = { vakken: examVakken(withVak), groepen: ids };
        const { volgnummer } = renumberFor(
          withVak,
          change,
          outsideFamily,
          Store.getGroupsSync(toetsYear),
        );
        return { groepen: ids, volgnummer };
      };
      const ptaBtn = el.querySelector<HTMLElement>('#f-epta-btn')!;
      const diagBtn = el.querySelector<HTMLElement>('#f-ediag-btn')!;
      const wegingEl = el.querySelector<HTMLElement>('#f-eweging2')!;
      const wegingSeEl = el.querySelector<HTMLElement>('#f-eweging-se2')!;
      if (lockTopFields) {
        showLockedWegingSe(wegingSeEl, isPta);
      } else {
        wireKindBoxes({ pta: ptaBtn, diag: diagBtn, weging: wegingEl, wegingSe: wegingSeEl });
        wirePeriode(el);
      }

      // A total exam: the steppers update the summary; no table to wire.
      const tbody = el.querySelector<HTMLElement>('#f-qbody');
      const totalRow = el.querySelector<HTMLElement>('#f-total-points');
      for (const type of ['click', 'change', 'keyup'])
        totalRow?.addEventListener(type, refreshSummary);

      function renderQRows() {
        if (!tbody) {
          refreshSummary();
          return;
        }
        cascadeStructure(questions, boundaries, mode);
        const labels = questionLabels(questions, mode);
        tbody.innerHTML = questions
          .map((q, i) => questionRow(q, i, mode, labels[i]!, hasScores, highest))
          .join('');
        refreshSummary();
      }

      const select = (btn: Element, cls: string) =>
        btn
          .closest('.btn-toggle-group')
          ?.querySelectorAll(cls)
          .forEach((b) => b.classList.toggle('selected', b === btn));

      // Decision 11: a max or soort change of a question that may have scores asks once.
      const openedSet = new Set(openedIds.map((q) => q.id));
      let changeOk = false;
      const mayChange = async (q: NumberedQuestion): Promise<boolean> => {
        if (!hasScores || !openedSet.has(q.id) || changeOk) return true;
        changeOk = await confirmDialog(CHANGE_AFTER_SCORES, { okLabel: 'Doorgaan' });
        return changeOk;
      };

      tbody?.addEventListener('click', async (e) => {
        const target = e.target as HTMLElement;
        const btn = target.closest<HTMLElement>('.sec-btn, .pts-btn, .rtti-btn, .qi-del');
        if (!btn || (btn as HTMLButtonElement).disabled) return;
        const i = Number(btn.dataset.qi);
        const q = questions[i];
        if (!q) return;
        if (btn.matches('.sec-btn')) {
          if (i === 0) return;
          boundaries[i] = Number(btn.dataset.sec);
          renderQRows();
        } else if (btn.matches('.pts-btn')) {
          if (q.max_points === Number(btn.dataset.pts) || !(await mayChange(q))) return;
          q.max_points = Number(btn.dataset.pts);
          select(btn, '.pts-btn');
          refreshSummary();
        } else if (btn.matches('.rtti-btn')) {
          q.rtti = btn.dataset.rtti as Rtti;
          select(btn, '.rtti-btn');
          refreshSummary();
        } else {
          questions.splice(i, 1);
          boundaries.splice(i, 1);
          if (boundaries.length > 0) boundaries[0] = 1;
          renderQRows();
        }
      });

      tbody?.addEventListener('change', async (e) => {
        const target = e.target as HTMLSelectElement;
        const q = questions[Number(target.dataset.qi)];
        if (target.matches('.kind-sel') && q) {
          if (!(await mayChange(q))) {
            target.value = q.kind ?? 'normal';
            return;
          }
          q.kind = target.value as QuestionKind;
          refreshSummary();
        }
      });

      const deselectedObs = new Set<string>();
      const hasAttempts = isEdit && !exam.parent_id && Store.examHasResits(exam.id, toetsYear);
      el.querySelectorAll<HTMLElement>('.obs-sel-btn').forEach((btn) =>
        btn.addEventListener('click', async () => {
          const obsId = btn.dataset.obsId ?? '';
          if (attemptsHaveScores) {
            if (btn.classList.contains('selected')) {
              const where = hasAttempts ? 'deze toets en al zijn pogingen' : 'deze toets';
              const ok = await confirmDialog(
                `Weet je zeker dat je deze observatie wilt verwijderen uit de toets? Alle geregistreerde indicaties van deze observatie voor ${where} worden verwijderd.`,
                { okLabel: 'Verwijderen', danger: true },
              );
              if (!ok) return;
              deselectedObs.add(obsId);
            } else {
              const ok = await confirmDialog(
                'Er zijn al scores ingevoerd voor deze toets. Een toegevoegde observatie kan achteraf niet meer worden verwijderd. Wil je doorgaan?',
                { okLabel: 'Doorgaan' },
              );
              if (!ok) return;
              deselectedObs.delete(obsId);
            }
          }
          const on = btn.classList.toggle('selected');
          btn.setAttribute('aria-pressed', String(on));
        }),
      );

      el.querySelector('#f-addq')?.addEventListener('click', async () => {
        if (
          hasScores &&
          !(await confirmDialog(
            'Er zijn al scores ingevoerd voor deze toets. Een toegevoegde vraag kan achteraf niet meer worden verwijderd. Wil je doorgaan?',
            { okLabel: 'Doorgaan' },
          ))
        )
          return;
        const last = questions[questions.length - 1];
        questions.push({
          id: nextQuestionId([...questions, ...openedIds]),
          section: last?.section ?? 'I',
          number: Number(last?.number ?? 0) + 1,
          max_points: last?.max_points ?? 2,
          rtti: 'T1',
        });
        boundaries.push(null);
        renderQRows();
      });

      // One save per click; a refusal keeps the dialog open (review 1.0 M9).
      const saveBtn = el.querySelector<HTMLButtonElement>('#f-esave')!;
      saveBtn.addEventListener(
        'click',
        () =>
          void runSave(saveBtn, async () => {
            if (total) {
              const next = readTotalQuestions(el, questions);
              // Decision 11: a changed maximum after scores asks first.
              if (
                hasScores &&
                totalMaximaChanged(questions, next) &&
                !(await mayChange(questions[0]!))
              )
                return;
              questions.splice(0, questions.length, ...next);
            }
            cascadeStructure(questions, boundaries, mode);
            const title = el.querySelector<HTMLInputElement>('#f-etitle2')!.value.trim();
            const nterm = spinnerValue(el.querySelector<HTMLElement>('#f-enterm2'));
            if (!title || isNaN(nterm) || questions.length === 0) {
              toast('Vul alle velden in en zorg voor minstens één vraag.', 'error');
              return;
            }
            // Locked top fields stay exactly as the exam has them (`...exam` below): rebuilt from
            // defaults they could differ from the original's (no `weging_se` in older exams) and the
            // core's family rule refuses that (review 41 M1).
            const top = lockTopFields
              ? {}
              : {
                  ...kindFields(isTicked(diagBtn), isTicked(ptaBtn), spinnerValue(wegingEl)),
                  weging_se: spinnerValue(wegingSeEl),
                  periode: el.querySelector<HTMLElement>('.per-btn.selected')?.dataset.per || null,
                };
            const offered = new Set(availableObs.map((o) => o.id));
            const obs_ids = obsLocked
              ? obsBefore
              : [
                  ...[...el.querySelectorAll<HTMLElement>('.obs-sel-btn.selected')].map(
                    (b) => b.dataset.obsId ?? '',
                  ),
                  // Not on offer here (another jaarlaag since): not the teacher's choice to drop (T33).
                  ...obsBefore.filter((id) => !offered.has(id)),
                ];
            let original: Exam = {
              ...exam,
              title,
              n_term: nterm,
              structureMode: mode,
              obs_ids,
              ...top,
            };
            if (vakControls) {
              if (!vakControls.read().length) {
                toast(VAK_MISSING, 'error');
                return;
              }
              original = { ...original, ...vakControls.change() };
            }
            if (groepen && !lockTopFields) {
              if (!groepen.ok()) {
                toast(GROEPEN_MISSING, 'error');
                return;
              }
              original = { ...original, ...groepenChange(groepen.read()) };
            }
            // Decision 188: linked observaties get the test's missing vakken, after asking;
            // written once the exam is saved (review 1.0 m10).
            const widenObs = obsLocked
              ? null
              : await askMissingVakken({ ...withVak, ...original }, obs_ids);
            if (!obsLocked && !widenObs) return;
            const resits: Exam[] = hasAttempts ? Store.getResitsSync(exam.id, toetsYear) : [];
            if (resits.length) {
              // With attempts the family is saved at once (decision 5): the core checks every
              // attempt keeps the original's observaties, then saves the attempts and the original
              // last (resitObsIds can be repeated after a failure halfway).
              await Store.saveExamFamily(
                [
                  ...resits.map((r) => ({
                    ...r,
                    obs_ids: resitObsIds(r.obs_ids ?? [], obs_ids),
                    obs_from_parent: true,
                  })),
                  original,
                ],
                toetsYear,
              );
            } else {
              await Store.upsertExam(original, toetsYear);
            }
            await widenObs?.();
            // Last: it cannot be undone, and a refused save above must not have cost any indication
            // (review 20 M2). Only what the exam had: ticked on and off again changes nothing (m1).
            // The exam is saved: from here on a failure is reported and the dialog closes.
            await removeObsIndications(
              [...deselectedObs].filter((id) => obsBefore.includes(id)),
              [exam, ...resits].map((e) => e.id),
              toetsYear,
            );
            d.close();
            toast('Toets opgeslagen.', 'success');
            if (afterSave) afterSave();
            else void renderToetsen();
          }),
      );
      renderQRows();

      // A new exam (step 2) is unsaved as a whole; an existing one once its form changed.
      const initialForm = formSnapshot(el);
      guardModalClose(() => !isEdit || formSnapshot(el) !== initialForm);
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
