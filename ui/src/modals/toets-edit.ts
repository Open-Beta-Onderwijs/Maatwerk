// SPDX-License-Identifier: AGPL-3.0-or-later

// Toets bewerken and the question step of a new test or attempt (design spec 4.11): the question
// table, the fields, the groepen and the observaties, with the totals in the footer. Toets
// bewerken has them in tabs (M5 decision 58), the question step below each other.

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
import { confirmDialog, type Dialog } from '../components/dialog';
import { esc } from '../utils/html';
import { yearSelects } from '../shell/year-selects';
import { toast } from '../shell/toast';
import { isTicked } from '../components/form';
import { newIn15 } from '../domain/exam-version';
import { attemptCode, questionSummary, resitObsIds } from '../domain/exam-info';
import { formatNTerm } from '../domain/format';
import { compareNames } from '../domain/ids';
import { isPo } from '../domain/po';
import { CHANGE_AFTER_SCORES } from '../domain/question-locks';
import { obsHasToetstype } from '../domain/rubric';
import { numbered, type NumberedQuestion } from '../domain/question-structure';
import { testBadgeHtml } from '../components/test-badge';
import type { Exam } from '../domain/types';
import { renderToetsen } from '../screens/toetsen';
import { Store } from '../store';
import { spinnerValue, wireSpinners } from '../utils/spinners';
import {
  chosenSoort,
  kindBoxFields,
  kindFields,
  LOCKED_TITLE,
  lockedObsBlock,
  showLockedWegingSe,
  stepperField,
  wireKindBoxes,
  wireSoortKeuze,
  chosenPeriode,
  periodeField,
  wirePeriode,
} from './exam-fields';
import { examSteps, openNewExamModal } from './toets-nieuw';
import { readTotalQuestions, totalMaximaChanged, totalPointsHtml } from './toets-edit-total';
import { VRAGEN_HTML, type VragenControls, wireVragen } from './toets-edit-vragen';
import { gegevensHtml } from './toets-edit-gegevens';
import { isTotalExam } from '../domain/total-exam';
import { examVakken, fitsExamVakken } from '../domain/vakken';
import {
  GROEPEN_MISSING,
  scoredStudents,
  scoredVakken,
  wireGroepen,
  type GroepenControls,
} from './exam-groepen';
import { renumberFor } from '../domain/renumber';
import { removeObsIndications } from './obs-removal';
import { vraagVoor15 } from './eindtermen/pagina';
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
  return testBadgeHtml(e, attemptCode(e));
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
  const stored = exam.questions as NumberedQuestion[];
  // An existing exam keeps the numbers it has until the user changes its opgaven (M5.7b).
  const unnumbered = !isEdit || stored.some((q) => q.section == null || q.number == null);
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
        ${isEdit ? '<p class="muted">Aangevinkte observaties kun je bij het invoeren van de scores per leerling geven.</p>' : '<span class="exam-section-label">Observaties bij deze toets</span>'}
        <div id="f-obs-group" class="exam-obs-chips">
          ${availableObs
            .map(
              (o) =>
                `<button type="button" class="tog-btn exam-obs-chip obs-sel-btn${obsBefore.includes(o.id) ? ' selected' : ''}" data-obs-id="${esc(o.id)}" aria-pressed="${obsBefore.includes(o.id)}"><span aria-hidden="true">${esc(o.icon)}</span>${esc(o.naam)}</button>`,
            )
            .join('')}
        </div>
      </div>`
      : isEdit
        ? '<p class="exam-edit-obs muted">Er zijn geen observaties voor deze schoolsoort, deze jaarlaag en dit vak.</p>'
        : '';
  const obsTab = (n: number) => (n ? `Observaties (${n})` : 'Observaties');

  const vragenHtml = total ? totalPointsHtml(exam, highest) : VRAGEN_HTML;
  const topRow = () => `
    <div class="form-row exam-edit-top">
      <div class="exam-edit-name u-mb-0 form-group">
        <label for="f-etitle2">Naam</label>
        <input id="f-etitle2" type="text" value="${esc(exam.title)}" />
      </div>
      ${kindBoxFields({ pta: 'f-epta-btn', diag: 'f-ediag-btn' }, { pta: isPta, diag: isDiag }, lockTopFields)}
      ${periodeField(exam.periode, lockTopFields, 'u-flex-none')}
      ${vakField ? vakFieldHtml(withVak, lockTopFields ? LOCKED_TITLE : null) : ''}
      ${stepperField('Weging', 'f-eweging2', { value: exam.weging ?? 1, step: 0.5, min: 0, max: 100 }, lockTopFields)}
      ${stepperField('Weging SE', 'f-eweging-se2', { value: exam.weging_se ?? exam.weging ?? 1, step: 0.5, min: 0, max: 100 }, lockTopFields)}
      ${stepperField('N-term', 'f-enterm2', { value: exam.n_term ?? 1, shown: formatNTerm(exam.n_term ?? 1), step: 0.1, min: 0, max: 3 })}
    </div>`;
  /** Toets bewerken: a panel per tab. */
  const panels = {
    vragen: vragenHtml,
    gegevens: isEdit ? gegevensHtml(withVak, { family: lockTopFields, vakField }) : '',
    observaties: obsSection,
  };

  openModal({
    ...heading,
    ...(isEdit
      ? {
          tabs: [
            { id: 'vragen', label: total ? 'Punten' : 'Vragen' },
            { id: 'gegevens', label: 'Gegevens en groepen' },
            { id: 'observaties', label: obsTab(0) },
          ],
          onTab: (id: string, d: Dialog) =>
            d.el
              .querySelectorAll('.exam-edit-pane')
              .forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${id}`)),
        }
      : {}),
    className: 'dlg--exam-edit',
    fixedHeight: true,
    key: 'exam-edit',
    bodyClass: 'exam-edit-body',
    footerHtml: `
      <span class="exam-edit-summary" id="f-exam-summary"></span>
      <button class="btn btn--primary" id="f-esave">Opslaan</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>
    `,
    body: isEdit
      ? Object.entries(panels)
          .map(
            ([id, html]) =>
              `<div class="tab-pane exam-edit-pane" id="tab-${id}" role="tabpanel">${html}</div>`,
          )
          .join('')
      : `${topRow()}${vragenHtml}${obsSection}`,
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
      let vragen: VragenControls | null = null;
      const refreshSummary = () => {
        summary.textContent = total
          ? questionSummary(readTotalQuestions(el, questions), true)
          : questionSummary(vragen?.read() ?? questions);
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
      const box = (id: string) => el.querySelector<HTMLElement>(id)!;
      const soortNow = () =>
        isEdit
          ? chosenSoort(el)
          : { pta: isTicked(box('#f-epta-btn')), diag: isTicked(box('#f-ediag-btn')) };
      const wegingEl = el.querySelector<HTMLElement>('#f-eweging2')!;
      const wegingSeEl = el.querySelector<HTMLElement>('#f-eweging-se2')!;
      const diagNote = (diag: boolean) => {
        const note = el.querySelector<HTMLElement>('#f-diag-note');
        if (note) note.hidden = !diag;
      };
      if (lockTopFields) {
        showLockedWegingSe(wegingSeEl, isPta);
        diagNote(isDiag);
      } else {
        const wegingen = { weging: wegingEl, wegingSe: wegingSeEl, onChange: diagNote };
        if (isEdit) wireSoortKeuze(el, wegingen);
        else wireKindBoxes({ pta: box('#f-epta-btn'), diag: box('#f-ediag-btn'), ...wegingen });
        wirePeriode(el);
      }

      // Decision 11: a max or soort change of a question that may have scores asks once.
      const openedIds = new Set(stored.map((q) => q.id));
      let changeOk = false;
      const mayChange = async (q: NumberedQuestion): Promise<boolean> => {
        if (!hasScores || !openedIds.has(q.id) || changeOk) return true;
        changeOk = await confirmDialog(CHANGE_AFTER_SCORES, { okLabel: 'Doorgaan' });
        return changeOk;
      };

      // After `wireSpinners`: the steppers in the table are the table's own.
      if (!total)
        vragen = wireVragen(el, questions, {
          mode,
          hasScores,
          highest,
          mayChange,
          onChange: refreshSummary,
        });
      refreshSummary();
      // A total exam: the steppers update the summary; no table to wire.
      const totalRow = el.querySelector<HTMLElement>('#f-total-points');
      for (const type of ['click', 'change', 'keyup'])
        totalRow?.addEventListener(type, refreshSummary);

      const chosenObs = () =>
        [...el.querySelectorAll<HTMLElement>('.obs-sel-btn.selected')].map(
          (b) => b.dataset.obsId ?? '',
        );
      const countObs = () => {
        const tab = d.el.querySelector('[data-tab="observaties"]');
        if (tab) tab.textContent = obsTab(obsLocked ? obsBefore.length : chosenObs().length);
      };
      if (isEdit) countObs();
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
          if (isEdit) countObs();
        }),
      );

      /** The form as it is now. */
      const readForm = () => {
        const { pta, diag } = soortNow();
        return {
          title: el.querySelector<HTMLInputElement>('#f-etitle2')!.value.trim(),
          n_term: spinnerValue(el.querySelector<HTMLElement>('#f-enterm2')),
          soort: kindFields(diag, pta, spinnerValue(wegingEl)),
          weging_se: spinnerValue(wegingSeEl),
          periode: chosenPeriode(el),
          obs: chosenObs(),
          vakken: vakControls?.read(),
          groepen: groepen?.read(),
          questions: vragen?.read() ?? readTotalQuestions(el, questions),
        };
      };
      type Form = ReturnType<typeof readForm>;
      const opened = readForm();
      /**
       * The exam with what the user changed. An existing one keeps the rest as it is in the file,
       * also a field that is missing or written in another way (M5.7). For the locked fields of a
       * family that is a must: the core refuses an attempt that differs (review 41 M1).
       */
      const changed = (now: Form): Exam => {
        const differs = (...keys: (keyof Form)[]) =>
          !isEdit || keys.some((k) => JSON.stringify(now[k]) !== JSON.stringify(opened[k]));
        const offered = new Set(availableObs.map((o) => o.id));
        const obs_ids = obsLocked
          ? obsBefore
          : [
              // Not on offer here (another jaarlaag since): not the teacher's choice to drop (T33).
              ...obsBefore.filter((id) => !offered.has(id) || now.obs.includes(id)),
              ...now.obs.filter((id) => !obsBefore.includes(id)),
            ];
        return {
          ...exam,
          ...(isEdit ? {} : { structureMode: mode }),
          ...(differs('title') ? { title: now.title } : {}),
          ...(differs('n_term') ? { n_term: now.n_term } : {}),
          ...(differs('questions') ? { questions: now.questions } : {}),
          ...(differs('obs') ? { obs_ids } : {}),
          ...(lockTopFields
            ? {}
            : {
                ...(differs('soort') ? now.soort : {}),
                ...(differs('weging_se') ? { weging_se: now.weging_se } : {}),
                ...(differs('periode') ? { periode: now.periode } : {}),
                ...(differs('vakken', 'groepen')
                  ? { ...vakControls?.change(), ...groepenChange(now.groepen) }
                  : {}),
              }),
        };
      };
      /** Says what is missing and shows where. */
      const missing = (text: string, tab: string, field: string) => {
        if (isEdit) d.selectTab(tab);
        el.querySelector<HTMLElement>(field)?.focus();
        toast(text, 'error');
      };

      // One save per click; a refusal keeps the dialog open (review 1.0 M9).
      const saveBtn = el.querySelector<HTMLButtonElement>('#f-esave')!;
      saveBtn.addEventListener(
        'click',
        () =>
          void runSave(saveBtn, async () => {
            const now = readForm();
            const incomplete = 'Vul alle velden in en zorg voor minstens één vraag.';
            if (!now.questions.length) return missing(incomplete, 'vragen', '#f-addq');
            if (!now.title || isNaN(now.n_term))
              return missing(incomplete, 'gegevens', now.title ? '#f-enterm2 input' : '#f-etitle2');
            if (vakControls && !now.vakken?.length)
              return missing(VAK_MISSING, 'gegevens', '.vak-btn:enabled');
            if (groepen && !lockTopFields && !groepen.ok())
              return missing(GROEPEN_MISSING, 'gegevens', '.groepen-list input:enabled');
            // Decision 11: a changed maximum after scores asks first.
            if (
              total &&
              hasScores &&
              totalMaximaChanged(questions, now.questions) &&
              !(await mayChange(questions[0]!))
            )
              return;
            const original = changed(now);
            const obs_ids = original.obs_ids ?? [];
            // Decision 188: linked observaties get the test's missing vakken, after asking;
            // written once the exam is saved (review 1.0 m10).
            const widenObs = obsLocked
              ? null
              : await askMissingVakken({ ...withVak, ...original }, obs_ids);
            if (!obsLocked && !widenObs) return;
            const resits: Exam[] = hasAttempts ? Store.getResitsSync(exam.id, toetsYear) : [];
            const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
            // Without a change the file stays as it is; an attempt that a failed save left behind
            // still gets the observaties of its original.
            const write =
              !isEdit ||
              !same(original, exam) ||
              resits.some((r) => !same(resitObsIds(r.obs_ids ?? [], obs_ids), r.obs_ids ?? []));
            // The first save that 1.3 cannot read makes it read-only for the school (M5 decision 107).
            const nieuw = write ? newIn15(original) : null;
            if (nieuw && !(await vraagVoor15(`Deze toets heeft ${nieuw}.`))) return;
            if (write && resits.length) {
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
            } else if (write) {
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

      // A new exam (step 2) is unsaved as a whole; an existing one once its form changed.
      // Choosing questions for the bar is no change, so the table counts by what it would save.
      const state = () =>
        JSON.stringify([
          vragen?.read(),
          ...[...el.querySelectorAll<HTMLInputElement>('.q-punten .spin-val')].map((i) => i.value),
          ...[
            ...el.querySelectorAll('.exam-edit-top, .exam-gegevens, #f-total-points, #f-obs-group'),
          ].map(formSnapshot),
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
