// SPDX-License-Identifier: AGPL-3.0-or-later

// The norm of the toets in Scores invoeren (M6 decision 61, board 159 A): a cijferbepaling with one
// field stands in the header; Cesuur and two marks have a button that opens a bar under it, so the
// grades stay in sight. Which cijferbepaling it is, is chosen in Toets bewerken.

import { reportSave } from '../../components/button';
import { formatNTerm, formatNumber, parseDecimalLoose } from '../../domain/format';
import { calcResults } from '../../domain/grades';
import {
  marks,
  METHODEN,
  metWaarde,
  NIVEAU_NAAM,
  type NormKeuze,
  normKeuze,
  normKort,
  type NormPlek,
  normUitleg,
  VELDEN,
} from '../../domain/norm-keuze';
import type { Exam, Niveau } from '../../domain/types';
import { Store } from '../../store';
import { keuzesOpen, LATER } from '../../utils/beoordeling';
import { esc } from '../../utils/html';
import { spinnerValue, wireSpinners } from '../../utils/spinners';
import { saveNTerm, saveWaarde } from './nterm';
import { REMOTE_FLASH_COLOR, REMOTE_FLASH_MS } from './session';

/** The N-term with one mark: the box in the header as it always was. */
const NTERM_ID = 'sc-nterm';

/** Of two marks the good one still counts (M6 decision 75). */
const KAPOT_UITLEG = 'Een cijfer kan daardoor ontbreken.';

const heeftBalk = (k: NormKeuze) => !!k.methode && (!!k.apart || VELDEN[k.methode].length > 1);
/** Shown and not to be changed: a gast, or a norm that the users cannot choose yet (decision 66). */
const opSlot = (exam: Exam) => Store.isGast() || (!!exam.norm && !keuzesOpen());

const waardeVan = (k: NormKeuze, { niveau, waarde }: Omit<NormPlek, 'methode'>) =>
  (niveau ? k.per[niveau]! : k.een)[waarde];

/** The value as its field shows it. */
const getoond = (sp: HTMLElement, value: number) =>
  (Number(sp.dataset.fine ?? sp.dataset.step) < 1 ? formatNTerm(value) : formatNumber(value)) +
  (sp.dataset.suffix ?? '');

/** `kop`: in the header, that names the cijferbepaling itself. */
function velden(k: NormKeuze, niveau: Niveau | null, dicht: boolean, kop = false): string {
  const methode = k.methode!;
  return VELDEN[methode]
    .map(({ waarde, voor, naam = METHODEN[methode], step, min, max, fine, suffix = '' }) => {
      const value = waardeVan(k, { niveau, waarde });
      const nTerm = methode === 'nterm' && !niveau;
      const label = niveau ? `${NIVEAU_NAAM[niveau]} ${naam}` : naam;
      const tekst = nTerm || (fine ?? step) >= 1 ? formatNumber(value) : formatNTerm(value);
      const uit = dicht ? ' disabled' : '';
      return `${voor && !kop ? `<span class="sc-norm__voor">${voor}</span>` : ''}<span class="num-spinner spinner-wrap-sm${dicht ? ' spinner-disabled' : ''}" id="${nTerm ? NTERM_ID : `sc-norm-${niveau ?? 'een'}-${waarde}`}"
          data-waarde="${waarde}" data-niveau="${niveau ?? ''}"
          data-val="${esc(String(value))}" data-step="${step}" data-min="${min}" data-max="${max}"${fine ? ` data-fine="${fine}"` : ''}${suffix ? ` data-suffix="${suffix}"` : ''}>
          <button type="button" class="spin-btn spin-minus" aria-label="${label} lager"${uit}>&minus;</button>
          <input class="spin-val" aria-label="${label}" value="${esc(tekst + suffix)}"${uit} />
          <button type="button" class="spin-btn spin-plus" aria-label="${label} hoger"${uit}>+</button>
        </span>`;
    })
    .join('');
}

const slotTitel = (exam: Exam) => (exam.norm && !keuzesOpen() ? ` title="${LATER}"` : '');

/** In the header, where the N-term always was. */
export function normKopHtml(exam: Exam): string {
  const k = normKeuze(exam);
  if (!k.methode) return `<span class="sc-nterm" title="${KAPOT_UITLEG}">${normKort(k)}</span>`;
  if (!heeftBalk(k))
    return `<span class="sc-nterm"${slotTitel(exam)}>${METHODEN[k.methode]}
        ${velden(k, null, opSlot(exam), true)}
      </span>`;
  return `<button type="button" class="btn btn--secondary btn--sm sc-norm-knop" id="sc-norm-knop"
        aria-expanded="false" aria-controls="sc-norm-balk"><span id="sc-norm-kort">${esc(normKort(k))}</span>
        <span aria-hidden="true">▾</span></button>`;
}

/** The bar under the header; empty when the norm stands in the header. */
export function normBalkHtml(exam: Exam): string {
  const k = normKeuze(exam);
  if (!heeftBalk(k)) return '';
  const lijnen = marks(k).map(
    ({ niveau }) => `<div class="sc-norm__lijn">
        ${niveau ? `<b>${NIVEAU_NAAM[niveau]}</b>` : ''}
        ${velden(k, niveau, opSlot(exam))}
        <span class="sc-norm__uit" aria-live="polite"></span>
      </div>`,
  );
  return `<div id="sc-norm-balk" class="sc-norm" role="region" aria-label="Norm"${slotTitel(exam)} hidden>${lijnen.join('')}</div>`;
}

export interface NormOpties {
  year: string;
  /** The exam that the grids calculate with; null while they are not there. */
  active: () => Exam | null;
  /** The norm of `active` changed: every cijfer again. */
  onChange: () => void;
}

/** Wires the fields. The result takes over the norm of a colleague. */
export function wireNorm(root: HTMLElement, exam: Exam, o: NormOpties): (after: Exam) => void {
  const spinners = [...root.querySelectorAll<HTMLElement>('.num-spinner[data-waarde]')];
  const { methode } = normKeuze(exam);
  const plekVan = (sp: HTMLElement): NormPlek => ({
    methode: methode!,
    niveau: (sp.dataset.niveau || null) as Niveau | null,
    waarde: sp.dataset.waarde as NormPlek['waarde'],
  });

  const knop = root.querySelector<HTMLButtonElement>('#sc-norm-knop');
  const balk = root.querySelector<HTMLElement>('#sc-norm-balk');
  knop?.addEventListener('click', () => {
    balk!.hidden = !balk!.hidden;
    knop.setAttribute('aria-expanded', String(!balk!.hidden));
  });

  /** The texts beside the fields: of the norm that the grades have, so after the save. */
  const teksten = (nu: Exam) => {
    const k = normKeuze(nu);
    const kort = root.querySelector('#sc-norm-kort');
    if (kort) kort.textContent = normKort(k);
    const { normalMax } = calcResults(nu, {});
    const uit = root.querySelectorAll('.sc-norm__uit');
    marks(k).forEach(({ norm }, i) => {
      if (uit[i]) uit[i].textContent = normUitleg(norm, normalMax);
    });
  };
  teksten(exam);

  /** Values of which the save still runs: `active` does not have them yet (review M6.3 M1). */
  const gevraagd = new Map<HTMLElement, number>();
  const bewaar = async (sp: HTMLElement) => {
    const active = o.active();
    if (!active || opSlot(active)) return;
    const val = spinnerValue(sp);
    if (val === (gevraagd.get(sp) ?? waardeVan(normKeuze(active), plekVan(sp)))) return;
    gevraagd.set(sp, val);
    try {
      await schrijf(sp, active, val);
    } finally {
      if (gevraagd.get(sp) === val) gevraagd.delete(sp);
    }
  };
  const schrijf = async (sp: HTMLElement, active: Exam, val: number) => {
    if (sp.id === NTERM_ID) {
      if (!(await saveNTerm(sp, active, (v) => Store.setExamNTerm(active.id, v, o.year)))) return;
    } else {
      const plek = plekVan(sp);
      const save = (v: number) => Store.setExamNormWaarde(active.id, plek, v, o.year);
      const terug = () => toon(sp, waardeVan(normKeuze(active), plek));
      if (!(await saveWaarde(sp, save, terug, reportSave))) return;
      Object.assign(active, metWaarde(active, plek, val));
    }
    if (o.active() !== active) return; // built again meanwhile
    o.onChange();
    teksten(active);
  };

  function toon(sp: HTMLElement, value: number): void {
    sp.dataset.val = String(value);
    const inp = sp.querySelector<HTMLInputElement>('.spin-val')!;
    inp.value = sp.id === NTERM_ID ? formatNumber(value) : getoond(sp, value);
  }

  wireSpinners(root);
  for (const sp of spinners) {
    const inp = sp.querySelector<HTMLInputElement>('.spin-val')!;
    if (opSlot(exam)) {
      sp.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input').forEach(
        (b) => (b.disabled = true),
      );
      continue;
    }
    sp.querySelectorAll('.spin-btn').forEach((b) =>
      b.addEventListener('click', () => void bewaar(sp)),
    );
    inp.addEventListener('change', () => void bewaar(sp));
    // The arrow keys change the value without a `change` of the field.
    inp.addEventListener('keyup', (e) => {
      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') void bewaar(sp);
    });
  }

  return (after) => {
    const active = o.active();
    if (!active) return;
    const [oud, nieuw] = [normKeuze(active), normKeuze(after)];
    let changed = false;
    for (const sp of spinners) {
      const inp = sp.querySelector<HTMLInputElement>('.spin-val')!;
      const plek = plekVan(sp);
      const val = waardeVan(nieuw, plek);
      if (val === waardeVan(oud, plek)) continue;
      // The user's own input wins.
      if (document.activeElement === inp && parseDecimalLoose(inp.value) !== spinnerValue(sp))
        continue;
      Object.assign(active, metWaarde(active, plek, val));
      changed = true;
      toon(sp, val);
      inp.style.transition = 'none';
      inp.style.background = REMOTE_FLASH_COLOR;
      setTimeout(() => {
        inp.style.transition = 'background 0.6s';
        inp.style.background = '';
      }, REMOTE_FLASH_MS);
    }
    if (!changed) return;
    o.onChange();
    teksten(active);
  };
}
