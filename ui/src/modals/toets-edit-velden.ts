// SPDX-License-Identifier: AGPL-3.0-or-later

// The tab Gegevens en groepen of the toets window at work: vak, groepen, soort with the wegingen,
// and periode. A new test has these fields in its step 1 (toets-nieuw.ts), so not here.

import type { ExamForm } from '../domain/exam-edit';
import { keuzesOpen } from '../utils/beoordeling';
import { nTermVeld, type NormKeuze, normKeuze, normVeld } from '../domain/norm-keuze';
import { renumberFor } from '../domain/renumber';
import { opgeslagen, type TaxonomieKeuze, taxonomieVan } from '../domain/taxonomie';
import type { Exam } from '../domain/types';
import { tweeCijfers } from '../domain/mix';
import { isTotalExam } from '../domain/total-exam';
import { examVakken } from '../domain/vakken';
import { Store } from '../store';
import { spinnerValue } from '../utils/spinners';
import {
  chosenPeriode,
  chosenSoort,
  kindFields,
  LOCKED_TITLE,
  showLockedWegingSe,
  wirePeriode,
  wireSoortKeuze,
} from './exam-fields';
import { GROEPEN_MISSING, scoredVakken, wireGroepen, type GroepenControls } from './exam-groepen';
import { wireNormBlok } from './norm-blok';
import { installKeuzeTips } from './keuze-tips';
import { VIA_ORIGINEEL, wireTaxonomie, ZONDER_VRAGEN } from './taxonomie-keuze';
import { VAK_MISSING, type VakControls, wireVakField } from './vak-field';

export interface VeldenOpties {
  year: string;
  /** The exams of the sectie outside the family, for the number. */
  others: Exam[];
  vakField: boolean;
  /** A family: what all attempts share is locked. */
  family: boolean;
  /** The students with data for this exam or an attempt (`scoredStudents`). */
  scored?: ReadonlySet<string> | null;
  /** The normal points of the questions as they are now. */
  punten: () => number;
  /** Before another taxonomie (M6 decision 69), and after it. */
  magTaxonomie: (nu: TaxonomieKeuze) => Promise<boolean>;
  onTaxonomie: (nu: TaxonomieKeuze) => void;
  onNorm: () => void;
}

type Velden = Omit<ExamForm, 'obs' | 'questions'>;

export interface VeldenControls {
  vakken(): string[];
  norm(): NormKeuze;
  /** After a change of the questions. */
  puntenGewijzigd(): void;
  read(): Velden;
  /** The vakken, groepen and number for `ids`, when one of the first two changed. */
  scope(ids: string[] | undefined): Partial<Exam>;
  /** What is missing for a save, and the field where it goes; null when nothing is. */
  missing(now: Velden): { text: string; field: string } | null;
}

export function wireVelden(el: HTMLElement, withVak: Exam, o: VeldenOpties): VeldenControls {
  const $ = (sel: string) => el.querySelector<HTMLElement>(sel);
  const groups = () => Store.getGroupsSync(o.year);
  const vakControls: VakControls | null =
    o.vakField && !o.family
      ? wireVakField(el, withVak, {
          others: o.others,
          groups: groups(),
          groepen: () => groepen.read(),
          fixed: scoredVakken(withVak, o.year, o.scored),
          onChange: () => groepen.refresh(),
        })
      : null;
  const vakken = () => vakControls?.read() ?? examVakken(withVak);
  const groepen: GroepenControls = wireGroepen(el, withVak, {
    year: o.year,
    others: o.others,
    scope: () => {
      const now = vakken();
      return vakControls && !now.length ? null : { vakken: now };
    },
    scored: o.scored,
    locked: o.family ? LOCKED_TITLE : null,
    onChange: () => vakControls?.update(),
  });

  const wegingEl = $('#f-eweging2')!;
  const wegingSeEl = $('#f-eweging-se2')!;
  const diagNote = (diag: boolean) => {
    $('#f-diag-note')!.hidden = !diag;
  };
  if (o.family) {
    showLockedWegingSe(wegingSeEl, withVak.type === 'pta');
    diagNote(!!withVak.diagnostic);
  } else {
    wireSoortKeuze(el, { weging: wegingEl, wegingSe: wegingSeEl, onChange: diagNote });
    wirePeriode(el);
  }

  const taxonomie = wireTaxonomie(el, {
    begin: taxonomieVan(withVak),
    open: keuzesOpen(),
    slot: () => (withVak.parent_id ? VIA_ORIGINEEL : isTotalExam(withVak) ? ZONDER_VRAGEN : null),
    mag: o.magTaxonomie,
    onChange: o.onTaxonomie,
  });
  const norm = wireNormBlok(el, {
    begin: normKeuze(withVak, o.punten()),
    nTermId: 'f-enterm2',
    open: keuzesOpen(),
    niveaus: () => tweeCijfers(withVak.schoolsoort ?? [], withVak.jaarlaag),
    punten: o.punten,
    onChange: o.onNorm,
  });

  installKeuzeTips(el);
  return {
    vakken,
    norm: norm.read,
    puntenGewijzigd: norm.refresh,
    read: () => {
      const { pta, diag } = chosenSoort(el);
      const gekozen = taxonomie.read();
      return {
        title: el.querySelector<HTMLInputElement>('#f-etitle2')!.value.trim(),
        n_term: nTermVeld(norm.read(), withVak.n_term),
        norm: normVeld(norm.read(), withVak.norm),
        taxonomie: gekozen ? opgeslagen(gekozen) : withVak.taxonomie,
        soort: kindFields(diag, pta, spinnerValue(wegingEl)),
        weging_se: spinnerValue(wegingSeEl),
        periode: chosenPeriode(el),
        vakken: vakControls?.read(),
        groepen: groepen.read(),
      };
    },
    scope: (ids) => {
      if (vakControls) return vakControls.change();
      if (!ids) return {};
      const change = { vakken: examVakken(withVak), groepen: ids };
      const { volgnummer } = renumberFor(withVak, change, o.others, groups());
      return { groepen: ids, volgnummer };
    },
    missing: (now) => {
      if (!now.title || isNaN(now.n_term))
        return {
          text: 'Vul alle velden in en zorg voor minstens één vraag.',
          field: now.title ? '#f-enterm2 input' : '#f-etitle2',
        };
      if (vakControls && !now.vakken?.length)
        return { text: VAK_MISSING, field: '.vak-btn:enabled' };
      if (!o.family && !groepen.ok())
        return { text: GROEPEN_MISSING, field: '.groepen-list input:enabled' };
      return null;
    },
  };
}
