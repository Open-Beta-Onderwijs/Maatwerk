// SPDX-License-Identifier: AGPL-3.0-or-later

// Nieuwe poging (inhaal, herkansing, anders; design spec 4.11, F-12), the
// overview over the best attempts and the Verzamelkaart.

import { formSnapshot, guardModalClose, openModal } from '../shell/modals';
import { esc } from '../utils/html';
import { toast } from '../shell/toast';
import { runSave } from '../components/button';
import { keuzesOpen } from '../utils/beoordeling';
import { attemptCode, pointTotals } from '../domain/exam-info';
import { newIn15 } from '../domain/exam-version';
import { formatNumber } from '../domain/format';
import { tweeCijfers } from '../domain/mix';
import { nTermVeld, normKeuze, normVeld } from '../domain/norm-keuze';
import { TAXONOMIEEN, taxonomieVan } from '../domain/taxonomie';
import { blankQuestions, numbered } from '../domain/question-structure';
import { testBadgeHtml } from '../components/test-badge';
import type { Exam, Student } from '../domain/types';
import { attemptMarks } from '../screens/scores/roster';
import { renderToetsen } from '../screens/toetsen';
import { Store } from '../store';
import { spinnerValue, wireSpinners } from '../utils/spinners';
import { vraagVoor15 } from './eindtermen/pagina';
import {
  chosenPeriode,
  chosenSoort,
  kindFields,
  lockedObsBlock,
  periodeField,
  soortKeuzeField,
  stepperField,
  wirePeriode,
  wireSoortKeuze,
} from './exam-fields';
import {
  chosenNummering,
  lockNummering,
  nummeringField,
  setNummering,
  wireNummering,
} from './toets-edit-gegevens';
import { NORM_BLOK, wireNormBlok } from './norm-blok';
import { installKeuzeTips } from './keuze-tips';
import { TAXONOMIE_VELD, VIA_ORIGINEEL, wireTaxonomie } from './taxonomie-keuze';
import { showExamEditor } from './toets-edit';
import { isTotalExam, totalMaxima, totalQuestions } from '../domain/total-exam';
import { openExamOverviewModal } from './exam-overview';
import { makeExamId } from '../domain/ids';
import { isPo } from '../domain/po';
import { examVakken } from '../domain/vakken';
import { renumberFor } from '../domain/renumber';
import {
  GROEPEN_FIELD,
  GROEPEN_MISSING,
  scoredStudents,
  scoredVakken,
  wireGroepen,
} from './exam-groepen';
import { askMissingVakken } from './obs-vakken';
import { hasVakField, VAK_MISSING, vakFieldHtml, wireVakField } from './vak-field';

/** The kinds of attempt; `word` fills the locked Beschrijving, Anders is typed. */
const ATTEMPT_KINDS = [
  { id: 'inhaal', label: 'Inhaal', help: 'Leerling heeft de toets gemist', word: 'INHAAL' },
  {
    id: 'herkansing',
    label: 'Herkansing',
    help: 'Leerling maakt de toets opnieuw',
    word: 'HERKANSING',
  },
  { id: 'anders', label: 'Anders', help: 'Eigen omschrijving', word: '' },
] as const;

export async function openResitModal(parentId: string, year: string): Promise<void> {
  const all: Exam[] = await Store.getExams(year);
  const parent = all.find((e) => e.id === parentId);
  if (!parent) return;
  const resits: Exam[] = Store.getResitsSync(parentId, year);
  const nextAttempt = resits.length + 2; // attempt 1 is the original
  const code = attemptCode(parent);
  const parentTotal = isTotalExam(parent);
  const parentMax = parentTotal ? totalMaxima(parent) : [0, 0, 0];
  const parentMode = parent.structureMode ?? 'roman';

  const tax = taxonomieVan(parent);
  const niveauNaam = tax && tax !== 'geen' ? `${TAXONOMIEEN[tax].naam}, ` : '';

  const fromOriginal = [
    `Jaarlaag <b>${esc(String(parent.jaarlaag))}</b>`,
    `Periode <b>${esc(String(parent.periode ?? '—'))}</b>`,
    `Weging <b>${formatNumber(parent.weging ?? 1)}</b>`,
    ...(parent.type === 'pta'
      ? [`Weging SE <b>${formatNumber(parent.weging_se ?? parent.weging ?? 1)}</b>`]
      : []),
  ];

  openModal({
    title: 'Nieuwe poging',
    subtitleHtml: `van ${testBadgeHtml(parent, code)} ${esc(parent.title)}`,
    // Verder replaces it with the exam editor (step 2).
    key: 'exam-edit',
    className: 'dlg--attempt',
    footerHtml: `
      <button class="btn btn--primary" id="f-resit-next">Verder →</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>
    `,
    body: `
    <div class="u-mb-0 form-group">
      <label id="f-resit-kind-label">Soort poging</label>
      <div class="attempt-kinds" role="radiogroup" aria-labelledby="f-resit-kind-label">
        ${ATTEMPT_KINDS.map(
          (k, i) => `
          <button type="button" class="attempt-kind" role="radio" data-kind="${k.id}" aria-checked="${i === 0}" tabindex="${i === 0 ? 0 : -1}">
            <b>${k.label}</b><span class="muted">${k.help}</span>
          </button>`,
        ).join('')}
      </div>
    </div>
    <div class="u-mt-10 u-mb-0 form-group">
      <label for="f-resit-desc">Beschrijving</label>
      <input id="f-resit-desc" type="text" value="INHAAL" placeholder="Eigen omschrijving" autocomplete="off" disabled />
    </div>
    <p class="attempt-from-original">
      ${fromOriginal.map((p) => `<span>${p}</span>`).join('')}<span>van het origineel</span>
    </p>
    ${
      // A total original has no questions; its points come along as the start of the attempt.
      parentTotal
        ? ''
        : `<label class="attempt-overnemen">
      <input type="checkbox" id="f-resit-overnemen" aria-labelledby="f-resit-over-naam" aria-describedby="f-resit-over-uitleg" />
      <span><span id="f-resit-over-naam">Vragen van het origineel overnemen</span><span class="muted" id="f-resit-over-uitleg">Met de punten, het type, ${niveauNaam}de onderwerpen en bonus / diagnostisch van elke vraag. Daarna kun je ze nog aanpassen.</span></span>
    </label>`
    }
    <div class="form-row exam-gegevens__rij">
      ${nummeringField(parentMode)}
      ${stepperField('Aantal vragen', 'f-resit-num', { value: parentTotal ? 10 : parent.questions.length, step: 1, min: 1, max: 40 })}
      ${stepperField('Puntentotaal', 'f-resit-total', { value: parentMax[0] || 30, step: 1, min: 1, max: 999 })}
    </div>
    ${TAXONOMIE_VELD}
    ${NORM_BLOK}
    ${lockedObsBlock(parent.obs_ids)}
    `,
    onShow: (el: HTMLElement) => {
      const descInput = el.querySelector<HTMLInputElement>('#f-resit-desc')!;
      const kinds = [...el.querySelectorAll<HTMLElement>('.attempt-kind')];
      const pick = (card: HTMLElement) => {
        kinds.forEach((k) => {
          k.setAttribute('aria-checked', String(k === card));
          k.tabIndex = k === card ? 0 : -1;
        });
        const kind = ATTEMPT_KINDS.find((k) => k.id === card.dataset.kind)!;
        descInput.disabled = kind.id !== 'anders';
        descInput.value = kind.word;
        if (kind.id === 'anders') descInput.focus();
      };
      kinds.forEach((card, i) => {
        card.addEventListener('click', () => pick(card));
        card.addEventListener('keydown', (e) => {
          const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key];
          if (!step) return;
          e.preventDefault();
          const next = kinds[(i + step + kinds.length) % kinds.length]!;
          next.focus();
          pick(next);
          next.focus(); // Anders moved it to its field; arrows keep moving through the cards
        });
      });

      wireSpinners(el);

      // "Vragen van het origineel overnemen" (M5 decision 70): the numbering comes along and
      // Aantal vragen does not apply.
      const overnemenBox = el.querySelector<HTMLInputElement>('#f-resit-overnemen');
      const overnemen = () => !!overnemenBox?.checked;
      const showCount = () => {
        const total = chosenNummering(el) === 'total';
        const show = (id: string, on: boolean) => {
          el.querySelector(id)!.closest<HTMLElement>('.form-group')!.hidden = !on;
        };
        show('#f-resit-num', !total && !overnemen());
        show('#f-resit-total', total);
        norm.refresh();
      };
      wireTaxonomie(el, {
        begin: tax,
        open: keuzesOpen(),
        slot: () => VIA_ORIGINEEL,
      });
      installKeuzeTips(el);
      // The choice of the original to start with; this attempt may have another (M6 decision 77).
      const norm = wireNormBlok(el, {
        begin: normKeuze(parent, pointTotals(parent.questions).normal),
        nTermId: 'f-resit-nterm',
        open: keuzesOpen(),
        niveaus: () => tweeCijfers(parent.schoolsoort ?? [], parent.jaarlaag),
        punten: () =>
          chosenNummering(el) === 'total'
            ? spinnerValue(el.querySelector<HTMLElement>('#f-resit-total'))
            : overnemen()
              ? pointTotals(parent.questions).normal
              : null,
      });
      for (const type of ['click', 'change', 'keyup'])
        el.querySelector('#f-resit-total')!.addEventListener(type, norm.refresh);
      // A resit follows its original's numbering; the teacher may pick another (decision 99).
      wireNummering(el, showCount);
      let ownMode = chosenNummering(el);
      overnemenBox?.addEventListener('change', () => {
        if (overnemen()) ownMode = chosenNummering(el);
        setNummering(el, overnemen() ? parentMode : ownMode);
        lockNummering(
          el,
          overnemen() ? 'De nummering komt mee met de vragen van het origineel.' : null,
        );
        showCount();
      });
      // ✕, Escape, the backdrop, the window close and a logout ask first (review 1.0 M8,
      // 09 m3); the kind cards are radios by aria-checked, not form fields.
      const state = () =>
        formSnapshot(el) +
        (kinds.find((k) => k.getAttribute('aria-checked') === 'true')?.dataset.kind ?? '');
      const initial = state();
      guardModalClose(() => state() !== initial);

      el.querySelector('#f-resit-next')!.addEventListener('click', () => {
        const description = descInput.value.trim();
        if (!description) {
          toast('Vul een beschrijving in.', 'error');
          return;
        }
        const count = Math.round(spinnerValue(el.querySelector<HTMLElement>('#f-resit-num')));
        const points = spinnerValue(el.querySelector<HTMLElement>('#f-resit-total'));
        const mode = chosenNummering(el);
        if (count < 1 || !(points >= 1)) {
          toast('Vul alle velden in.', 'error');
          return;
        }
        const resitExam: Exam = {
          ...parent,
          id: makeExamId(),
          title: `${parent.title} — ${description}`,
          description,
          attempt: nextAttempt,
          parent_id: parent.id,
          n_term: nTermVeld(norm.read(), parent.n_term),
          norm: normVeld(norm.read(), parent.norm),
          structureMode: mode,
          // F-12: the original's observaties, locked; changed through the original.
          obs_ids: [...(parent.obs_ids ?? [])],
          obs_from_parent: true,
          // A total resit starts with the original's bonus and diag. points when it has them.
          // Copied questions are the original's in full, also what this window does not show.
          questions: overnemen()
            ? structuredClone(parent.questions)
            : mode === 'total'
              ? totalQuestions(points, parentMax[1], parentMax[2])
              : numbered(blankQuestions(count, tax ?? 'geen'), mode),
        };
        showExamEditor(resitExam, {
          year,
          afterSave: () => void renderToetsen(),
          lockTopFields: true,
          newAttemptOf: parent,
        });
      });
    },
  });
}

export async function openBestGradesOverviewModal(parentId: string, year: string): Promise<void> {
  const parent = ((await Store.getExams(year)) as Exam[]).find((e) => e.id === parentId);
  const students = Store.getStudentsSync(year) as Student[];
  const marks =
    parent && attemptMarks([parent, ...Store.getResitsSync(parentId, year)], students, year);
  const niveaus = marks && new Map(students.map((s, i) => [String(s.id), marks[i]!]));
  const bestMap = await Store.computeBestGradeMap(parentId, year, undefined, niveaus);
  // scoreOverride maps studentId → { questionScores, exam, grade }
  // The full entry is passed so openExamOverviewModal can use the pre-computed grade
  // (which was calculated against the correct attempt's exam structure) rather than
  // recalculating against the parent exam structure (which may have different max_points).
  void openExamOverviewModal(parentId, year, bestMap, true);
}

export async function openSummaryEditModal(parentId: string, year: string): Promise<void> {
  const all: Exam[] = await Store.getExams(year);
  const parent = all.find((e) => e.id === parentId);
  if (!parent) return;
  const resits: Exam[] = Store.getResitsSync(parentId, year);
  // Several vakken (decision 188): the family's are changed here, for every attempt.
  const withVak: Exam = {
    ...parent,
    subject: parent.subject ?? Store.getActiveSubject() ?? undefined,
  };
  const vakField = hasVakField(withVak);
  const outsideFamily = Store.getExamsSync(year, withVak.subject).filter(
    (e) => e.id !== parentId && e.parent_id !== parentId,
  );
  const scored = await scoredStudents([parentId, ...resits.map((r) => r.id)], year);

  openModal({
    title: 'Verzamelkaart bewerken',
    key: 'summary-edit',
    subtitle: parent.title,
    size: 'form',
    footerHtml: `
      <button class="btn btn--primary" id="f-sum-save">Opslaan</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>
    `,
    body: `
    <div class="u-gap-20 u-flex-wrap form-row">
      <div class="u-flex-fill u-min-w-0 u-mb-0 form-group">
        <label for="f-sum-naam">Naam</label>
        <input id="f-sum-naam" type="text" value="${esc(parent.title)}" />
      </div>
      ${soortKeuzeField({ pta: parent.type === 'pta', diag: !!parent.diagnostic }, false, isPo(parent))}
      ${periodeField(parent.periode, false, 'u-flex-none')}
      ${vakField ? vakFieldHtml(withVak) : ''}
    </div>
    <div class="u-gap-20 u-mt-10 form-row">
      ${stepperField('Weging', 'f-sum-weging', { value: parent.weging ?? 1, step: 0.5, min: 0, max: 100 })}
      ${stepperField('Weging SE', 'f-sum-weging-se', { value: parent.weging_se ?? parent.weging ?? 1, step: 0.5, min: 0, max: 100 })}
    </div>
    ${GROEPEN_FIELD}
    `,
    onShow: (el: HTMLElement, d) => {
      wireSpinners(el);
      const wegingEl = el.querySelector<HTMLElement>('#f-sum-weging')!;
      const wegingSeEl = el.querySelector<HTMLElement>('#f-sum-weging-se')!;
      wireSoortKeuze(el, { weging: wegingEl, wegingSe: wegingSeEl });
      wirePeriode(el);
      const vakControls = vakField
        ? wireVakField(el, withVak, {
            others: outsideFamily,
            groups: Store.getGroupsSync(year),
            groepen: () => groepen.read(),
            fixed: scoredVakken(withVak, year, scored),
            onChange: () => groepen.refresh(),
          })
        : null;
      const groepen = wireGroepen(el, withVak, {
        year,
        others: outsideFamily,
        scope: () => {
          const vakken = vakControls?.read() ?? examVakken(withVak);
          return vakControls && !vakken.length ? null : { vakken };
        },
        scored,
        next: el.querySelector<HTMLButtonElement>('#f-sum-save'),
        onChange: () => vakControls?.update(),
      });
      // ✕, Escape, the backdrop, the window close and a logout ask first (review 1.0 M8, 09 m3).
      const initial = formSnapshot(el);
      guardModalClose(() => formSnapshot(el) !== initial, null, d);

      // One save per click (review 1.0 M9).
      const saveBtn = el.querySelector<HTMLButtonElement>('#f-sum-save')!;
      saveBtn.addEventListener(
        'click',
        () =>
          void runSave(saveBtn, async () => {
            const naam = el.querySelector<HTMLInputElement>('#f-sum-naam')!.value.trim();
            if (!naam) {
              toast('Vul een naam in.', 'error');
              return;
            }
            // Decision 188: written once the family is saved (review 1.0 m10).
            let widenObs: (() => Promise<void>) | null = null;
            const { pta, diag } = chosenSoort(el);
            let shared: Partial<Exam> = {
              ...kindFields(diag, pta, spinnerValue(wegingEl)),
              periode: chosenPeriode(el),
              weging_se: spinnerValue(wegingSeEl),
            };
            if (vakControls) {
              if (!vakControls.read().length) {
                toast(VAK_MISSING, 'error');
                return;
              }
            }
            if (!groepen.ok()) {
              toast(GROEPEN_MISSING, 'error');
              return;
            }
            // The attempts share the original's vakken, number and groups (decision 188). Only a
            // change renumbers: an attempt keeps its own number otherwise (review 53d m4).
            const ids = groepen.read();
            const r = renumberFor(
              withVak,
              {
                vakken: vakControls?.read() ?? examVakken(withVak),
                ...(ids ? { groepen: ids } : {}),
              },
              outsideFamily,
              Store.getGroupsSync(year),
            );
            shared = {
              ...shared,
              ...(r.groepen ? { groepen: r.groepen } : {}),
              ...(r.volgnummer === withVak.volgnummer ? {} : { volgnummer: r.volgnummer }),
            };
            if (vakControls) {
              shared.vakken = r.vakken;
              const next = { ...withVak, ...shared } as Exam;
              if (!isPo(parent)) {
                widenObs = await askMissingVakken(next, parent.obs_ids ?? []);
                if (!widenObs) return;
              }
            }

            const nieuw = newIn15(parent, ...resits);
            if (nieuw && !(await vraagVoor15(`Deze toets heeft ${nieuw}.`))) return;
            // The whole family at once (decision 5): the core checks the members agree. Each
            // resit: its title from the new name and its own description.
            // A refusal is reported by runSave; the dialog stays open.
            await Store.saveExamFamily(
              [
                ...resits.map((resit) => ({
                  ...resit,
                  ...shared,
                  title: `${naam} — ${resit.description ?? ''}`,
                })),
                { ...parent, ...shared, title: naam },
              ],
              year,
            );
            await widenObs?.();

            d.close();
            toast('Verzamelkaart opgeslagen.', 'success');
            void renderToetsen();
          }),
      );
    },
  });
}
