// SPDX-License-Identifier: AGPL-3.0-or-later

// The question table of Toets bewerken, a new test and an attempt (design spec 4.11; M5 decisions
// 58, 59, 66, 67 and 73): the questions per opgave with Punten, Type, RTTI, Bonus / diag and
// Onderwerpen (step M5.8), the
// actions that number everything through, and a bar that changes several questions at once.

import { showCardMenu, type MenuItem } from '../components/card-menu';
import { confirmDialog } from '../components/dialog';
import { opgaveSummary } from '../domain/exam-info';
import { formatNumber, parseDecimalLoose } from '../domain/format';
import { nextQuestionId } from '../domain/ids';
import { maxRefusal } from '../domain/question-locks';
import { metOnderwerpen } from '../domain/onderwerp-keuze';
import {
  addOpgave,
  addQuestion,
  freshQuestion,
  MAX_OPGAVEN,
  MAX_PUNTEN,
  mergeWithPrevious,
  type NumberedQuestion,
  opgavenOf,
  questionLabels,
  removeQuestion,
  splitFrom,
} from '../domain/question-structure';
import { metNiveau, niveauVan, TAXONOMIEEN, type TaxonomieKeuze } from '../domain/taxonomie';
import type { QuestionKind } from '../domain/types';
import { toast } from '../shell/toast';
import { ICONS } from '../utils/icons';
import { type OnderwerpBron, wireOnderwerpen } from './toets-edit-onderwerpen';
import {
  HOOGSTENS,
  niveauKeuzes,
  opgaveRow,
  type PuntenGrens,
  questionRow,
  SOORT_KEUZES,
  syncRow,
  TYPE_KEUZES,
  typeOf,
} from './toets-edit-row';

const QUESTION_ADDED =
  'Er zijn al scores ingevoerd voor deze toets. Een toegevoegde vraag kan achteraf niet meer worden verwijderd. Wil je doorgaan?';

/** The table, for `wireVragen`. */
export const VRAGEN_HTML = `<div class="questions-scroll">
      <table class="questions-table" aria-label="Vragen">
        <thead><tr>
          <th class="q-keuze"><input type="checkbox" id="q-alles" aria-label="Alle vragen kiezen" /></th>
          <th>Vraag</th>
          <th>Punten</th>
          <th>Type</th>
          <th id="q-niveau-kop"></th>
          <th title="Normaal, Bonus of Diagnostisch">Bonus / diag</th>
          <th>Onderwerpen</th>
          <th class="q-acties" aria-label="Acties"></th>
        </tr></thead>
      </table>
      <div class="q-onder">
        <button type="button" class="btn btn--secondary btn--sm" id="f-addq">+ Vraag</button>
        <button type="button" class="btn btn--secondary btn--sm" id="f-addo">+ Opgave</button>
        <span class="muted" id="q-vol" hidden>${HOOGSTENS}</span>
      </div>
    </div>
    <div class="q-balk" id="q-balk" role="region" aria-label="Gekozen vragen" hidden>
      <span class="q-balk__tekst" id="q-balk-tekst" aria-live="polite"></span>
      <button type="button" class="q-balk__knop" data-bulk="punten" aria-haspopup="menu">Punten…</button>
      <button type="button" class="q-balk__knop" data-bulk="type" aria-haspopup="menu">Type…</button>
      <button type="button" class="q-balk__knop" data-bulk="niveau" aria-haspopup="menu"></button>
      <button type="button" class="q-balk__knop" data-bulk="soort" aria-haspopup="menu">Bonus / diag…</button>
      <button type="button" class="q-balk__knop" data-bulk="onderwerp" aria-haspopup="dialog" aria-expanded="false">Onderwerp…</button>
      <button type="button" class="q-balk__knop" data-bulk="wis" aria-label="Keuze wissen" title="Keuze wissen">✕</button>
    </div>`;

export interface VragenOpties {
  mode: string;
  /** null: one that this app does not know; its levels stay as they are. */
  taxonomie: TaxonomieKeuze | null;
  hasScores: boolean;
  /** The highest score entered per question id: no maximum goes below it (decision 11). */
  highest: Readonly<Record<string, number>>;
  /** Asks before a change of the maximum or soort of a question that may have scores. */
  mayChange: (q: NumberedQuestion) => Promise<boolean>;
  onderwerpen: OnderwerpBron;
  /** After every change. */
  onChange: () => void;
}

export interface VragenControls {
  /** The questions as they are now; a later change does not reach the list. */
  read(): NumberedQuestion[];
  /** Another taxonomie: the questions have no level any more (M6 decision 69). */
  zetTaxonomie(nu: TaxonomieKeuze): void;
}

/**
 * Wires the table in `root`. The questions stay as they are given until the user changes them: an
 * exam that skips an opgave shows so (M5.7b).
 */
export function wireVragen(
  root: HTMLElement,
  given: readonly NumberedQuestion[],
  o: VragenOpties,
): VragenControls {
  const { mode, hasScores, highest } = o;
  const seq = mode === 'seq';
  let questions = [...given];
  let { taxonomie } = o;
  // Ids that the exam had when the window opened: a colleague may enter scores for them meanwhile,
  // so a deleted id is never handed out again (review 10 m4).
  const opened = new Map(given.map((q) => [q.id, q]));
  const chosen = new Set<string>();

  const $ = <T extends HTMLElement = HTMLElement>(sel: string) => root.querySelector<T>(sel)!;
  const table = $('.questions-table');
  const all = $<HTMLInputElement>('#q-alles');
  const balk = $('#q-balk');

  /** 0 to 10, a higher one that is stored stays, and never below a score that is entered. */
  const grens = (q: NumberedQuestion): PuntenGrens => {
    const stored = opened.get(q.id)?.max_points;
    return {
      min: Math.min(Math.ceil(highest[q.id] ?? 0), stored ?? 0),
      max: Math.max(MAX_PUNTEN, stored ?? 0),
    };
  };
  const rowOf = (i: number) => table.querySelector<HTMLElement>(`tr.q-rij[data-qi="${i}"]`);
  const labels = () => questionLabels(questions, mode);

  function showChosen(): void {
    const names = labels().filter((_, i) => chosen.has(questions[i]!.id));
    table.querySelectorAll<HTMLElement>('tr.q-rij').forEach((tr) => {
      const on = chosen.has(questions[Number(tr.dataset.qi)]!.id);
      tr.classList.toggle('q-rij--gekozen', on);
      tr.querySelector<HTMLInputElement>('.q-kies')!.checked = on;
    });
    all.checked = names.length === questions.length;
    all.indeterminate = names.length > 0 && !all.checked;
    balk.hidden = names.length === 0;
    $('#q-balk-tekst').textContent = names.length
      ? `${names.length} ${names.length === 1 ? 'vraag' : 'vragen'} gekozen: ${names.join(', ')}`
      : '';
  }

  /** The column and the button of the bar have the name of the taxonomie; Geen has none (decision 60). */
  function showTaxonomie(): void {
    const naam = taxonomie && niveauKeuzes(taxonomie).length ? TAXONOMIEEN[taxonomie].naam : '';
    const kop = $('#q-niveau-kop');
    const knop = $('[data-bulk="niveau"]');
    kop.hidden = knop.hidden = !naam;
    kop.textContent = naam;
    knop.textContent = `${naam}…`;
  }

  /** Draws the table again; the focus goes to `focus`. */
  function draw(focus?: string): void {
    const opgaven = opgavenOf(questions, mode);
    const full = opgaven.length >= MAX_OPGAVEN;
    const names = labels();
    showTaxonomie();
    const kolommen = niveauKeuzes(taxonomie).length ? 8 : 7;
    for (const id of chosen) if (!questions.some((q) => q.id === id)) chosen.delete(id);
    table.querySelectorAll('tbody').forEach((b) => b.remove());
    opgaven.forEach((opgave, n) => {
      const body = document.createElement('tbody');
      const own = questions.slice(opgave.start, opgave.end);
      body.innerHTML =
        (seq ? '' : opgaveRow(opgave, own, opgaven[n - 1], kolommen)) +
        own
          .map((q, k) =>
            questionRow(q, opgave.start + k, {
              label: names[opgave.start + k]!,
              grens: grens(q),
              hasScores,
              highest,
              chosen: chosen.has(q.id),
              seq,
              first: k === 0,
              full,
              only: questions.length === 1,
              taxonomie,
            }),
          )
          .join('');
      table.append(body);
    });
    const addOpg = $<HTMLButtonElement>('#f-addo');
    addOpg.hidden = seq;
    addOpg.disabled = full;
    addOpg.title = full ? HOOGSTENS : '';
    $('#q-vol').hidden = !full || seq;
    questions.forEach((_, i) => onderwerpen.teken(i));
    showChosen();
    o.onChange();
    if (!focus) return;
    // The button that was used can be off now (one vraag left, 20 opgaven).
    const next = root.querySelector<HTMLElement>(focus);
    (next && !next.matches(':disabled') ? next : $('#f-addq')).focus();
  }

  /** Shows question `i` again after a change of its values. */
  function sync(i: number): void {
    const q = questions[i]!;
    const tr = rowOf(i);
    if (tr) syncRow(tr, q, grens(q), taxonomie);
    const som = tr?.parentElement?.querySelector('.q-kop__som');
    const own = opgavenOf(questions, mode).find((x) => i >= x.start && i < x.end);
    if (som && own) som.textContent = opgaveSummary(questions.slice(own.start, own.end));
    o.onChange();
  }

  const put = (i: number, q: NumberedQuestion) => {
    questions[i] = q;
    sync(i);
  };

  // A link says nothing about a score: it never asks (M5 decision 70).
  const onderwerpen = wireOnderwerpen(o.onderwerpen, {
    vragen: () => questions,
    rij: rowOf,
    label: (i) => labels()[i]!,
    zet: (i, ids) => {
      questions[i] = metOnderwerpen(questions[i]!, ids);
      onderwerpen.teken(i);
      o.onChange();
    },
  });

  async function setPunten(i: number, wanted: number): Promise<void> {
    const q = questions[i];
    if (!q) return;
    const { min, max } = grens(q);
    const n = Math.min(max, Math.max(min, Math.round(wanted)));
    if (Number.isNaN(n) || n === q.max_points) {
      if (wanted < min) toast(maxRefusal(highest, q.id, wanted) ?? '', 'info');
      return sync(i);
    }
    if (!(await o.mayChange(q))) return sync(i);
    if (wanted < min) toast(maxRefusal(highest, q.id, wanted) ?? '', 'info');
    put(i, { ...questions[i]!, max_points: n });
  }

  const setNiveau = (i: number, letter: string) => {
    if (taxonomie) put(i, metNiveau(questions[i]!, taxonomie, letter));
  };

  function setType(i: number, value: string): void {
    const q: NumberedQuestion = { ...questions[i]! };
    if (value === 'open') {
      delete q.type;
      delete q.opties;
    } else {
      q.type = 'mc';
      q.opties = Number(value);
    }
    put(i, q);
  }

  async function setSoort(i: number, value: string): Promise<void> {
    const q = questions[i]!;
    if ((q.kind ?? 'normal') === value) return;
    if (!(await o.mayChange(q))) return sync(i);
    const next: NumberedQuestion = { ...questions[i]!, kind: value as QuestionKind };
    // Back to a question without the field, as it was stored.
    if (value === 'normal' && !opened.get(q.id)?.kind) delete next.kind;
    put(i, next);
  }

  /** After scores a new question asks first: it cannot be removed again. */
  const mayAdd = async () =>
    !hasScores || (await confirmDialog(QUESTION_ADDED, { okLabel: 'Doorgaan' }));
  const fresh = (after: number) =>
    freshQuestion(
      nextQuestionId([...questions, ...[...opened.keys()].map((id) => ({ id }))]),
      questions[after],
      taxonomie ?? 'geen',
    );
  const show = (i: number) => rowOf(i)?.scrollIntoView({ block: 'nearest' });

  async function add(after: number, focus: (added: number) => string): Promise<void> {
    if (!(await mayAdd())) return;
    questions = addQuestion(questions, after, fresh(after), mode);
    draw(focus(after + 1));
    show(after + 1);
  }

  table.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
    if (!btn || btn.disabled) return;
    const i = Number((btn.closest('tr.q-rij') as HTMLElement | null)?.dataset.qi ?? btn.dataset.qi);
    const q = questions[i];
    if (!q) return;
    if (btn.matches('.spin-minus')) void setPunten(i, q.max_points - 1);
    else if (btn.matches('.spin-plus')) void setPunten(i, q.max_points + 1);
    else if (btn.matches('.q-niveau')) setNiveau(i, btn.dataset.v!);
    else if (btn.matches('.q-soort')) void setSoort(i, btn.dataset.v!);
    else if (btn.matches('.q-ow__plus'))
      onderwerpen.kies(btn, [i], `Onderwerp kiezen voor vraag ${labels()[i]!}`);
    else if (btn.matches('.q-split')) {
      questions = splitFrom(questions, i, mode);
      draw(`.q-samen[data-qi="${i}"]`);
    } else if (btn.matches('.q-samen')) {
      questions = mergeWithPrevious(questions, i, mode);
      draw(`tr.q-rij[data-qi="${i}"] .q-split`);
    } else if (btn.matches('.q-erbij')) void add(i, (added) => `.q-erbij[data-qi="${added}"]`);
    else if (btn.matches('.qi-del')) {
      questions = removeQuestion(questions, i, mode);
      draw(`tr.q-rij[data-qi="${Math.min(i, questions.length - 1)}"] .qi-del`);
    }
  });

  table.addEventListener('change', (e) => {
    const field = e.target as HTMLInputElement | HTMLSelectElement;
    if (field === all) {
      for (const q of questions) if (all.checked) chosen.add(q.id);
      if (!all.checked) chosen.clear();
      showChosen();
      return;
    }
    const i = Number((field.closest('tr.q-rij') as HTMLElement | null)?.dataset.qi);
    const q = questions[i];
    if (!q) return;
    if (field.matches('.q-kies')) {
      if ((field as HTMLInputElement).checked) chosen.add(q.id);
      else chosen.delete(q.id);
      showChosen();
    } else if (field.matches('.q-type')) setType(i, field.value);
    else if (field.matches('.spin-val')) void setPunten(i, parseDecimalLoose(field.value));
  });

  table.addEventListener('keydown', (e) => {
    const field = e.target as HTMLElement;
    const step = { ArrowUp: 1, ArrowDown: -1 }[e.key];
    if (!step || !field.matches('.spin-val')) return;
    e.preventDefault();
    const i = Number((field.closest('tr.q-rij') as HTMLElement).dataset.qi);
    void setPunten(i, questions[i]!.max_points + step);
  });

  /** The new row at the end, the buttons under it and why "+ Opgave" is off. */
  const showEnd = () => $('.q-onder').scrollIntoView({ block: 'nearest' });
  $('#f-addq').addEventListener('click', async () => {
    await add(questions.length - 1, () => '#f-addq');
    showEnd();
  });
  $('#f-addo').addEventListener('click', async () => {
    if (!(await mayAdd())) return;
    questions = addOpgave(questions, fresh(questions.length - 1), mode);
    draw('#f-addo');
    showEnd();
  });

  // ── Several questions at once ────────────────────────────────────────────

  const picked = () => questions.flatMap((q, i) => (chosen.has(q.id) ? [i] : []));

  /** Asks (once per window) for a change of the maximum or soort of `rows`. */
  async function allow(rows: readonly number[]): Promise<boolean> {
    for (const i of rows) if (!(await o.mayChange(questions[i]!))) return false;
    return true;
  }

  async function punten(n: number): Promise<void> {
    const fits = (i: number) => {
      const { min, max } = grens(questions[i]!);
      return n >= min && n <= max;
    };
    const rows = picked().filter((i) => questions[i]!.max_points !== n);
    const names = labels();
    const kept = rows.filter((i) => !fits(i)).map((i) => names[i]!);
    const change = rows.filter(fits);
    if (change.length && !(await allow(change))) return;
    for (const i of change) put(i, { ...questions[i]!, max_points: n });
    if (kept.length)
      toast(
        `Het maximum van ${kept.join(', ')} blijft zoals het was: er is al een hogere score ingevoerd.`,
        'info',
      );
  }

  async function soort(value: string): Promise<void> {
    const rows = picked().filter((i) => (questions[i]!.kind ?? 'normal') !== value);
    if (rows.length && !(await allow(rows))) return;
    for (const i of rows) await setSoort(i, value);
  }

  balk.addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-bulk]');
    if (!btn) return;
    const what = btn.dataset.bulk;
    if (what === 'wis') {
      chosen.clear();
      showChosen();
      all.focus();
      return;
    }
    if (what === 'onderwerp') {
      const rows = picked();
      const naam = rows.length === 1 ? `vraag ${labels()[rows[0]!]!}` : `${rows.length} vragen`;
      onderwerpen.kies(btn, rows, `Onderwerp kiezen voor ${naam}`);
      return;
    }
    /** The choices, with a tick at the one that every chosen question has. */
    const items = (
      keuzes: readonly (readonly [string, string])[],
      now: (q: NumberedQuestion) => string,
      run: (value: string) => unknown,
    ): MenuItem[] =>
      keuzes.map(([value, label]) => ({
        icon: picked().every((i) => now(questions[i]!) === value) ? ICONS.check : '',
        label,
        run: () => {
          run(value);
          btn.focus();
        },
      }));
    const each = (set: (i: number, value: string) => void) => (value: string) =>
      picked().forEach((i) => set(i, value));
    void showCardMenu(
      btn,
      what === 'punten'
        ? items(
            Array.from({ length: 11 }, (_, n) => [
              String(n),
              `${formatNumber(n)} ${n === 1 ? 'punt' : 'punten'}`,
            ]),
            (q) => String(q.max_points),
            (v) => punten(Number(v)),
          )
        : what === 'type'
          ? items(TYPE_KEUZES, typeOf, each(setType))
          : what === 'niveau'
            ? items(niveauKeuzes(taxonomie), (q) => niveauVan(q, taxonomie), each(setNiveau))
            : items(SOORT_KEUZES, (q) => q.kind ?? 'normal', soort),
    );
  });

  draw();
  return {
    read: () => [...questions],
    zetTaxonomie: (nu) => {
      taxonomie = nu;
      questions = questions.map((q) => metNiveau(q, nu, ''));
      draw();
    },
  };
}
