// SPDX-License-Identifier: AGPL-3.0-or-later

// Toets bewerken, a new attempt, and steps 2 and 3 of a new test (design spec 4.11): the fields
// with the groepen, the question table, and the observaties in tabs (M5 decisions 58 and 137), with the totals
// in the footer. A new test has its fields in step 1 (toets-nieuw.ts).

import { changedByName } from '../sync';
import {
  closeModal,
  formSnapshot,
  guardModalClose,
  onModalCleanup,
  onModalSync,
  openModal,
  showReloadNotice,
} from '../shell/modals';
import { runSave } from '../components/button';
import { confirmDialog, type Dialog } from '../components/dialog';
import { esc } from '../utils/html';
import { yearSelects } from '../shell/year-selects';
import { toast } from '../shell/toast';
import { editedExam, type ExamForm } from '../domain/exam-edit';
import { newIn15 } from '../domain/exam-version';
import { attemptCode, questionSummary, resitObsIds } from '../domain/exam-info';
import { compareNames, nextVolgnummer } from '../domain/ids';
import { isPo } from '../domain/po';
import { CHANGE_AFTER_SCORES } from '../domain/question-locks';
import { obsHasToetstype } from '../domain/rubric';
import { numbered, type NumberedQuestion } from '../domain/question-structure';
import { testBadgeHtml } from '../components/test-badge';
import type { Exam } from '../domain/types';
import { renderToetsen } from '../screens/toetsen';
import { Store } from '../store';
import { laadOnderwerpen, type OnderwerpStand } from '../store/onderwerpen';
import { spinnerValue, wireSpinners } from '../utils/spinners';
import {
  chosenSoort,
  kindFields,
  LOCKED_TITLE,
  lockedObsBlock,
  showLockedWegingSe,
  wireSoortKeuze,
  chosenPeriode,
  wirePeriode,
} from './exam-fields';
import { sluitOnderwerpKiezer } from './onderwerp-kiezer';
import { openNewExamModal } from './toets-nieuw';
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
import { hasVakField, VAK_MISSING, type VakControls, wireVakField } from './vak-field';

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
  const obsBefore = [...(exam.obs_ids ?? [])];
  const allObs: Observatie[] = Store.getObservatiesSync();
  const availableObs = obsLocked
    ? []
    : allObs
        .filter((o) => {
          // Tests offer only observaties of toetstype Toets (F-23, decision 23).
          if (!obsHasToetstype(o, 'toets')) return false;
          if (!(o.jaarlagen ?? []).map(String).includes(String(exam.jaarlaag))) return false;
          // One of the test's vakken (decision 188); a linked one stays listed, but not the choice
          // of a new test that went back to step 1 for another vak.
          if ((terug || !obsBefore.includes(o.id)) && !fitsExamVakken(obsSubjects(o), withVak))
            return false;
          const obsSS = o.schoolsoort ?? [];
          if (obsSS.length === 0) return true;
          return (exam.schoolsoort ?? []).some((ss) => obsSS.includes(ss));
        })
        .sort((a, b) => compareNames(a.naam, b.naam));

  const context = `Jaarlaag ${exam.jaarlaag} · ${(exam.schoolsoort ?? []).join(' / ') || '—'} · ${toetsYear}`;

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
      : {
          title: exam.title,
          // The number that it gets at the save.
          leadHtml: badgeHtml({ ...withVak, volgnummer: nextVolgnummer(outsideFamily, withVak) }),
          subtitle: `Nieuwe toets · ${context}`,
        };

  const obsSection = obsLocked
    ? lockedObsBlock(exam.obs_ids)
    : availableObs.length > 0
      ? `
      <div class="exam-edit-obs">
        <p class="muted">Aangevinkte observaties kun je bij het invoeren van de scores per leerling geven.${terug ? ' Deze stap kun je overslaan: observaties toevoegen kan later ook.' : ''}</p>
        <div id="f-obs-group" class="exam-obs-chips">
          ${availableObs
            .map(
              (o) =>
                `<button type="button" class="tog-btn exam-obs-chip obs-sel-btn${obsBefore.includes(o.id) ? ' selected' : ''}" data-obs-id="${esc(o.id)}" aria-pressed="${obsBefore.includes(o.id)}"><span aria-hidden="true">${esc(o.icon)}</span>${esc(o.naam)}</button>`,
            )
            .join('')}
        </div>
      </div>`
      : '<p class="exam-edit-obs muted">Er zijn geen observaties voor deze schoolsoort, deze jaarlaag en dit vak.</p>';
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
    observaties: obsSection,
  };
  /** Set once the window is there; the first tab is chosen before that. */
  let naarStap1 = () => {};

  openModal({
    ...heading,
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
      <span class="exam-edit-summary" id="f-exam-summary"></span>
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
        vakField && !lockTopFields && !terug
          ? wireVakField(el, withVak, {
              others: outsideFamily,
              groups: Store.getGroupsSync(toetsYear),
              groepen: () => groepen?.read(),
              fixed: scoredVakken(withVak, toetsYear, scored),
              onChange: () => groepen?.refresh(),
            })
          : null;
      const vakkenNow = () => vakControls?.read() ?? examVakken(withVak);
      const groepen: GroepenControls | null = terug
        ? null
        : wireGroepen(el, withVak, {
            year: toetsYear,
            others: outsideFamily,
            scope: () => {
              const vakken = vakkenNow();
              return vakControls && !vakken.length ? null : { vakken };
            },
            scored,
            locked: lockTopFields ? LOCKED_TITLE : null,
            onChange: () => vakControls?.update(),
          });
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
      const wegingEl = el.querySelector<HTMLElement>('#f-eweging2');
      const wegingSeEl = el.querySelector<HTMLElement>('#f-eweging-se2');
      if (wegingEl && wegingSeEl) {
        const diagNote = (diag: boolean) => {
          el.querySelector<HTMLElement>('#f-diag-note')!.hidden = !diag;
        };
        if (lockTopFields) {
          showLockedWegingSe(wegingSeEl, exam.type === 'pta');
          diagNote(!!exam.diagnostic);
        } else {
          wireSoortKeuze(el, { weging: wegingEl, wegingSe: wegingSeEl, onChange: diagNote });
          wirePeriode(el);
        }
      }

      // Decision 11: a max or soort change of a question that may have scores asks once.
      const openedIds = new Set(stored.map((q) => q.id));
      let changeOk = false;
      const mayChange = async (q: NumberedQuestion): Promise<boolean> => {
        if (!hasScores || !openedIds.has(q.id) || changeOk) return true;
        changeOk = await confirmDialog(CHANGE_AFTER_SCORES, { okLabel: 'Doorgaan' });
        return changeOk;
      };

      /** The lists for the onderwerpen, of the vakken that are chosen. */
      let lijsten: { key: string; stand: Promise<OnderwerpStand> } | null = null;
      onModalCleanup(sluitOnderwerpKiezer, d);
      // After `wireSpinners`: the steppers in the table are the table's own.
      if (!total)
        vragen = wireVragen(el, questions, {
          mode,
          hasScores,
          highest,
          mayChange,
          onderwerpen: {
            in: d.el,
            jaarlagen: [String(exam.jaarlaag ?? '')],
            periode: () => {
              const nu = el.querySelector('.per-btn') ? chosenPeriode(el) : exam.periode;
              return nu ? Number(nu) : null;
            },
            laad: (ids) => {
              const vakken = vakkenNow();
              const key = JSON.stringify(vakken);
              if (lijsten?.key !== key) {
                const stand = laadOnderwerpen(
                  {
                    sectie: withVak.subject ?? '',
                    vakken,
                    schoolsoorten: exam.schoolsoort ?? [],
                    jaarlagen: [String(exam.jaarlaag ?? '')],
                    schooljaar: toetsYear,
                  },
                  ids,
                );
                lijsten = { key, stand };
                stand.catch(() => (lijsten = null));
              }
              return lijsten!.stand;
            },
            bijWijziging: (fn) =>
              onModalSync('other', (ev) => {
                if (!/^(eindtermen|leerlijn)\//.test(ev.relPath)) return;
                lijsten = null;
                fn();
              }),
          },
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
      countObs();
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
          countObs();
        }),
      );

      /** The form as it is now. */
      const readForm = (): ExamForm => {
        const { pta, diag } = chosenSoort(el);
        return {
          title: el.querySelector<HTMLInputElement>('#f-etitle2')?.value.trim() ?? exam.title,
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
      const opened = readForm();
      /** The exam as a save writes it. A new test: step 1 made the rest. */
      const changed = (now: ExamForm): Exam =>
        terug
          ? { ...exam, questions: now.questions, obs_ids: now.obs }
          : editedExam(exam, opened, now, {
              nieuw: !isEdit,
              family: lockTopFields,
              offered: obsLocked ? null : availableObs.map((o) => o.id),
              scope: () => ({ ...vakControls?.change(), ...groepenChange(now.groepen) }),
            });
      if (terug) naarStap1 = () => terug(changed(readForm()));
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
            const nieuw = write ? newIn15(original, ...resits) : null;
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
