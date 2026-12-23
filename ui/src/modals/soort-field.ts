// SPDX-License-Identifier: AGPL-3.0-or-later

// The Schoolsoort field of a new test and a PO (M3 decision 62, board 136): one category, so one
// choice; schoolsoorten that the sectie combines are one choice ("Vwo & gymnasium").

import { esc } from '../components/dialog';
import { soortOptions, type SoortOption } from '../domain/categories';
import { SCHOOLSOORTEN } from '../domain/schoolsoort';
import type { Exam, Group } from '../domain/types';
import { vakSchool } from '../domain/vakken';
import { Store } from '../store';

const groupsOf = (sectie: string, year: string): Group[] =>
  (Store.getGroupsSync(year) as Group[]).filter((g) => g.subject === sectie);

const keyOf = (o: SoortOption) => o.soorten.join('+');

const buttonsOf = (root: ParentNode) => [
  ...root.querySelectorAll<HTMLButtonElement>('.soort-field .ss-btn'),
];

/** The choices for `exam` and the one it has (its stored soorten may be fewer: a combination). */
function choices(exam: Pick<Exam, 'subject' | 'schoolsoort'>, year: string) {
  const sectie = exam.subject ?? '';
  const own = exam.schoolsoort ?? [];
  const school: string[] = Store.getSchoolSync().schoolsoort ?? [];
  const offered = SCHOOLSOORTEN.filter((s) => !school.length || school.includes(s));
  const mixes = groupsOf(sectie, year).map((g) => (g.schoolsoort as string[] | undefined) ?? []);
  const options = soortOptions(vakSchool(), sectie, offered, [own, ...mixes]);
  // Its soorten, else the combination they are in.
  const [mine] = soortOptions(vakSchool(), sectie, [], [own]);
  return { options, selected: mine ? keyOf(mine) : null };
}

/** The field; `locked` (a reason) disables it. */
export function soortFieldHtml(
  exam: Pick<Exam, 'subject' | 'schoolsoort'>,
  year: string,
  locked: string | null = null,
): string {
  const { options, selected } = choices(exam, year);
  const buttons = options.map((o) => {
    const on = keyOf(o) === selected;
    return `<button type="button" class="tog-btn tog-btn--control ss-btn exam-chip${on ? ' selected' : ''}${locked ? ' tog-btn-disabled' : ''}" data-ss="${esc(keyOf(o))}"${o.mix ? ' data-mix="1"' : ''} aria-pressed="${on}"${locked ? ' disabled' : ''}>${esc(o.label)}</button>`;
  });
  return `
      <div class="u-flex-none u-mb-0 form-group soort-field"${locked ? ` title="${esc(locked)}"` : ''}>
        <label>Schoolsoort</label>
        <div class="exam-chips">${buttons.join('')}</div>
      </div>`;
}

/** The chosen schoolsoorten: those the exam has while its own choice stands; [] without one. */
export function readSoorten(
  root: ParentNode,
  exam: Pick<Exam, 'subject' | 'schoolsoort'>,
  year: string,
): string[] {
  const key = buttonsOf(root).find((b) => b.classList.contains('selected'))?.dataset.ss;
  if (!key) return [];
  return key === choices(exam, year).selected ? [...(exam.schoolsoort ?? [])] : key.split('+');
}

/** One choice at a time; `onChange` after each. */
export function wireSoortField(root: ParentNode, onChange: () => void): void {
  const btns = buttonsOf(root);
  for (const b of btns)
    b.addEventListener('click', () => {
      for (const x of btns) {
        x.classList.toggle('selected', x === b);
        x.setAttribute('aria-pressed', String(x === b));
      }
      onChange();
    });
}

/** A choice that only groups with several soorten have is off in a jaarlaag without them. */
export function followJaarlaag(
  root: ParentNode,
  sectie: string,
  year: string,
  jaarlaag: string | null,
): void {
  for (const b of buttonsOf(root)) {
    if (!b.dataset.mix || b.closest('.soort-field[title]')) continue;
    const [own] = soortOptions(vakSchool(), sectie, [], [b.dataset.ss!.split('+')]);
    const off =
      !!jaarlaag &&
      !b.classList.contains('selected') &&
      !groupsOf(sectie, year).some((g) => {
        const [its] = soortOptions(
          vakSchool(),
          sectie,
          [],
          [(g.schoolsoort as string[] | undefined) ?? []],
        );
        return String(g.jaarlaag) === jaarlaag && !!its && !!own && keyOf(its) === keyOf(own);
      });
    b.disabled = off;
    b.classList.toggle('tog-btn-disabled', off);
    b.title = off ? `Geen ${own!.label.toLowerCase()}-groepen in jaarlaag ${jaarlaag}` : '';
  }
}
