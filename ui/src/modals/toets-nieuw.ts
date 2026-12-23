// SPDX-License-Identifier: AGPL-3.0-or-later

// Nieuwe toets, step 1 "Gegevens" (design spec 4.11). Step 2 is the question
// editor (toets-edit.ts).

import { formSnapshot, guardModalClose, openModal } from '../shell/modals';
import { toast } from '../shell/toast';
import { onlyVak } from '../domain/vakken';
import { esc } from '../components/dialog';
import { field, isTicked } from '../components/form';
import { CustomSelect } from '../custom-select';
import { blankQuestions, STRUCTURE_OPTIONS } from '../domain/question-structure';
import type { Exam } from '../domain/types';
import { GROEPEN_FIELD, GROEPEN_MISSING, wireGroepen } from './exam-groepen';
import { followJaarlaag, readSoorten, soortFieldHtml, wireSoortField } from './soort-field';
import { Store } from '../store';
import { spinnerValue, wireSpinners } from '../utils/spinners';
import {
  kindBoxFields,
  kindFields,
  segmented,
  stepperField,
  wireKindBoxes,
  wirePeriode,
} from './exam-fields';
import { showExamEditor } from './toets-edit';
import { makeExamId } from '../domain/ids';
import { totalQuestions } from '../domain/total-exam';
import {
  followScope,
  openVakFieldHtml,
  sectieHasVakField,
  VAK_MISSING,
  wireVakField,
} from './vak-field';

/**
 * "Aantal vragen", or "Puntentotaal" for an "alleen puntentotaal" exam (step 47): both steppers
 * are there, the structure select shows one (`showCountField`).
 */
export function countFields(countId: string, count: number, totalId: string, points: number) {
  return `<div class="exam-count-swap">
      ${stepperField('Aantal vragen', countId, { value: count, step: 1, min: 1, max: 40 })}
      ${stepperField('Puntentotaal', totalId, { value: points, step: 1, min: 1, max: 999 })}
    </div>`;
}

/** Shows the stepper of the chosen structure; the other is hidden. */
export function showCountField(root: ParentNode, countId: string, totalId: string, mode: string) {
  const total = mode === 'total';
  root.querySelector<HTMLElement>(`#${countId}`)!.closest<HTMLElement>('.form-group')!.hidden =
    total;
  root.querySelector<HTMLElement>(`#${totalId}`)!.closest<HTMLElement>('.form-group')!.hidden =
    !total;
}

/** The steps above a new test; the other step cannot be clicked. */
export function examSteps(active: 'gegevens' | 'vragen') {
  return {
    tabs: [
      { id: 'gegevens', label: '1 · Gegevens', disabled: active !== 'gegevens' },
      { id: 'vragen', label: '2 · Vragen', disabled: active !== 'vragen' },
    ],
    activeTab: active,
  };
}

export function openNewExamModal(toetsYear: string, afterSave: (() => void) | null): void {
  const sectie = (Store.getActiveSubject() as string | null) ?? undefined;
  const vakField = sectieHasVakField(sectie);
  // What the form starts from.
  const blank = { id: '', subject: sectie, questions: [] } as Exam;

  openModal({
    title: 'Nieuwe toets',
    size: 'form',
    key: 'exam-edit',
    className: 'dlg--exam-new',
    ...examSteps('gegevens'),
    footerHtml: `
      <span class="exam-edit-summary" id="groepen-voet"></span>
      <button class="btn btn--primary" id="f-e-next">Verder →</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>
    `,
    body: `
    <div class="form-row exam-new-row">
      <div class="u-flex-fill u-min-w-0 u-mb-0 form-group">
        <label for="f-etitle">Naam</label>
        <input id="f-etitle" type="text" placeholder="PTA t.na-3 (H4, 9, 11, K3)" />
      </div>
      ${kindBoxFields({ pta: 'f-epta-btn', diag: 'f-ediag-btn' }, { pta: false, diag: false })}
      ${field('Schooljaar', `<div class="form-value">${esc(toetsYear)}</div>`, { grow: 'none', className: 'u-mb-0 exam-new-year' })}
    </div>
    <div class="form-row exam-new-row">
      ${soortFieldHtml(blank, toetsYear)}
      ${vakField ? openVakFieldHtml({ subject: sectie }) : ''}
    </div>
    <div class="exam-new-grid">
      <div class="exam-new-jp">
        <div class="u-mb-0 form-group">
          <label>Jaarlaag</label>
          ${segmented('jl-btn', 'jl', [1, 2, 3, 4, 5, 6], null)}
        </div>
        <div class="u-mb-0 form-group">
          <label>Periode</label>
          ${segmented('per-btn', 'per', [1, 2, 3, 4, 5], null)}
        </div>
      </div>
      ${stepperField('Weging', 'f-eweging', { value: 1, step: 0.5, min: 0, max: 100 })}
      ${stepperField('Weging SE', 'f-eweging-se', { value: 1, step: 0.5, min: 0, max: 100 })}
      <div class="u-min-w-0 u-mb-0 form-group">
        <label>Opgave- &amp; Vraagstructuur</label>
        <div id="f-struct-host" class="csel-host"></div>
      </div>
      ${countFields('f-enum', 10, 'f-etotal', 30)}
      ${stepperField('N-term', 'f-enterm', { value: 1, shown: '1,0', step: 0.1, min: 0, max: 3 })}
    </div>
    ${GROEPEN_FIELD}
    <p class="exam-diag-note" id="f-diag-note" hidden>
      <span class="test-badge test-badge--diagnostic">D</span>
      Diagnostische toets: telt niet mee voor rapport of SE. Weging staat op 0.
    </p>
    `,
    onShow: (el: HTMLElement) => {
      wireSpinners(el);

      const ptaBtn = el.querySelector<HTMLElement>('#f-epta-btn')!;
      const diagBtn = el.querySelector<HTMLElement>('#f-ediag-btn')!;
      const wegingEl = el.querySelector<HTMLElement>('#f-eweging')!;
      const note = el.querySelector<HTMLElement>('#f-diag-note')!;
      wireKindBoxes({
        pta: ptaBtn,
        diag: diagBtn,
        weging: wegingEl,
        wegingSe: el.querySelector<HTMLElement>('#f-eweging-se')!,
        onChange: (diag) => {
          note.hidden = !diag;
        },
      });

      // Jaarlaag, schoolsoort and vak follow each other: only what the sectie teaches there.
      const jlBtns = el.querySelectorAll<HTMLButtonElement>('.jl-btn');
      const jaarlaagNow = () =>
        el.querySelector<HTMLElement>('.jl-btn.selected')?.dataset.jl ?? null;
      const soortenNow = () => readSoorten(el, blank, toetsYear);
      const follow = () => {
        followJaarlaag(el, sectie ?? '', toetsYear, jaarlaagNow());
        followVakken();
        groepen.refresh();
      };
      const followVakken = () => {
        if (!vakField) return;
        const jaarlagen = followScope(el, sectie, {
          jaarlaag: jaarlaagNow(),
          schoolsoorten: soortenNow(),
        });
        jlBtns.forEach((b) => {
          // The chosen jaarlaag stays: it is what turned the other vakken off.
          const off = !jaarlagen.includes(b.dataset.jl ?? '') && !vakFromJaarlaag;
          b.classList.toggle('tog-btn-disabled', off);
          b.disabled = off;
        });
      };
      // The vak was filled in by the jaarlaag, not picked: the other jaarlagen stay open.
      let vakFromJaarlaag = false;
      const vakControls = vakField
        ? wireVakField(el, blank, {
            others: [],
            groups: [],
            onChange: () => {
              vakFromJaarlaag = false;
              follow();
            },
          })
        : null;
      const vakkenNow = () => vakControls?.read() ?? onlyVak(sectie, jaarlaagNow());
      const groepen = wireGroepen(el, blank, {
        year: toetsYear,
        others: Store.getExamsSync(toetsYear, sectie),
        fresh: true,
        scope: () => {
          const [jaarlaag, schoolsoort, vakken] = [jaarlaagNow(), soortenNow(), vakkenNow()];
          if (!jaarlaag || !schoolsoort.length || (vakField && !vakken.length)) return null;
          return { jaarlaag, schoolsoort, vakken };
        },
        footer: el.querySelector<HTMLElement>('#groepen-voet')!,
        next: el.querySelector<HTMLButtonElement>('#f-e-next')!,
      });
      wireSoortField(el, follow);
      jlBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          jlBtns.forEach((b) => b.classList.toggle('selected', b === btn));
          const before = vakControls?.read().length ?? 0;
          if (!before) vakFromJaarlaag = true;
          follow();
        });
      });

      wirePeriode(el);

      const structSel = new CustomSelect(el.querySelector<HTMLElement>('#f-struct-host')!, {
        placeholder: '— kies structuur —',
        onChange: (mode) => showCountField(el, 'f-enum', 'f-etotal', mode),
      });
      structSel.setOptions([...STRUCTURE_OPTIONS]);
      structSel.setValue('roman');
      showCountField(el, 'f-enum', 'f-etotal', 'roman');

      const initialForm = formSnapshot(el);
      guardModalClose(() => formSnapshot(el) !== initialForm);

      el.querySelector('#f-e-next')!.addEventListener('click', () => {
        const title = el.querySelector<HTMLInputElement>('#f-etitle')!.value.trim();
        const jaarlaag = jaarlaagNow() ?? '';
        const schoolsoort = soortenNow();
        const nterm = spinnerValue(el.querySelector<HTMLElement>('#f-enterm'));
        const mode = structSel.getValue() || 'roman';
        const count = Math.round(spinnerValue(el.querySelector<HTMLElement>('#f-enum')));
        const points = spinnerValue(el.querySelector<HTMLElement>('#f-etotal'));
        if (!title || isNaN(nterm) || count < 1 || !(points >= 1)) {
          toast('Vul alle velden in.', 'error');
          return;
        }
        if (schoolsoort.length === 0) {
          toast('Selecteer een schoolsoort.', 'error');
          return;
        }

        if (!jaarlaag) {
          toast('Selecteer een jaarlaag.', 'error');
          return;
        }
        const vakken = vakkenNow();
        if (vakControls && !vakken.length) {
          toast(VAK_MISSING, 'error');
          return;
        }
        if (!groepen.ok()) {
          toast(GROEPEN_MISSING, 'error');
          return;
        }

        const exam: Exam = {
          id: makeExamId(),
          title,
          jaarlaag,
          schoolsoort,
          ...(vakken.length ? { vakken } : {}),
          groepen: groepen.read(),
          n_term: nterm,
          weging_se: spinnerValue(el.querySelector<HTMLElement>('#f-eweging-se')),
          periode: el.querySelector<HTMLElement>('.per-btn.selected')?.dataset.per || null,
          ...kindFields(isTicked(diagBtn), isTicked(ptaBtn), spinnerValue(wegingEl)),
          structureMode: mode,
          questions: mode === 'total' ? totalQuestions(points) : blankQuestions(count),
        };
        showExamEditor(exam, { year: toetsYear, afterSave });
      });
    },
  });
}
