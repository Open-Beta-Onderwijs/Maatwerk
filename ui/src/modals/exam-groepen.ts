// SPDX-License-Identifier: AGPL-3.0-or-later

// Groepen in a test or PO form (M3 decisions 47, 62, 72, 85; board 136): the groups of the exam's
// category, ticked for a new exam. Only ticked groups are in Scores invoeren and count. A group
// with scores for the exam (or a herkansing of it) stays ticked, and so does one whose students
// are in a projectgroep; the core refuses the same (`guard_groepen`).

import { esc } from '../components/dialog';
import { categorieHeading, inSentence, showsVak } from '../domain/categories';
import { examNumber } from '../domain/exam-info';
import {
  fittingGroups,
  newExamNumber,
  renumberFor,
  withScope,
  type ScopeChange,
} from '../domain/renumber';
import { fullName } from '../domain/ids';
import type { Exam, Group } from '../domain/types';
import {
  examCategorie,
  examVakken,
  groupFitsExam,
  sectieNaam,
  takesExam,
  vakNaam,
  vakSchool,
} from '../domain/vakken';
import { Store } from '../store';
import { ICONS } from '../utils/icons';

const SCORED = 'Deze groep heeft al scores voor deze toets en kan er niet uit.';
const PLACED = 'Leerlingen van deze groep zitten nog in een projectgroep.';
export const GROEPEN_MISSING = 'Kies minstens één groep.';

const lln = (n: number) => `${n} ${n === 1 ? 'leerling' : 'leerlingen'}`;
const groepen = (n: number) => `${n} ${n === 1 ? 'groep' : 'groepen'}`;
const students = (gs: readonly Group[]) => new Set(gs.flatMap((g) => g.student_ids)).size;

/** Where the row comes; `wireGroepen` fills it. */
export const GROEPEN_FIELD = `<section class="groepen-field" aria-labelledby="groepen-title">
      <div class="groepen-head">
        <h3 id="groepen-title">Groepen</h3>
        <span class="muted" id="groepen-count" aria-live="polite"></span>
        <span class="groepen-all">
          <button type="button" class="btn btn--text btn--sm" id="groepen-alles">Alles</button>
          <span class="muted" aria-hidden="true">·</span>
          <button type="button" class="btn btn--text btn--sm" id="groepen-niets">Niets</button>
        </span>
      </div>
      <p class="groepen-uitleg" id="groepen-uitleg"></p>
      <div class="groepen-list" id="groepen-list"></div>
    </section>`;

export interface GroepenOptions {
  year: string;
  /** The year's exams of the sectie outside the family, for the number. */
  others: readonly Exam[];
  /** Nothing is saved yet: every group is ticked, and the footer says which badge it gets. */
  fresh?: boolean;
  /** What the form chooses besides the groups; null while that is not complete. */
  scope: () => ScopeChange | null;
  /** The students with data for the exam or its family; null: unknown, so every group stays. */
  scored?: ReadonlySet<string> | null;
  /** Why the whole row is locked. */
  locked?: string | null;
  /** The badge, groups and students in the footer; `next` is disabled without a group. */
  footer?: HTMLElement | null;
  next?: HTMLButtonElement | null;
  /** After a tick. */
  onChange?: () => void;
}

export interface GroepenControls {
  /** The chosen group ids; undefined: the exam names none and nothing was ticked. */
  read(): string[] | undefined;
  /** Draws the row again after a change in the form. */
  refresh(): void;
  /** Whether the exam may be saved: a group is chosen, or it had none and there is none. */
  ok(): boolean;
}

/** The vakken of the exam's groups with scores: these stay (decision 188). */
export function scoredVakken(
  exam: Exam,
  year: string,
  scored: ReadonlySet<string> | null | undefined,
): string[] {
  if (scored === undefined) return [];
  return (Store.getGroupsSync(year) as Group[])
    .filter((g) => g.subject === exam.subject && takesExam(g, exam) && groupFitsExam(g, exam))
    .filter((g) => !scored || g.student_ids.some((s) => scored.has(String(s))))
    .flatMap((g) => (g.vak ? [g.vak] : []));
}

/**
 * The students with data for `exam` or its family; undefined without any, null when that cannot
 * be read (then every group stays).
 */
export async function scoredStudents(
  family: readonly string[],
  year: string,
): Promise<Set<string> | null | undefined> {
  try {
    const scored = await Store.studentsWithDataFor(family, year);
    return scored.size ? scored : undefined;
  } catch (e) {
    console.warn('[groepen] scores', e);
    return null;
  }
}

interface Row {
  group: Group;
  on: boolean;
  /** Why it stays ticked. */
  why: string | null;
}

export function wireGroepen(root: ParentNode, exam: Exam, o: GroepenOptions): GroepenControls {
  const all = (Store.getGroupsSync(o.year) as Group[]).filter((g) => g.subject === exam.subject);
  const users = new Map((Store.getUsersSync() ?? []).map((u) => [u.id, u]));
  const placed = new Set((exam.projectgroepen ?? []).flatMap((g) => g.student_ids.map(String)));
  /** What the user ticked or unticked, over the default. */
  const chosen = new Map<string, boolean>();
  const $ = <T extends HTMLElement = HTMLElement>(id: string) => root.querySelector<T>(`#${id}`)!;
  const list = $('groepen-list');

  const sameScope = (next: Exam) =>
    withScope({ ...exam, groepen: [] }, { vakken: examVakken(exam) }, []).vakken?.join() ===
      next.vakken?.join() &&
    String(next.jaarlaag ?? '') === String(exam.jaarlaag ?? '') &&
    next.schoolsoort?.join() === exam.schoolsoort?.join();

  /** The rows for the form as it is now, and the ids that belong to no row (a deleted group). */
  const state = (): { rows: Row[]; rest: string[]; next: Exam } | null => {
    const scope = o.scope();
    if (!scope) return null;
    const next = withScope(exam, scope, all);
    const fitting = fittingGroups(exam, next, all, o.fresh);
    const stays = sameScope(next);
    const base = new Set(
      o.fresh
        ? stays && exam.groepen
          ? exam.groepen
          : fitting.map((g) => g.id)
        : (next.groepen ?? all.filter((g) => takesExam(g, next)).map((g) => g.id)),
    );
    const known = new Set(fitting.map((g) => g.id));
    const extra = o.fresh ? [] : all.filter((g) => base.has(g.id) && !known.has(g.id));
    const rows = [...fitting, ...extra]
      .map((group): Row => {
        const has = (ids: ReadonlySet<string>) => group.student_ids.some((s) => ids.has(String(s)));
        const on = base.has(group.id);
        let why: string | null = null;
        if (on && takesExam(group, exam)) {
          if (!o.fresh && (o.scored === null || (o.scored && has(o.scored)))) why = SCORED;
          else if (stays && has(placed)) why = PLACED;
        }
        return { group, on: !!why || (chosen.get(group.id) ?? on), why };
      })
      .sort((a, b) => a.group.name.localeCompare(b.group.name, 'nl', { numeric: true }));
    const shown = new Set(rows.map((r) => r.group.id));
    return { rows, rest: o.fresh ? [] : [...base].filter((id) => !shown.has(id)), next };
  };

  const read = (): string[] | undefined => {
    const s = state();
    if (!s) return undefined;
    if (!exam.groepen && !o.fresh && !chosen.size) return undefined;
    // The exam's own order stays, so an untouched row saves what it had.
    const on = new Set([...s.rows.filter((r) => r.on).map((r) => r.group.id), ...s.rest]);
    const had = (exam.groepen ?? []).filter((id) => on.has(id));
    return [...new Set([...had, ...on])];
  };

  const ok = () => {
    const s = state();
    // A deleted group is none.
    const had = all.some((g) => exam.groepen?.includes(g.id));
    return !s || s.rows.some((r) => r.on) || (!o.fresh && !had && !chosen.size);
  };

  const card = ({ group: g, on, why }: Row) => {
    const docent = (g.docenten ?? [])
      .map((id) => users.get(id))
      .filter((u) => u !== undefined)
      .map((u) => fullName(u))
      .join(', ');
    const sub = [
      docent || 'Geen docent',
      lln(g.student_ids.length),
      ...(g.vak ? [vakNaam(g.vak)] : ['vak onbekend']),
      ...(why === SCORED ? ['heeft scores'] : why ? ['in een projectgroep'] : []),
    ].join(' · ');
    const title = o.locked ?? why ?? '';
    const off = !!(o.locked ?? why);
    const soort = ((g.schoolsoort as string[] | undefined) ?? []).join(', ');
    return `<label class="groep-pick${off ? ' groep-pick--locked' : ''}"${title ? ` title="${esc(title)}"` : ''}>
        <input type="checkbox" data-groep="${esc(g.id)}"${on ? ' checked' : ''}${off ? ' disabled' : ''} />
        <span class="groep-pick__text">
          <span class="groep-pick__head"><b>${esc(g.name)}</b>${soort ? `<span class="groep-pick__soort">${esc(soort)}</span>` : ''}</span>
          <span class="groep-pick__sub">${esc(sub)}</span>
        </span>
        ${why ? `<span class="groep-pick__lock" role="img" aria-label="Vast">${ICONS.lock}</span>` : ''}
      </label>`;
  };

  /** "Havo 4 wiskunde C": the category without groups. */
  const nothing = (next: Exam) => {
    const [school, sectie, vakken] = [vakSchool(), next.subject ?? '', examVakken(next)];
    const head = categorieHeading(school, sectie, {
      ...examCategorie({ ...next, groepen: [] }),
      vakken,
    });
    if (showsVak(school, sectie, String(next.jaarlaag ?? ''))) return head;
    return `${head} ${inSentence(vakken.length === 1 ? vakNaam(vakken[0]!) : sectieNaam(sectie))}`;
  };

  const update = (s: ReturnType<typeof state>) => {
    const on = s?.rows.filter((r) => r.on).map((r) => r.group) ?? [];
    $('groepen-count').textContent = s?.rows.length
      ? `${on.length} van ${groepen(s.rows.length)} · ${lln(students(on))}`
      : '';
    root.querySelector<HTMLElement>('.groepen-all')!.hidden =
      !!o.locked || !s?.rows.some((r) => !r.why);
    const out = o.fresh ? [] : (s?.rows.filter((r) => !r.on).map((r) => r.group.name) ?? []);
    $('groepen-uitleg').textContent = o.fresh
      ? 'De groepen die bij schoolsoort, jaarlaag en vak passen; standaard allemaal aangevinkt. Alleen aangevinkte groepen staan in Scores invoeren en tellen mee in de cijfers.'
      : [
          'De groepen die bij schoolsoort, jaarlaag en vak passen. Een groep met scores voor deze toets ligt vast.',
          ...(out.length === 1
            ? [`${out[0]} doet niet mee en staat niet in Scores invoeren.`]
            : out.length
              ? [`${out.join(', ')} doen niet mee en staan niet in Scores invoeren.`]
              : []),
        ].join(' ');
    if (o.next) o.next.disabled = !!s && !ok();
    if (!o.footer) return;
    if (!s) {
      o.footer.textContent = '';
      return;
    }
    const ids = read();
    const next = { ...s.next, ...(ids ? { groepen: ids } : {}) };
    let badge = `Badge wordt ${o.fresh ? newExamNumber(next, o.others) : ''}`;
    if (!o.fresh) {
      const r = renumberFor(
        exam,
        { ...o.scope()!, ...(ids ? { groepen: ids } : {}) },
        o.others,
        all,
      );
      badge = r.before === r.after ? `Badge ${examNumber(exam)}` : `Badge wordt ${r.after}`;
    }
    o.footer.textContent = on.length
      ? `${badge} · ${groepen(on.length)} · ${lln(students(on))}`
      : 'Eerst een groep kiezen';
  };

  const refresh = () => {
    const s = state();
    if (!s)
      list.innerHTML =
        '<p class="groepen-note">Kies eerst de schoolsoort, de jaarlaag en het vak.</p>';
    else if (!s.rows.length)
      list.innerHTML = `<p class="groepen-none" role="status">Geen groepen voor ${esc(nothing(s.next))}. Kies een andere schoolsoort, jaarlaag of vak, of maak eerst een groep aan (voorzitter of secretaris).</p>`;
    else list.innerHTML = s.rows.map(card).join('');
    update(s);
  };

  const picked = () => {
    update(state());
    o.onChange?.();
  };
  list.addEventListener('change', (e) => {
    const box = e.target as HTMLInputElement;
    if (!box.dataset.groep) return;
    chosen.set(box.dataset.groep, box.checked);
    picked();
  });
  const every = (on: boolean) => () => {
    for (const r of state()?.rows ?? []) if (!r.why) chosen.set(r.group.id, on);
    refresh();
    o.onChange?.();
  };
  $('groepen-alles').addEventListener('click', every(true));
  $('groepen-niets').addEventListener('click', every(false));
  refresh();
  return { read, refresh, ok };
}
