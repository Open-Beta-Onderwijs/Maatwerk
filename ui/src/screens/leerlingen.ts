// SPDX-License-Identifier: AGPL-3.0-or-later

// SCREEN: Leerlingen. Teachers see a student card per group of the sectie (M3 decision 46; F-07, design spec 4.3,
// variant C): name and number, a bar per test, the year average with the
// trend arrow (F-08) and "laatste X,X" (years 4-6: alternating with "SE X,X").
// The grades fill in after the cards are there (screens/cards/student-grades.ts).
// The admin keeps the plain list (no vak, so no grades), with edit and delete.

import { countText } from '../domain/format';
import { ICONS } from '../utils/icons';
import { esc } from '../utils/html';
import { yearSelects } from '../shell/year-selects';
import { getJaarlagFilter, getTabFilter, setTabSoorten } from '../shell/filter-bar';
import { openProfielModal } from '../modals/profile';
import { inIdleSlices, type IdleJob } from '../utils/idle';
import { perfSpan } from '../utils/perf';
import { openStudentModal, deleteStudent } from '../modals/leerling-edit';
import { openStudentCSVImport } from '../modals/leerling-import';
import { Store } from '../store';
import {
  fillStudentGrades,
  gradeKey,
  type GradeCard,
  type GradeFill,
} from './cards/student-grades';
import { countOfText, emptyByFiltersHtml, setFilterCount } from './cards/item-card';
import {
  sectionHtml,
  shownOfText,
  wireSections,
  type SectionsView,
} from './cards/category-section';
import { categorySections, countBy, placeKey, studentPlace } from '../domain/category-sections';
import { fullName, studentJaarlaag, studentsForScreen } from '../domain/ids';
import { sectieNaam } from '../domain/vakken';
import {
  filterStudents,
  groupedStudentIds,
  type StudentFilters,
  type StudentGroup,
} from './leerlingen/filter';
import {
  grids,
  studentsPerGroup,
  walkFrom,
  zonderStartsFolded,
  type ScreenGroup,
} from './leerlingen/per-group';

interface Student {
  id: string;
  voornaam?: string;
  tussenvoegsel?: string;
  achternaam?: string;
  stamklas?: string;
  jaarlaag?: string | number;
  schoolsoort?: string[];
  _geslacht?: string;
}

interface Person {
  id: string;
  voornaam?: string;
  tussenvoegsel?: string;
  achternaam?: string;
}

export const leerlingenState: { year: string | null; search: string } = { year: null, search: '' };

// Cards rendered at once; the rest follow in idle time (Step 7c).
const FIRST_CARDS = 60;
let _listJob: IdleJob | null = null;
let _grades: GradeFill | null = null;

export const JAARLAGEN = ['1', '2', '3', '4', '5', '6'];

export function renderLeerlingen(): void {
  const cfg = Store.getConfigSync() as { activeYear: string };
  const allYears: string[] = [...(Store.listYearsSync() as string[])];
  if (!allYears.includes(cfg.activeYear)) allYears.unshift(cfg.activeYear);

  yearSelects().studentYear.setOptions(allYears.map((y) => ({ value: y, label: y })));
  if (!leerlingenState.year || !allYears.includes(leerlingenState.year))
    leerlingenState.year = cfg.activeYear;
  yearSelects().studentYear.setValue(leerlingenState.year);

  const searchInput = document.getElementById('student-search') as HTMLInputElement;
  // The field holds the text, as on the other tabs: a logout empties it (review 53 m6).
  leerlingenState.search = searchInput.value;
  searchInput.oninput = () => {
    leerlingenState.search = searchInput.value;
    renderStudentList();
  };

  const isAdmin = Store.isAdminActive() as boolean;
  const btnAdd = document.getElementById('btn-add-student') as HTMLButtonElement;
  const btnImport = document.getElementById('btn-import-students') as HTMLButtonElement;
  btnAdd.classList.toggle('hidden', !isAdmin);
  btnImport.classList.toggle('hidden', !isAdmin);
  if (isAdmin) {
    btnAdd.onclick = () => openStudentModal(null);
    btnImport.onclick = () => openStudentCSVImport();
  }

  renderStudentList();
}

/** What the filters, the eigen choice and the search ask for. */
function filtersNow(year: string, query: string): StudentFilters & { groups: ScreenGroup[] } {
  const activeUser = Store.getActiveUser() as { id: string } | null;
  const tab = getTabFilter('leerlingen');
  return {
    schoolsoort: tab.schoolsoort,
    jaarlagen: getJaarlagFilter(),
    vak: tab.vak,
    groups: Store.getGroupsSync(year) as ScreenGroup[],
    eigenUser: tab.eigen && activeUser ? activeUser.id : null,
    zonderGroep: tab.zonderGroep,
    query,
  };
}

/** What the screen draws: the cards go in grids (`data-block`), in slices. */
interface Drawn {
  /** The students, each once, and how many there are without filters. */
  students: Student[];
  total: number;
  /** The students of each grid. */
  lists: Student[][];
  html: string;
  /** Per grid its cards. */
  blocks: string[][];
  /** The cards with grades. */
  cards: GradeCard[];
}

/** The card of a student in a group (`also`: the other groups), or in none (`stamklas` named). */
function teacherCardHtml(s: Student, vak: string | null, also: string[] | null): string {
  const id = esc(s.id);
  const others = (also ?? []).join(', ');
  const pill = others
    ? `<span class="s-card__also" title="${esc(`Zit ook in ${others}; die kaart staat bij die groep.`)}">ook ${esc(others)}</span>`
    : '';
  const klas = also ? '' : ` · ${esc(s.stamklas || 'geen klas')}`;
  return `
      <button type="button" class="card s-card" data-action="profile" data-id="${id}">
        <span class="s-card__who">
          <span class="s-card__top"><span class="s-card__name">${esc(fullName(s))}</span>${pill}</span>
          <span class="s-card__nr">${id}${klas}</span>
        </span>
        <span class="s-card__grades" data-card-grades="${esc(gradeKey({ id: s.id, vak }))}"></span>
      </button>`;
}

/** Teachers: a section per category of groups, then the students without one (M3 decision 46). */
function drawPerGroup(year: string, query: string, view: SectionsView): Drawn {
  const sectie = Store.getActiveSubject() as string;
  const list = Store.getStudentsSync(year) as Student[];
  const every = studentsPerGroup(sectie, list, {
    ...{ schoolsoort: null, vak: null, eigenUser: null, zonderGroep: true, query: '' },
    jaarlagen: new Set(JAARLAGEN),
    groups: Store.getGroupsSync(year) as ScreenGroup[],
  });
  setTabSoorten('leerlingen', [
    ...every.groups.flatMap((s) => s.items.map((b) => b.group.schoolsoort ?? [])),
    ...every.zonder.flatMap((s) => s.items.map((x) => x.schoolsoort ?? [])),
  ]);
  const shown = studentsPerGroup(sectie, list, filtersNow(year, query));
  const lists = grids(shown);
  const users = new Map(((Store.getUsersSync() ?? []) as Person[]).map((u) => [u.id, u]));
  const blocks: string[][] = [];
  const cards: GradeCard[] = [];
  const grid = (html: string[]) =>
    `<div class="card-list s-cards" data-block="${blocks.push(html) - 1}"></div>`;

  const groupTotals = new Map(every.groups.map((s) => [s.key, s.items.length]));
  const groups = shown.groups.map((section) => {
    const n = section.items.length;
    const leerlingen = new Set(section.items.flatMap((b) => b.cards.map((c) => c.student.id))).size;
    const body = section.items.map(({ group, cards: list }) => {
      const docent = (group.docenten ?? [])
        .flatMap((d) => users.get(d) ?? [])
        .map(fullName)
        .join(', ');
      const about = [docent || 'Geen docent', countText(list.length, 'leerling', 'leerlingen')];
      return (
        `<h4 class="cat-sub">${esc(group.name)} <span class="cat-count">${esc(about.join(' · '))}</span></h4>` +
        grid(
          list.map(({ student, vak, also }) => {
            cards.push({ id: student.id, vak });
            return teacherCardHtml(student, vak, also);
          }),
        )
      );
    });
    return sectionHtml(section, view, {
      count: `${shownOfText(n, groupTotals.get(section.key) ?? n, 'groep', 'groepen')} · ${countText(leerlingen, 'leerling', 'leerlingen')}`,
      body: body.join(''),
    });
  });

  const zonderTotals = new Map(every.zonder.map((s) => [s.key, s.items.length]));
  const zonder = shown.zonder.map((section) => {
    const n = section.items.length;
    const count = shownOfText(n, zonderTotals.get(section.key) ?? n, 'leerling', 'leerlingen');
    return sectionHtml(
      {
        ...section,
        key: `zonder|${section.key}`,
        heading: `${section.heading} · leerlingen zonder groep`,
      },
      view,
      {
        count: `${count} · niet in een groep van ${sectieNaam(sectie)}`,
        body:
          '<p class="cat-hint">Plaats ze in een groep via Groepen › groep bewerken (voorzitter of secretaris).</p>' +
          grid(
            section.items.map((s) => {
              cards.push({ id: s.id, vak: null });
              return teacherCardHtml(s, null, null);
            }),
          ),
        className: ' cat--zonder',
        startsFolded: zonderStartsFolded(section.items),
      },
    );
  });
  return {
    students: walkFrom(lists, 0),
    total: new Set(grids(every).flat()).size,
    lists,
    html: [...groups, ...zonder].join(''),
    blocks,
    cards,
  };
}

function adminRowHtml(s: Student): string {
  const id = esc(s.id);
  return `
      <div class="card s-row">
        <div class="card-main">
          <div class="student-card-row">
            <span class="s-row__name">${esc(fullName(s))}</span>
            <span class="card-sep">·</span>
            <span class="student-id-inline">${id}${s._geslacht ? ' · ' + esc(s._geslacht) : ''}</span>
          </div>
        </div>
        <div class="card-actions">
          <button class="btn btn--icon" data-action="edit-student" data-write data-id="${id}" title="Leerling bewerken" aria-label="Leerling bewerken">${ICONS.pen}</button>
          <button class="btn btn--icon btn--icon-danger" data-action="del-student" data-write data-id="${id}" title="Leerling verwijderen" aria-label="Leerling verwijderen">${ICONS.trash}</button>
        </div>
      </div>`;
}

/** The admin: a section per jaarlaag and schoolsoort, with a list per stamklas. */
function drawPerClass(year: string, query: string, view: SectionsView): Drawn {
  const all = Store.getStudentsSync(year) as Student[];
  setTabSoorten(
    'leerlingen',
    all.map((s) => s.schoolsoort ?? []),
  );
  const students = studentsForScreen(filterStudents(all, filtersNow(year, query)));
  const place = (s: Student) => studentPlace(null, studentJaarlaag(s), s.schoolsoort ?? []);
  const totals = countBy(all, (s) => placeKey(place(s)));
  const blocks: string[][] = [];
  const html = categorySections(students, place).map((section) => {
    const classes = new Map<string, string[]>();
    for (const s of section.items) {
      const stamklas = s.stamklas || '—';
      classes.set(stamklas, [...(classes.get(stamklas) ?? []), adminRowHtml(s)]);
    }
    const n = section.items.length;
    return sectionHtml(section, view, {
      count: shownOfText(n, totals.get(section.key) ?? n, 'leerling', 'leerlingen'),
      body: [...classes]
        .map(
          ([name, rows]) =>
            `<h4 class="cat-sub">${esc(name)}</h4><div class="card-list" data-block="${blocks.push(rows) - 1}"></div>`,
        )
        .join(''),
    });
  });
  return { students, total: all.length, html: html.join(''), blocks, lists: [], cards: [] };
}

/**
 * Renders the filtered list. `staged`: the first cards now, the rest in idle
 * time; a background refresh passes false, so the whole list is there when
 * The navigation (shell/) restores the scroll position (review 7c M1).
 */
export function renderStudentList({ staged = true } = {}): void {
  _listJob?.cancel(); // cards of an earlier render still waiting for idle time
  _grades?.cancel();
  _grades = null;
  const year = leerlingenState.year!;
  const query = leerlingenState.search.trim().toLowerCase();
  const container = document.getElementById('student-list') as HTMLElement;
  const isAdmin = Store.isAdminActive() as boolean;
  const view = { tab: 'leerlingen', searching: !!query } as const;
  const endDom = perfSpan('leerlingen:dom');
  const drawn = isAdmin ? drawPerClass(year, query, view) : drawPerGroup(year, query, view);
  const { students, total, blocks } = drawn;
  setFilterCount(
    'filter-row-leerlingen',
    countOfText(students.length, total, 'leerling', 'leerlingen'),
  );

  if (students.length === 0) {
    container.className = 'card-list';
    container.innerHTML = query
      ? '<p class="hint">Geen leerlingen gevonden voor deze zoekopdracht.</p>'
      : total
        ? emptyByFiltersHtml('leerlingen')
        : '<p class="hint">Geen leerlingen voor dit schooljaar. Voeg leerlingen toe of kies een ander schooljaar.</p>';
    wireSections(container, view);
    return;
  }

  container.className = 'cat-list';
  container.innerHTML = drawn.html;
  wireSections(container, view);

  // One listener for all cards, also those added later (Step 7c).
  container.onclick = (e) => {
    const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
    if (!b || b.disabled || !container.contains(b)) return;
    const id = b.dataset.id!;
    if (b.dataset.action === 'profile') {
      const grid = Number(b.closest<HTMLElement>('[data-block]')!.dataset.block);
      void openProfielModal(id, walkFrom(drawn.lists, grid));
    } else if (b.dataset.action === 'edit-student') void openStudentModal(id);
    else if (b.dataset.action === 'del-student') void deleteStudent(id);
  };

  // Why Verwijderen is disabled, per student id (admin only: teachers have no
  // delete button). Filled by the checks below, applied to the buttons as they appear.
  const deleteBlocks = new Map<string, string>();
  const deleteButtons = new Map<string, HTMLButtonElement>();
  const applyBlock = (id: string) => {
    const btn = deleteButtons.get(id);
    const reason = deleteBlocks.get(id);
    if (!btn || !reason) return;
    btn.disabled = true;
    btn.title = reason;
  };
  const grades = isAdmin ? null : fillStudentGrades(container, drawn.cards, year);
  _grades = grades;
  const slots = [...container.querySelectorAll<HTMLElement>('[data-block]')];
  // One part per card, with the grid it goes in.
  const parts = blocks.flatMap((cards, i) => cards.map((html) => ({ slot: slots[i]!, html })));
  const appendParts = (slice: typeof parts) => {
    for (let i = 0; i < slice.length;) {
      const { slot } = slice[i]!;
      const from = i;
      while (slice[i]?.slot === slot) i++;
      const last = slot.lastElementChild;
      const html = slice.slice(from, i).map((p) => p.html);
      slot.insertAdjacentHTML('beforeend', html.join(''));
      for (let el = last ? last.nextElementSibling : slot.firstElementChild; el;) {
        if (isAdmin) {
          const btn = el.querySelector<HTMLButtonElement>('[data-action="del-student"]')!;
          deleteButtons.set(btn.dataset.id!, btn);
          applyBlock(btn.dataset.id!);
        } else if (el instanceof HTMLElement) grades?.show(el);
        el = el.nextElementSibling;
      }
    }
  };

  // The first cards at once, the rest in idle time (a long list paints within budget), those in
  // folded sections last.
  const folded = new Set(slots.filter((s) => s.closest<HTMLElement>('.cat-body')?.hidden));
  parts.sort((a, b) => Number(folded.has(a.slot)) - Number(folded.has(b.slot)));
  const first = staged ? FIRST_CARDS : parts.length;
  appendParts(parts.slice(0, first));
  endDom();
  if (first < parts.length) {
    const endRest = perfSpan('leerlingen:rest');
    const job = inIdleSlices(parts.slice(first), appendParts, 50);
    _listJob = job;
    void job.done.then(endRest);
  }

  if (!isAdmin) return;
  // Disable Verwijderen for students that cannot be deleted (non-blocking). The core says who
  // has data, one call per year (maatwerk-core::locks, step 41); if it cannot tell (an
  // unreadable file), nobody can be deleted until Gegevenscontrole fixes it.
  const endChecks = perfSpan('leerlingen:checks');
  const withData = (Store.studentsWithDataAnyYear() as Promise<Set<string>>).catch((e) => {
    console.warn('[leerlingen] studentsWithData', e);
    return null;
  });
  // One set of grouped students for the whole list (review 1.0 n46: was a scan of every
  // group per student).
  const grouped = groupedStudentIds(Store.getGroupsSync(year) as StudentGroup[]);
  const checks = students.map(async (s) => {
    const known = await withData;
    const id = String(s.id);
    if (!known || known.has(id)) {
      deleteBlocks.set(
        id,
        known
          ? 'Er zijn scores ingevoerd voor deze leerling, de leerling kan dus niet worden verwijderd.'
          : 'Kan niet nagaan of deze leerling scores heeft (een scorebestand is onleesbaar). Zie Gegevenscontrole.',
      );
    } else if (grouped.has(id)) {
      // Also block if the student is in a group of the shown year. The core's delete lock
      // decides for the other years (review 1.0 n42).
      deleteBlocks.set(id, 'Deze leerling zit in een groep en kan dus niet worden verwijderd.');
    }
    applyBlock(id);
  });
  void Promise.allSettled(checks).then(endChecks);
}
