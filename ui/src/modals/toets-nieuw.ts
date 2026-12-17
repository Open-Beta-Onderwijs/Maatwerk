// SPDX-License-Identifier: AGPL-3.0-or-later

// Nieuwe toets, step 1 "Gegevens" (design spec 4.11). Step 2 is the question
// editor (toets-edit.ts).

import { formSnapshot, guardModalClose, openModal } from '../shell/modals';
import { toast } from '../shell/toast';
import { esc } from '../components/dialog';
import { field, isTicked } from '../components/form';
import { CustomSelect } from '../custom-select';
import { blankQuestions, STRUCTURE_OPTIONS } from '../domain/question-structure';
import type { Exam } from '../domain/types';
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
import { SCHOOLSOORTEN } from '../domain/schoolsoort';
import { makeExamId } from '../domain/ids';
import { totalQuestions } from '../domain/total-exam';
import { withWisSubs } from '../domain/wis-subs';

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
  const isWi = Store.getActiveSubject() === 'wi';
  const schoolSS: string[] = Store.getSchoolSync().schoolsoort ?? [];

  openModal({
    title: 'Nieuwe toets',
    size: 'form',
    key: 'exam-edit',
    ...examSteps('gegevens'),
    footerHtml: `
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
      <div class="u-flex-none u-mb-0 form-group">
        <label>Schoolsoort</label>
        <div class="exam-chips">
          ${SCHOOLSOORTEN.map((ss) => {
            const dis = schoolSS.length > 0 && !schoolSS.includes(ss);
            return `<button type="button" class="tog-btn tog-btn--control ss-btn exam-chip${dis ? ' tog-btn-disabled' : ''}" data-ss="${ss}"${dis ? ' disabled' : ''}>${ss}</button>`;
          }).join('')}
        </div>
      </div>
      ${
        isWi
          ? `
      <div class="u-flex-none u-mb-0 form-group">
        <label>Subcategorie</label>
        <div class="btn-toggle-group" title="Eén of meer; een toets voor meerdere subcategorieën telt mee voor de groepen van elk.">
          <button type="button" class="tog-btn tog-btn--square sub-btn" data-sub="wisa" aria-pressed="false">A</button>
          <button type="button" class="tog-btn tog-btn--square sub-btn" data-sub="wisb" aria-pressed="false">B</button>
          <button type="button" class="tog-btn tog-btn--square sub-btn" data-sub="wisc" aria-pressed="false">C</button>
          <button type="button" class="tog-btn tog-btn--square sub-btn" data-sub="wisd" aria-pressed="false">D</button>
        </div>
      </div>`
          : ''
      }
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

      el.querySelectorAll<HTMLElement>('.ss-btn').forEach((btn) =>
        btn.addEventListener('click', () => btn.classList.toggle('selected')),
      );

      // Jaarlaag + subcategory interlock for wiskunde
      const jlBtns = el.querySelectorAll<HTMLButtonElement>('.jl-btn');
      const subBtns = el.querySelectorAll<HTMLButtonElement>('.sub-btn');

      jlBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          jlBtns.forEach((b) => b.classList.remove('selected'));
          btn.classList.add('selected');
          if (isWi) {
            const isOnderbouw = parseInt(btn.dataset.jl ?? '', 10) <= 3;
            subBtns.forEach((b) => {
              b.classList.toggle('tog-btn-disabled', isOnderbouw);
              b.disabled = isOnderbouw;
              if (isOnderbouw) {
                b.classList.remove('selected');
                b.setAttribute('aria-pressed', 'false');
              }
            });
          }
        });
      });

      // Several subcategories may be chosen (decision 188); any chosen greys out JL 1-3.
      subBtns.forEach((btn) => {
        btn.addEventListener('click', () => {
          const on = btn.classList.toggle('selected');
          btn.setAttribute('aria-pressed', String(on));
          const any = [...subBtns].some((b) => b.classList.contains('selected'));
          jlBtns.forEach((b) => {
            const low = any && parseInt(b.dataset.jl ?? '', 10) <= 3;
            b.classList.toggle('tog-btn-disabled', low);
            b.disabled = low;
            if (low) b.classList.remove('selected');
          });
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
        const jaarlaag = el.querySelector<HTMLElement>('.jl-btn.selected')?.dataset.jl ?? '';
        const subs = [...el.querySelectorAll<HTMLElement>('.sub-btn.selected')].map(
          (b) => b.dataset.sub ?? '',
        );
        const schoolsoort = [...el.querySelectorAll<HTMLElement>('.ss-btn.selected')].map(
          (b) => b.dataset.ss ?? '',
        );
        const nterm = spinnerValue(el.querySelector<HTMLElement>('#f-enterm'));
        const mode = structSel.getValue() || 'roman';
        const count = Math.round(spinnerValue(el.querySelector<HTMLElement>('#f-enum')));
        const points = spinnerValue(el.querySelector<HTMLElement>('#f-etotal'));
        if (!title || isNaN(nterm) || count < 1 || !(points >= 1)) {
          toast('Vul alle velden in.', 'error');
          return;
        }
        if (schoolsoort.length === 0) {
          toast('Selecteer minimaal één schoolsoort.', 'error');
          return;
        }

        let wisSubs: string | string[] | null = null;
        if (isWi) {
          if (!jaarlaag) {
            toast('Selecteer een jaarlaag.', 'error');
            return;
          }
          wisSubs = parseInt(jaarlaag, 10) <= 3 ? 'onderbouw' : subs;
          if (!wisSubs.length) {
            toast('Selecteer minstens één subcategorie (A, B, C of D) voor jaarlaag 4-6.', 'error');
            return;
          }
        }

        const base: Exam = {
          id: makeExamId(),
          title,
          jaarlaag,
          schoolsoort,
          n_term: nterm,
          weging_se: spinnerValue(el.querySelector<HTMLElement>('#f-eweging-se')),
          periode: el.querySelector<HTMLElement>('.per-btn.selected')?.dataset.per || null,
          ...kindFields(isTicked(diagBtn), isTicked(ptaBtn), spinnerValue(wegingEl)),
          structureMode: mode,
          questions: mode === 'total' ? totalQuestions(points) : blankQuestions(count),
        };
        const exam = wisSubs === null ? base : withWisSubs(base, wisSubs);
        showExamEditor(exam, { year: toetsYear, afterSave });
      });
    },
  });
}
