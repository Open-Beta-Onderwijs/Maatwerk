// SPDX-License-Identifier: AGPL-3.0-or-later

// Nieuwe toets, step 1 "Gegevens" (design spec 4.11; board 152 B, M5 decisions 60, 61 and 67): the
// gegevens left, the groepen right. Steps 2 Vragen and 3 Observaties are the editor
// (toets-edit.ts), which comes back here with what was filled in.

import { formSnapshot, guardModalClose, openModal } from '../shell/modals';
import { toast } from '../shell/toast';
import { keuzesOpen } from '../utils/beoordeling';
import { pointTotals } from '../domain/exam-info';
import { tweeCijfers } from '../domain/mix';
import { nTermVeld, type NormKeuze, normKeuze, normVeld } from '../domain/norm-keuze';
import {
  metNiveau,
  niveauVan,
  opgeslagen,
  type TaxonomieKeuze,
  taxonomieVoorop,
} from '../domain/taxonomie';
import { onlyVak, sectieNaam } from '../domain/vakken';
import { blankQuestions, numbered, withOpgaven } from '../domain/question-structure';
import type { Exam, Question } from '../domain/types';
import { GROEPEN_FIELD, GROEPEN_MISSING, wireGroepen } from './exam-groepen';
import { followJaarlaag, readSoorten, soortFieldHtml, wireSoortField } from './soort-field';
import { Store } from '../store';
import { spinnerValue, wireSpinners } from '../utils/spinners';
import {
  chosenPeriode,
  chosenSoort,
  DIAG_NOTE,
  kindFields,
  periodeField,
  segmented,
  stepperField,
  wirePeriode,
  wireSoortKeuze,
} from './exam-fields';
import {
  chosenNummering,
  cijferRijen,
  naamRij,
  nummeringField,
  wireNummering,
} from './toets-edit-gegevens';
import { showExamEditor } from './toets-edit';
import { wireNormBlok } from './norm-blok';
import { installKeuzeTips } from './keuze-tips';
import { wireTaxonomie, wisNiveaus, ZONDER_VRAGEN } from './taxonomie-keuze';
import { makeExamId } from '../domain/ids';
import { totalMaxima, totalQuestions } from '../domain/total-exam';
import {
  followScope,
  openVakFieldHtml,
  sectieHasVakField,
  VAK_MISSING,
  wireVakField,
} from './vak-field';

/** A new test that is not saved yet, back from step 2 or 3. */
interface Concept {
  exam: Exam;
  /** The questions in their opgaven and the points of "Alleen totaal": another numbering keeps both. */
  vragen?: Question[];
  totaal?: Question[];
  /** The vak was filled in by the jaarlaag, not picked: the other jaarlagen stay open. */
  vakFromJaarlaag: boolean;
  /** The Weging that comes back after Diagnostisch. */
  wegingBefore: number | null;
  /** The choice with the values of the other cijferbepalingen, and whether it was made by hand. */
  norm: NormKeuze;
  normGekozen: boolean;
  taxonomie: TaxonomieKeuze;
}

/** The steps above a new test; the others cannot be clicked from here. */
const STAPPEN = [
  { id: 'gegevens', label: '1 · Gegevens' },
  { id: 'vragen', label: '2 · Vragen', disabled: true },
  { id: 'observaties', label: '3 · Observaties', disabled: true },
];

export function openNewExamModal(
  toetsYear: string,
  afterSave: (() => void) | null,
  concept?: Concept,
): void {
  const sectie = (Store.getActiveSubject() as string | null) ?? undefined;
  const vakField = sectieHasVakField(sectie);
  // What the form starts from.
  const start = concept?.exam ?? ({ id: '', subject: sectie, questions: [] } as unknown as Exam);
  const exam: Exam = { ...start, subject: sectie };
  const punten = concept?.totaal ? totalMaxima({ questions: concept.totaal }) : [30, 0, 0];

  openModal({
    title: 'Nieuwe toets',
    subtitle: [...(sectie ? [sectieNaam(sectie)] : []), toetsYear].join(' · '),
    key: 'exam-edit',
    className: 'dlg--exam-edit',
    fixedHeight: true,
    bodyClass: 'exam-edit-body',
    tabs: STAPPEN,
    footerHtml: `
      <span class="exam-edit-summary" id="groepen-voet"></span>
      <button class="btn btn--primary" id="f-e-next">Verder →</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>
    `,
    body: `
    <div class="exam-gegevens">
      <div class="exam-gegevens__form">
        ${naamRij(exam)}
        <div class="exam-keuzes">
          ${soortFieldHtml(exam, toetsYear)}
          <div class="u-mb-0 form-group">
            <label>Jaarlaag</label>
            ${segmented('jl-btn', 'jl', [1, 2, 3, 4, 5, 6], exam.jaarlaag ?? null)}
          </div>
          ${vakField ? openVakFieldHtml(exam) : ''}
          ${periodeField(exam.periode ?? null)}
        </div>
        ${cijferRijen(exam)}
        <div class="form-row exam-gegevens__rij">
          ${nummeringField(exam.structureMode ?? 'roman')}
          ${stepperField('Puntentotaal', 'f-etotal', { value: punten[0]!, step: 1, min: 1, max: 999 })}
        </div>
        ${DIAG_NOTE}
      </div>
      ${GROEPEN_FIELD}
    </div>`,
    onShow: (el: HTMLElement) => {
      const $ = <T extends HTMLElement = HTMLElement>(sel: string) => el.querySelector<T>(sel)!;
      wireSpinners(el);
      const wegingEl = $('#f-eweging');
      /** The taxonomie and the norm follow the vakken, schoolsoort, jaarlaag and groepen. */
      let beoordelingVolgt = () => {};
      const wegingBefore = wireSoortKeuze(el, {
        weging: wegingEl,
        wegingSe: $('#f-eweging-se'),
        before: concept?.wegingBefore,
        onChange: (diag) => {
          $('#f-diag-note').hidden = !diag;
        },
      });

      // Jaarlaag, schoolsoort and vak follow each other: only what the sectie teaches there.
      const jlBtns = el.querySelectorAll<HTMLButtonElement>('.jl-btn');
      const jaarlaagNow = () =>
        el.querySelector<HTMLElement>('.jl-btn.selected')?.dataset.jl ?? null;
      const soortenNow = () => readSoorten(el, exam, toetsYear);
      let vakFromJaarlaag = concept?.vakFromJaarlaag ?? false;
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
      const follow = () => {
        followJaarlaag(el, sectie ?? '', toetsYear, jaarlaagNow());
        followVakken();
        groepen.refresh();
        beoordelingVolgt();
      };
      const vakControls = vakField
        ? wireVakField(el, exam, {
            others: [],
            groups: [],
            onChange: () => {
              vakFromJaarlaag = false;
              follow();
            },
          })
        : null;
      const vakkenNow = () => vakControls?.read() ?? onlyVak(sectie, jaarlaagNow());
      const groepen = wireGroepen(el, exam, {
        year: toetsYear,
        others: Store.getExamsSync(toetsYear, sectie),
        fresh: true,
        scope: () => {
          const [jaarlaag, schoolsoort, vakken] = [jaarlaagNow(), soortenNow(), vakkenNow()];
          if (!jaarlaag || !schoolsoort.length || (vakField && !vakken.length)) return null;
          return { jaarlaag, schoolsoort, vakken };
        },
        footer: $('#groepen-voet'),
        next: $<HTMLButtonElement>('#f-e-next'),
        onChange: () => beoordelingVolgt(),
      });
      if (concept) follow();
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
      const isTotaal = () => chosenNummering(el) === 'total';
      const groepenNu = () => {
        const ids = groepen.read() ?? [];
        return Store.getGroupsSync(toetsYear).filter((g) => ids.includes(g.id));
      };
      const taxonomie = wireTaxonomie(el, {
        begin: concept?.taxonomie ?? 'rtti',
        open: keuzesOpen(),
        slot: () => (isTotaal() ? ZONDER_VRAGEN : null),
        volgt: concept
          ? undefined
          : () =>
              taxonomieVoorop(
                Store.getSchoolSync().secties?.[sectie ?? '']?.taxonomie,
                vakkenNow(),
              ),
        mag: async (nu) => {
          const was = concept?.taxonomie;
          const vragen = concept?.vragen ?? [];
          if (!was || nu === was || !vragen.some((q) => niveauVan(q, was))) return true;
          return wisNiveaus(was, false);
        },
      });
      const norm = wireNormBlok(el, {
        begin: concept?.norm ?? normKeuze(exam),
        nTermId: 'f-enterm',
        open: keuzesOpen(),
        gekozen: concept?.normGekozen,
        niveaus: () => tweeCijfers(soortenNow(), jaarlaagNow()),
        punten: () =>
          isTotaal()
            ? spinnerValue($('#f-etotal'))
            : concept?.vragen
              ? pointTotals(concept.vragen).normal
              : null,
        volgt: () =>
          groepenNu().some((g) => tweeCijfers((g.schoolsoort as string[]) ?? [], jaarlaagNow())),
      });
      installKeuzeTips(el);
      beoordelingVolgt = () => {
        taxonomie.refresh();
        norm.refresh();
      };
      wireNummering(el, () => {
        $('#f-etotal').closest<HTMLElement>('.form-group')!.hidden = !isTotaal();
        beoordelingVolgt();
      });
      for (const type of ['click', 'change', 'keyup'])
        $('#f-etotal').addEventListener(type, norm.refresh);

      const initialForm = formSnapshot(el);
      // Back from step 2 it holds the questions too.
      guardModalClose(() => !!concept || formSnapshot(el) !== initialForm);

      /** Says what is missing and shows where. */
      const missing = (text: string, field: string) => {
        el.querySelector<HTMLElement>(field)?.focus();
        toast(text, 'error');
      };

      $('#f-e-next').addEventListener('click', () => {
        const title = $<HTMLInputElement>('#f-etitle').value.trim();
        const jaarlaag = jaarlaagNow() ?? '';
        const schoolsoort = soortenNow();
        const nu = norm.read();
        const tax = taxonomie.read() ?? 'rtti';
        const mode = chosenNummering(el);
        const points = spinnerValue($('#f-etotal'));
        const vakken = vakkenNow();
        if (!title || !(points >= 1))
          return missing('Vul alle velden in.', title ? '#f-etotal input' : '#f-etitle');
        if (!schoolsoort.length) return missing('Selecteer een schoolsoort.', '.ss-btn:enabled');
        if (!jaarlaag) return missing('Selecteer een jaarlaag.', '.jl-btn:enabled');
        if (vakControls && !vakken.length) return missing(VAK_MISSING, '.vak-btn:enabled');
        if (!groepen.ok()) return missing(GROEPEN_MISSING, '.groepen-list input:enabled');

        const { pta, diag } = chosenSoort(el);
        const eerder = concept?.vragen;
        const inOpgaven = !eerder
          ? blankQuestions(1, tax)
          : concept.taxonomie === tax
            ? eerder
            : eerder.map((q) => metNiveau(q, tax, ''));
        const opslag = mode === 'total' ? undefined : opgeslagen(tax);
        const normOpslag = normVeld(nu, undefined);
        const before = wegingBefore();
        const totaal = totalQuestions(points, punten[1], punten[2]);
        const nieuw: Exam = {
          id: concept?.exam.id ?? makeExamId(),
          title,
          jaarlaag,
          schoolsoort,
          ...(vakken.length ? { vakken } : {}),
          groepen: groepen.read(),
          n_term: nTermVeld(nu, 1),
          ...(normOpslag ? { norm: normOpslag } : {}),
          ...(opslag ? { taxonomie: opslag } : {}),
          weging_se: spinnerValue($('#f-eweging-se')),
          periode: chosenPeriode(el),
          ...kindFields(diag, pta, spinnerValue(wegingEl)),
          structureMode: mode,
          questions: mode === 'total' ? totaal : numbered(inOpgaven, mode),
          obs_ids: concept?.exam.obs_ids ?? [],
        };
        showExamEditor(nieuw, {
          year: toetsYear,
          afterSave,
          terug: (now) =>
            openNewExamModal(toetsYear, afterSave, {
              exam: now,
              vragen:
                mode === 'total'
                  ? eerder && inOpgaven
                  : mode === 'seq'
                    ? withOpgaven(now.questions, inOpgaven)
                    : now.questions,
              totaal: mode === 'total' ? now.questions : concept?.totaal,
              vakFromJaarlaag,
              wegingBefore: before,
              norm: nu,
              normGekozen: norm.gekozen(),
              taxonomie: tax,
            }),
        });
      });
    },
  });
}
