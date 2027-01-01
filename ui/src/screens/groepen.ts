// SPDX-License-Identifier: AGPL-3.0-or-later

// SCREEN: Groepen. Group cards side by side per category, shaped like the exam
// cards (F-09, F-35, step 46): name with the schoolsoort pill and the actions on
// top; the first names (two lines at most) with the distribution of the
// averages top right; "<docent> · <n> leerlingen" with the mean ± SD and %
// onvoldoende at the bottom. Upper school: Rapport and SE fade into each other
// (decision 97, the shared card clock). No trend per group.

import { countText } from '../domain/format';
import { ICONS } from '../utils/icons';
import {
  cardMenuButton,
  closeCardMenu,
  isCardMenuOpen,
  showCardMenu,
} from '../components/card-menu';
import { h } from '../utils/dom';
import { esc } from '../utils/html';
import { groupsYear, yearSelects } from '../shell/year-selects';
import {
  getJaarlagFilter,
  getTabFilter,
  setTabSoorten,
  getAdminSubjectFilter,
} from '../shell/filter-bar';
import { houdPassend } from '../utils/krap';
import { applyStyleData } from '../utils/style-data';
import { vakNumbers } from '../services/vak-numbers';
import { Store } from '../store';
import { perfSpan } from '../utils/perf';
import { openGroupStudentsModal, openJaarlaagOverview } from '../modals/group-overview';
import { arrangeCards, cohortCardNumbers, cohortsOf, type Cohort } from '../domain/cohorts';
import { groupDistHtml, groupStatsHtml } from './cards/card-html';
import { startSwapClock } from './cards/swap-clock';
import { emptyBySearchHtml, matchesQuery, searchQuery } from './cards/search';
import { countOfText, emptyByFiltersHtml, setFilterCount } from './cards/item-card';
import { sectionHtml, shownOfText, wireSections } from './cards/category-section';
import { categorySections, countBy, groupPlace, placeKey } from '../domain/category-sections';
import { skelLine } from '../components/skeleton';
import { filterGroups } from './groepen/filter';

import { deleteGroup, openGroupModal } from '../modals/groep-edit';
import { openGroupAssignmentCSVImport, openGroupCSVImport } from '../modals/groep-import';

interface Group {
  id: string;
  name: string;
  subject?: string;
  vak?: string;
  jaarlaag?: string | number;
  schoolsoort?: string[];
  docenten?: string[];
  student_ids: string[];
}

interface Person {
  id: string;
  voornaam?: string;
  tussenvoegsel?: string;
  achternaam?: string;
}

export function renderGroepen(): Promise<void> {
  const cfg = Store.getConfigSync() as { activeYear: string };
  const years: string[] = [...(Store.listYearsSync() as string[])];
  if (!years.includes(cfg.activeYear)) years.unshift(cfg.activeYear);

  const currentYear = yearSelects().groupsYear.getValue() || cfg.activeYear;
  yearSelects().groupsYear.setOptions(years.map((y) => ({ value: y, label: y })));
  yearSelects().groupsYear.setValue(years.includes(currentYear) ? currentYear : years[0]!);

  const isAdmin = Store.isAdminActive() as boolean;
  const btnAdd = document.getElementById('btn-add-group') as HTMLButtonElement;
  const btnImport = document.getElementById('btn-import-groups') as HTMLButtonElement;
  const btnImportAssignment = document.getElementById(
    'btn-import-group-assignment',
  ) as HTMLButtonElement;
  btnAdd.classList.toggle('hidden', !isAdmin);
  btnImport.classList.toggle('hidden', !isAdmin);
  btnImportAssignment.classList.toggle('hidden', !isAdmin);
  if (isAdmin) {
    btnAdd.onclick = () => openGroupModal(null);
    btnImport.onclick = () => openGroupCSVImport();
    btnImportAssignment.onclick = () => openGroupAssignmentCSVImport();
  }
  return renderGroepenForYear(groupsYear()); // the tab span ends when the list is in (review 7c n4)
}

function filteredGroups(year: string): Group[] {
  const isAdmin = Store.isAdminActive() as boolean;
  const adminSubject = isAdmin ? getAdminSubjectFilter() : null;
  const activeUser = Store.getActiveUser() as { id: string } | null;
  const all = Store.getGroupsSync(year) as Group[];
  setTabSoorten(
    'groepen',
    all.filter((g) => !adminSubject || g.subject === adminSubject).map((g) => g.schoolsoort ?? []),
  );
  const tab = getTabFilter('groepen');
  return filterGroups(all, {
    adminSubject,
    schoolsoort: tab.schoolsoort,
    jaarlagen: getJaarlagFilter(),
    vak: tab.vak,
    eigenUser: tab.eigen && activeUser ? activeUser.id : null,
  });
}

/** People by id, built once per render (review 1.0 n46: was a `find` per member and teacher). */
type People = ReadonlyMap<string, Person>;

function byId(people: readonly Person[]): People {
  const map = new Map<string, Person>();
  // The first of a doubled id wins, as `find` did.
  for (const p of people) if (!map.has(p.id)) map.set(p.id, p);
  return map;
}

function personName(u: Person): string {
  return [u.voornaam, u.tussenvoegsel, u.achternaam].filter(Boolean).join(' ');
}

function groupCardHtml(g: Group, students: People, users: People): string {
  const isAdmin = Store.isAdminActive() as boolean;
  const id = esc(g.id);
  const firstNames = g.student_ids
    .map((sid) => {
      const s = students.get(sid);
      return s ? s.voornaam || personName(s) : `#${sid}`;
    })
    .sort((a, b) => a.localeCompare(b))
    .join(', ');
  const docenten =
    (g.docenten ?? [])
      .map((did) => users.get(did))
      .filter((u): u is Person => !!u)
      .map(personName)
      .join(', ') || 'Geen docent';
  const n = g.student_ids.length;
  // The admin's and the sectiebestuur's actions sit in a ⋮ menu, as on the Opdrachten cards.
  const actions =
    isAdmin || Store.isSectiebestuurActive(g.subject)
      ? cardMenuButton({ action: 'group-menu', id: g.id })
      : '';
  const pill = (g.schoolsoort ?? []).length
    ? `<span class="g-card__type">${esc((g.schoolsoort ?? []).join(', '))}</span>`
    : '';
  // A group with students waits for its numbers (skeleton); an empty one has none.
  const stats = n > 0 ? skelLine(70) : '';
  return `
      <div class="card g-card" data-group-card="${id}" data-krap-ruimte>
        <div class="g-card__head">
          <button type="button" class="g-card__open" data-action="open-group" data-id="${id}"${isAdmin ? ' disabled' : ''}>${esc(g.name)}</button>
          ${pill}
          ${actions ? `<span class="g-card__actions">${actions}</span>` : ''}
        </div>
        <p class="g-card__names">${esc(firstNames)}</p>
        <div class="g-card__dist" data-grade-dist></div>
        <span class="g-card__meta">${esc(docenten)} · ${n} ${n === 1 ? 'leerling' : 'leerlingen'}</span>
        <div class="g-card__grades" data-grade-stats>${stats}</div>
      </div>`;
}

/**
 * The verzamelkaart (decisions 161, 173): shaped like a group card, the class names instead of
 * the students', opens the jaarlaag overview.
 */
function cohortCardHtml(c: Cohort<Group>): string {
  const isAdmin = Store.isAdminActive() as boolean;
  const key = esc(c.key);
  const n = c.studentIds.length;
  const names = `Klassen ${c.groups.map((g) => g.name).join(', ')}`;
  return `
      <div class="card g-card g-card--cohort" data-cohort-card="${key}" data-krap-ruimte>
        <div class="g-card__head">
          <span class="g-card__stack" aria-hidden="true">${ICONS.stack}</span>
          <button type="button" class="g-card__open" data-action="open-cohort" data-id="${key}"${isAdmin ? ' disabled' : ''}>${esc(c.title)}</button>
          <span class="g-card__type g-card__type--cohort">alle klassen</span>
        </div>
        <p class="g-card__names">${esc(names)}</p>
        <div class="g-card__dist" data-grade-dist></div>
        <span class="g-card__meta">${n} ${n === 1 ? 'leerling' : 'leerlingen'} · ${c.groups.length} klassen</span>
        <div class="g-card__grades" data-grade-stats>${n > 0 ? skelLine(70) : ''}</div>
      </div>`;
}

/** At most this many groups in the bar; the next ones follow when these are done. */
const ZONDER_VAK_MAX = 8;

/**
 * The groups of the year whose vak is unknown (M3 decisions 63, 93): a bar above the admin's list
 * with a button per group that opens Groep bewerken.
 */
function renderZonderVak(year: string): void {
  const bar = document.getElementById('groepen-zonder-vak') as HTMLElement;
  const without = !Store.isAdminActive()
    ? []
    : (Store.getGroupsSync(year) as Group[])
        .filter((g) => g.subject && !g.vak)
        .sort((a, b) => a.name.localeCompare(b.name, 'nl', { numeric: true }));
  bar.hidden = !without.length;
  const n = without.length;
  const more = n - ZONDER_VAK_MAX;
  bar.replaceChildren();
  if (!n) return;
  const text =
    n === 1
      ? 'Van 1 groep is het vak onbekend. Tot je het kiest, telt de groep mee bij elke toets van haar sectie en leerjaar.'
      : `Van ${n} groepen is het vak onbekend. Tot je het kiest, tellen ze mee bij elke toets van hun sectie en leerjaar.`;
  bar.append(
    h('span', { class: 'zonder-vak__text' }, text),
    h(
      'span',
      { class: 'zonder-vak__groups' },
      ...without.slice(0, ZONDER_VAK_MAX).map((g) => {
        const b = h(
          'button',
          {
            type: 'button',
            class: 'btn btn--secondary btn--sm',
            title: `Vak van ${g.name} kiezen`,
            'data-write': '',
          },
          g.name,
        );
        b.addEventListener('click', () => void openGroupModal(g.id));
        return b;
      }),
      more > 0 && h('span', {}, `… +${more}`),
    ),
  );
}

export async function renderGroepenForYear(year: string): Promise<void> {
  const students = byId(Store.getStudentsSync(year) as Person[]);
  const users = byId((await Store.loadUsers()) as Person[]);
  // The search (step 53): the group's name or one of its teachers.
  const query = searchQuery('group-search', () => renderGroepenForYear(groupsYear()));
  const teacherNames = (g: Group) =>
    (g.docenten ?? []).map((d) => {
      const u = users.get(String(d));
      return u ? personName(u) : '';
    });
  const unsearched = filteredGroups(year);
  const groups = unsearched.filter((g) => matchesQuery(query, g.name, ...teacherNames(g)));
  const container = document.getElementById('group-list') as HTMLElement;
  renderZonderVak(year);
  const total = (Store.getGroupsSync(year) as Group[]).length;
  setFilterCount('filter-row-groepen', countOfText(groups.length, total, 'groep', 'groepen'));

  const view = { tab: 'groepen', searching: !!query } as const;
  if (groups.length === 0) {
    container.className = 'card-list';
    container.innerHTML =
      query && unsearched.length
        ? emptyBySearchHtml('groepen')
        : total
          ? emptyByFiltersHtml('groepen')
          : `<p class="hint">Geen groepen voor ${esc(year)}.</p>`;
    wireSections(container, view);
    return;
  }

  container.className = 'cat-list';
  const all = Store.getGroupsSync(year) as Group[];
  // Cohorts over every class of the year, not only the filtered ones (decision 161).
  const everySectie = !!Store.isAdminActive() && !getAdminSubjectFilter();
  const cohorts = cohortsOf(all, { everySectie });
  const shownCohorts: Cohort<Group>[] = [];
  const totals = countBy(all, (g) => placeKey(groupPlace(g)));
  container.innerHTML = categorySections(groups, groupPlace, { everySectie })
    .map((section) => {
      const cards = arrangeCards(section.items, cohorts).map((item) => {
        if (item.kind === 'group') return groupCardHtml(item.group, students, users);
        shownCohorts.push(item.cohort);
        return cohortCardHtml(item.cohort);
      });
      const n = section.items.length;
      const leerlingen = new Set(section.items.flatMap((g) => g.student_ids.map(String))).size;
      return sectionHtml(section, view, {
        count: `${shownOfText(n, totals.get(section.key) ?? n, 'groep', 'groepen')} · ${countText(leerlingen, 'leerling', 'leerlingen')}`,
        body: `<div class="card-list g-cards">${cards.join('')}</div>`,
      });
    })
    .join('');
  wireSections(container, view);
  container.onclick = (e) => {
    const target = e.target as HTMLElement;
    // The distribution and the numbers sit above the name's card-wide click area (they carry
    // tooltips): a click there opens the group too (review 46 M1).
    const b =
      target.closest<HTMLButtonElement>('button[data-action]') ??
      target
        .closest('[data-group-card]')
        ?.querySelector<HTMLButtonElement>('button[data-action="open-group"]') ??
      target
        .closest('[data-cohort-card]')
        ?.querySelector<HTMLButtonElement>('button[data-action="open-cohort"]');
    if (!b || b.disabled || !container.contains(b)) return;
    const id = b.dataset.id!;
    const shownYear =
      yearSelects().groupsYear.getValue() ||
      (Store.getConfigSync() as { activeYear: string }).activeYear;
    if (b.dataset.action === 'open-group') void openGroupStudentsModal(id, shownYear);
    else if (b.dataset.action === 'open-cohort') {
      const cohort = cohorts.get(id);
      if (cohort) void openJaarlaagOverview(cohort, shownYear);
    } else if (b.dataset.action === 'group-menu') toggleGroupMenu(b, groups);
  };

  // Fill grade stats asynchronously — does not block initial render
  void fillGroupGradeStats(
    groups.filter((g) => g.student_ids.length > 0),
    shownCohorts,
    year,
    container,
  );
}

/** The ⋮ menu of a group card: Bewerken, and for the admin Verwijderen (only an empty group). */
function toggleGroupMenu(btn: HTMLElement, groups: readonly Group[]): void {
  if (isCardMenuOpen(btn)) {
    closeCardMenu();
    return;
  }
  const g = groups.find((x) => x.id === btn.dataset.id);
  if (!g) return;
  const isAdmin = Store.isAdminActive() as boolean;
  // The sectiebestuur edits the students and teachers of the group only (the modal says so).
  const edit = { icon: ICONS.pen, label: 'Bewerken', run: () => void openGroupModal(g.id) };
  if (!isAdmin) {
    void showCardMenu(btn, [edit]);
    return;
  }
  void showCardMenu(btn, [
    edit,
    'sep',
    {
      icon: ICONS.trash,
      label: 'Verwijderen',
      danger: true,
      disabled: g.student_ids.length
        ? 'Deze groep heeft leerlingen en kan dus niet worden verwijderd.'
        : null,
      run: () => void deleteGroup(g.id),
    },
  ]);
}

// ── Grade stats ──────────────────────────────────────────────────────────────

/** Each render starts a new fill; an older one stops (review 26-28 m4). */
let fillRun = 0;

async function fillGroupGradeStats(
  groups: Group[],
  cohorts: Cohort<Group>[],
  year: string,
  container: HTMLElement,
) {
  const run = ++fillRun;
  const end = perfSpan('groepen:stats');
  // The Rapport / SE fade of the upper school: the shared card clock (decision 97).
  startSwapClock();
  // The numbers are the core's (step 38): one call per vak, shared with Leerlingen and Toetsen.
  const subjects = [
    ...new Set(
      [...groups.map((g) => g.subject), ...cohorts.map((c) => c.subject)].filter(
        (s): s is string => !!s,
      ),
    ),
  ];
  const generation = Store.generation() as number;
  const results = await Promise.all(
    subjects.map((s) => vakNumbers(year, s, generation).catch(() => null)),
  );
  if (run !== fillRun) return;
  const bySubject = new Map(subjects.map((s, i) => [s, results[i]]));
  for (const g of groups) {
    const card = container.querySelector<HTMLElement>(`[data-group-card="${CSS.escape(g.id)}"]`);
    if (!card) continue;
    const numbers = g.subject ? bySubject.get(g.subject)?.groups[g.id] : undefined;
    if (!numbers) {
      // A failed call (or no vak): no numbers, not "nog geen cijfers" (review 46 n3).
      card.querySelector<HTMLElement>('[data-grade-stats]')!.replaceChildren();
      continue;
    }
    // Decisions 21/92: mean, SD, % onvoldoende and the distribution of the members' averages as
    // shown, all from the crate (step 46).
    const shown = {
      year: numbers.year,
      se: numbers.upper ? numbers.se : null,
      yearHistogram: numbers.yearHistogram,
      seHistogram: numbers.upper ? numbers.seHistogram : null,
      ...(numbers.perNiveau && { perNiveau: numbers.perNiveau }),
    };
    card.querySelector<HTMLElement>('[data-grade-dist]')!.innerHTML = groupDistHtml(shown);
    card.querySelector<HTMLElement>('[data-grade-stats]')!.innerHTML = groupStatsHtml(shown);
    applyStyleData(card);
  }
  for (const c of cohorts) {
    const card = container.querySelector<HTMLElement>(`[data-cohort-card="${CSS.escape(c.key)}"]`);
    if (!card) continue;
    const numbers = bySubject.get(c.subject);
    if (!numbers || !c.studentIds.length) {
      card.querySelector<HTMLElement>('[data-grade-stats]')!.replaceChildren();
      continue;
    }
    const shown = cohortCardNumbers(c, numbers);
    card.querySelector<HTMLElement>('[data-grade-dist]')!.innerHTML = groupDistHtml(shown);
    card.querySelector<HTMLElement>('[data-grade-stats]')!.innerHTML = groupStatsHtml(shown);
    applyStyleData(card);
  }
  houdPassend(container);
  end();
}
