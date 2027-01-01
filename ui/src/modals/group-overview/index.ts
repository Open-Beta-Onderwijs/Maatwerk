// SPDX-License-Identifier: AGPL-3.0-or-later

// The group overview modal (F-10; design spec 4.5, board 45; PLAN-2 decisions 27-34): five tabs
// over the whole school year (Resultaten, Cijferverdeling, Boxplot, Niveau-analyse, Observaties),
// each rendered when first opened; placeholders while the scores load. R-05: was
// modals/groep-leerlingen.js. The jaarlaag overview (step 53b, decision 162) is the same modal
// over every class of a cohort, the classes told apart in Resultaten, Boxplot and Observaties.

import { changedByName } from '../../sync';
import {
  closeModal,
  modalRefresher,
  onModalCleanup,
  onModalSync,
  openModal,
  showReloadNotice,
} from '../../shell/modals';
import { skelBlock, skelRegion, skelRows } from '../../components/skeleton';
import type { VakNumbers } from '../../domain/numbers';
import { classVak } from '../../domain/category-sections';
import type { TaxonomieMetNiveaus } from '../../domain/grades';
import { taxonomieVoorop } from '../../domain/taxonomie';
import type { Exam, Group, Niveau, Observatie, ScoreRecord, Student } from '../../domain/types';
import { esc } from '../../utils/html';
import { houdPassend, inkortbaar } from '../../utils/krap';
import { applyStyleData } from '../../utils/style-data';
import { installGradeTips } from '../../overview/tooltip';
import { emptyHtml, LOAD_FAILED, studentCount } from '../../overview/common';
import { focusWissel, gekozenWissel, niveauWisselHtml } from '../../overview/wissel';
import { attemptMarks } from '../../screens/scores/roster';
import { vakNumbers } from '../../services/vak-numbers';
import { Store } from '../../store';
import { openProfielModal } from '../profile';
import { boxHtml, rttiHtml, verdelingHtml } from './charts';
import { buildGroupModel, columnNiveau, failsSummary, graphModel, type GroupModel } from './model';
import { fitHeat, observatiesHtml } from './observaties';
import {
  boxBlocksHtml,
  obsPerClassHtml,
  openBoxBlocks,
  wireBoxBlocks,
  type ClassSection,
} from './jaarlaag';
import { cohortsOf, type Cohort } from '../../domain/cohorts';
import { cellTip, resultatenHtml } from './resultaten';
import { compareStudents, fullName } from '../../domain/ids';
import { studentChange } from '../../sync';

type TabId = 'resultaten' | 'cijferverdeling' | 'boxplot' | 'rtti' | 'observaties';

const TABS: { id: TabId; label: string }[] = [
  { id: 'resultaten', label: 'Resultaten' },
  { id: 'cijferverdeling', label: 'Cijferverdeling' },
  { id: 'boxplot', label: 'Boxplot' },
  { id: 'rtti', label: 'Niveau-analyse' },
  { id: 'observaties', label: 'Observaties' },
];

interface Person {
  id: string;
  voornaam?: string;
  tussenvoegsel?: string;
  achternaam?: string;
}

// The version of one student in a students-file change (before, after), as JSON.
const personName = (u: Person) =>
  [u.voornaam, u.tussenvoegsel, u.achternaam].filter(Boolean).join(' ');

function docentsOf(group: Group & { docenten?: string[] }, users: Person[]): string {
  const names = (group.docenten ?? [])
    .map((id) => users.find((u) => u.id === id))
    .filter((u): u is Person => !!u)
    .map(personName);
  return names.join(', ') || 'Geen docent';
}

async function loadUsers(): Promise<Person[]> {
  try {
    return (await Store.loadUsers()) as Person[];
  } catch {
    return [];
  }
}

type SchoolGroup = Group & { schoolsoort?: string[]; docenten?: string[] };

/** What the teacher chose in the window; a refresh keeps it. */
interface Keuzes {
  niveau: Niveau | null;
  taxonomie: TaxonomieMetNiveaus | null;
}

/** The tabs with grades: only there the switch between two marks does something. */
const CIJFER_TABS = new Set<TabId>(['resultaten', 'cijferverdeling', 'boxplot']);

/** What the modal shows: one group, or the classes of a cohort (the jaarlaag overview). */
interface Scope {
  /** The model's group: the group itself, or the cohort's first class over all its students. */
  group: SchoolGroup;
  /** The classes; one for a group overview. */
  classes: SchoolGroup[];
  cohort: Cohort<SchoolGroup> | null;
  students: Student[];
  reopen: (tab: TabId, keuzes: Keuzes, data?: GroupData) => Promise<void>;
}

function placeholder(tab: TabId, n: number): string {
  if (tab === 'resultaten') return skelRegion(`<div class="ov-stack">${skelRows(n + 3, 29)}</div>`);
  return skelRegion(`<div class="ov-stack">${skelBlock(220)}${skelBlock(220)}</div>`);
}

/** What the overview shows besides the group itself: loaded before a refresh opens it. */
interface GroupData {
  yearExams: Exam[];
  records: Map<string, ScoreRecord | null>;
  numbers: VakNumbers | null;
}

/** The scores of the year for the cells; the r and SE columns are the core's (step 38). */
async function loadGroupData(group: Group, students: Student[], year: string): Promise<GroupData> {
  // One vak for the cells and the r/SE columns: the group's (review 38 m5).
  const subject = group.subject ?? (Store.getActiveSubject() as string | null);
  if (!subject) return { yearExams: [], records: new Map(), numbers: null };
  const yearExams = (await Store.getExams(year, subject)) as Exam[];
  const records = new Map<string, ScoreRecord | null>();
  // One folder read instead of one per student (review 29 m5).
  await (Store.preloadScores(year, subject) as Promise<void>).catch(() => {});
  for (const s of students)
    records.set(String(s.id), (await Store.getStudentScores(s.id, year, subject)) as ScoreRecord);
  const numbers = await vakNumbers(year, subject, Store.generation() as number);
  return { yearExams, records, numbers };
}

/**
 * Opens the group overview. `prefetched`: a background refresh loaded the data first, so the
 * new window shows the tables at once instead of placeholders (review 29 m4).
 */
export async function openGroupStudentsModal(
  groupId: string,
  year: string,
  initialTab: TabId = 'resultaten',
  prefetched?: GroupData,
  keuzes?: Keuzes,
): Promise<void> {
  const group = (Store.getGroupsSync(year) as SchoolGroup[]).find((g) => g.id === groupId);
  if (!group) return;
  const students = (Store.getStudentsSync(year) as Student[])
    .filter((s) => group.student_ids.some((id) => String(id) === String(s.id)))
    .sort(compareStudents);
  await openOverview(
    {
      group,
      classes: [group],
      cohort: null,
      students,
      reopen: (tab, nu, data) => openGroupStudentsModal(groupId, year, tab, data, nu),
    },
    year,
    initialTab,
    prefetched,
    keuzes,
  );
}

/**
 * Opens the jaarlaag overview of a cohort (decision 162): its students per class (a student in
 * two classes under the first), by name within a class.
 */
export async function openJaarlaagOverview(
  cohort: Cohort,
  year: string,
  initialTab: TabId = 'resultaten',
  prefetched?: GroupData,
  keuzes?: Keuzes,
): Promise<void> {
  // The classes as they are now (a reopen after a change finds the cohort again by its key).
  const found = cohortsOf(Store.getGroupsSync(year) as SchoolGroup[]).get(cohort.key);
  if (!found) return;
  const now = { ...found, title: cohort.title };
  const all = Store.getStudentsSync(year) as Student[];
  const seen = new Set<string>();
  const students = now.groups.flatMap((g) =>
    all
      .filter((s) => g.student_ids.some((id) => String(id) === String(s.id)))
      .filter((s) => !seen.has(String(s.id)) && seen.add(String(s.id)))
      .sort(compareStudents),
  );
  await openOverview(
    {
      group: { ...now.groups[0]!, id: now.key, name: now.title, student_ids: now.studentIds },
      classes: now.groups,
      cohort: now,
      students,
      reopen: (tab, nu, data) => openJaarlaagOverview(now, year, tab, data, nu),
    },
    year,
    initialTab,
    prefetched,
    keuzes,
  );
}

async function openOverview(
  scope: Scope,
  year: string,
  initialTab: TabId,
  prefetched?: GroupData,
  keuzes: Keuzes = { niveau: null, taxonomie: null },
): Promise<void> {
  const { group, students, cohort } = scope;
  const memberIds = new Set(students.map((s) => String(s.id)));
  const classIds = new Set(scope.classes.map((g) => g.id));
  const nameOf = (s: Student) => fullName(s) as string;
  // "… · 22 leerlingen · 2 onvoldoende (9%)" once the numbers are in (user, 2026-12-11).
  let docent = '…';
  const subtitle = () =>
    `${cohort ? `Klassen ${scope.classes.map((g) => g.name).join(', ')}` : docent} · ${studentCount(students.length)}`;
  const showSubtitle = () => {
    const sub = dialog.el.querySelector('.dlg-subtitle');
    if (!sub) return;
    const fails = model ? failsSummary(model) : '';
    // Only the onvoldoendes get shorter: a "havo" in the name of a class or a docent stays.
    sub.innerHTML = `<div data-krap="0">${esc(subtitle())}${fails ? ` · ${inkortbaar(fails)}` : ''}</div>`;
    houdPassend(sub);
  };
  // The class of each row, for the jaarlaag overview (set when the model is built).
  let sections: ClassSection[] | undefined;
  let obsColumn: number | null = null;

  const panes = TABS.map(
    (t) =>
      `<div class="tab-pane gl-pane${t.id === initialTab ? '' : ' hidden'}" id="gl-tab-${t.id}" role="tabpanel">${placeholder(t.id, students.length)}</div>`,
  ).join('');

  let model: GroupModel | null = null;
  let data: GroupData | null = null;
  const maakModel = (d: GroupData) =>
    buildGroupModel({
      group,
      students,
      classes: scope.classes,
      marksOf: (attempts) => attemptMarks(attempts, students, year),
      niveau: keuzes.niveau,
      ...d,
    });
  const rendered = new Set<TabId>();
  let active: TabId = initialTab;
  let root: HTMLElement | null = null;
  const observaties = () => Store.getObservatiesSync() as Observatie[];
  /** Fits the Observaties heat map to its pane; one at a time, gone with the modal (n47). */
  let heatObserver: ResizeObserver | null = null;

  function render(tab: TabId) {
    if (!model || !root || rendered.has(tab)) return;
    const pane = root.querySelector<HTMLElement>(`#gl-tab-${tab}`);
    if (!pane) return;
    rendered.add(tab);
    const graphs = graphModel(model);
    if (tab === 'resultaten') pane.innerHTML = resultatenHtml(model, nameOf, sections);
    else if (tab === 'cijferverdeling') pane.innerHTML = verdelingHtml(graphs);
    else if (tab === 'boxplot') {
      if (sections) {
        const open = openBoxBlocks(pane);
        pane.innerHTML = boxBlocksHtml(graphs, sections, nameOf);
        open();
      } else pane.innerHTML = boxHtml(graphs, nameOf);
    } else if (tab === 'observaties') {
      pane.innerHTML =
        observatiesHtml(model, observaties()) +
        (sections ? obsPerClassHtml(model, sections, observaties(), obsColumn) : '');
      fitHeat(pane);
      const wrap = pane.querySelector('.ov-heat-wrap');
      heatObserver?.disconnect();
      heatObserver = null;
      if (wrap) {
        heatObserver = new ResizeObserver(() => fitHeat(pane));
        heatObserver.observe(wrap);
      }
    } else {
      const width = Math.max(400, pane.clientWidth - 38);
      pane.innerHTML = rttiHtml(graphs, width, voorop(), keuzes.taxonomie);
    }
    applyStyleData(pane);
    houdPassend(pane);
  }

  /** The "Alle toetsen / per exam" switch of Observaties per groep. */
  function wireObsClasses(pane: HTMLElement) {
    pane.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-obs-col]');
      const card = pane.querySelector<HTMLElement>('.gl-obs-classes');
      if (!b || !card || !model || !sections) return;
      obsColumn = b.dataset.obsCol === '' ? null : Number(b.dataset.obsCol);
      card.outerHTML = obsPerClassHtml(model, sections, observaties(), obsColumn);
      applyStyleData(pane);
      // The new switch keeps the keyboard focus (review 53b m7).
      pane
        .querySelector<HTMLElement>(`[data-obs-col="${obsColumn === null ? '' : obsColumn}"]`)
        ?.focus();
    });
  }

  /** The taxonomie that the sectie has voorop for the vak of these classes (M6 decision 54). */
  const voorop = () =>
    taxonomieVoorop(
      Store.getSchoolSync().secties?.[group.subject ?? Store.getActiveSubject() ?? '']?.taxonomie,
      [...new Set(scope.classes.map((g) => classVak(g) ?? ''))],
    );

  /** "Cijfers Havo | Vwo" in the header, on the tabs that it changes. */
  function toonWissel() {
    const host = root?.querySelector<HTMLElement>('.gl-wissel');
    if (!host || !model) return;
    host.innerHTML = CIJFER_TABS.has(active)
      ? niveauWisselHtml('cijfer', model.niveaus, model.niveau)
      : '';
  }

  /** The tabs with grades by the other mark; the open blocks of the boxplot stay open. */
  function toonNiveau(niveau: Niveau) {
    if (!data || !root) return;
    keuzes.niveau = niveau;
    model = maakModel(data);
    CIJFER_TABS.forEach((tab) => rendered.delete(tab));
    render(active);
    toonWissel();
    focusWissel(root, 'cijfer');
  }

  function toonTaxonomie(taxonomie: TaxonomieMetNiveaus) {
    keuzes.taxonomie = taxonomie;
    rendered.delete('rtti');
    render('rtti');
    if (root) focusWissel(root, 'taxonomie');
  }

  function show(tab: TabId) {
    active = tab;
    root
      ?.querySelectorAll<HTMLElement>('.gl-pane')
      .forEach((p) => p.classList.toggle('hidden', p.id !== `gl-tab-${tab}`));
    render(tab);
    toonWissel();
  }

  const dialog = openModal({
    key: cohort ? 'jaarlaag-overview' : 'group-overview',
    title: group.name,
    // A cohort's title names its schoolsoorten.
    badge: cohort ? undefined : (group.schoolsoort ?? []).join(', ') || undefined,
    subtitle: subtitle(),
    size: 'xl',
    fixedHeight: true,
    grow: true,
    className: cohort ? 'modal-group-overview modal-jaarlaag-overview' : 'modal-group-overview',
    tabs: TABS,
    activeTab: initialTab,
    headerActionsHtml: '<div class="gl-wissel"></div>',
    body: panes,
    onTab: (id: string) => show(id as TabId),
    onShow: (el: HTMLElement) => {
      root = el;
      const reopen = () => scope.reopen(active, keuzes);
      // A refresh loads first, then swaps the window (review 29 m4); on a failed load the
      // current window stays.
      const refresh = modalRefresher(async () => {
        const data = await loadGroupData(group, students, year).catch(() => null);
        return data ? () => scope.reopen(active, keuzes, data) : null;
      });
      onModalSync('scores', (ev) => {
        if (ev.year !== year || ev.subject !== Store.getActiveSubject()) return;
        if (memberIds.has(ev.id)) refresh();
      });
      onModalSync('exam', (ev) => {
        if (ev.year === year) refresh();
      });
      onModalSync('group', async (ev) => {
        if (!classIds.has(ev.id) || ev.year !== year) return;
        const who = await changedByName(ev);
        if (!ev.after && !cohort)
          showReloadNotice(`Deze groep is verwijderd door ${who}.`, closeModal);
        else
          showReloadNotice(
            `Deze groep is gewijzigd door ${who}. Het venster wordt opnieuw geladen.`,
            reopen,
          );
      });
      onModalSync('students', (ev) => {
        if (ev.year !== year) return;
        const changed = [...memberIds].some((id) => studentChange(ev, id) !== 'same');
        if (!changed) return;
        showReloadNotice(
          'Leerlinggegevens zijn gewijzigd door een collega. Het venster wordt opnieuw geladen.',
          reopen,
        );
      });
      const box = el.querySelector<HTMLElement>('#gl-tab-boxplot');
      if (cohort && box) wireBoxBlocks(box);
      const obs = el.querySelector<HTMLElement>('#gl-tab-observaties');
      if (cohort && obs) wireObsClasses(obs);
      el.addEventListener('click', (e) => {
        const wissel = gekozenWissel(e.target as Element);
        if (wissel?.soort === 'cijfer') return toonNiveau(wissel.waarde as Niveau);
        if (wissel?.soort === 'taxonomie')
          return toonTaxonomie(wissel.waarde as TaxonomieMetNiveaus);
        const b = (e.target as HTMLElement).closest<HTMLButtonElement>(
          '[data-action="open-student-from-group"]',
        );
        // Stacks on this overview: closing the profile returns here.
        if (b?.dataset.id) void openProfielModal(b.dataset.id, students);
      });
      const tips = installGradeTips(el, (key) => {
        const [i, j] = key.split('|').map(Number);
        const row = model?.rows[i!];
        const col = model?.columns[j!];
        if (!row || !col) return null;
        const byId = new Map(observaties().map((o) => [o.id, o]));
        return cellTip(col, row.cells[j!]!, byId, columnNiveau(model!, col));
      });
      onModalCleanup(tips);
      onModalCleanup(() => heatObserver?.disconnect());
    },
  });

  const users = loadUsers();
  if (!cohort)
    void users.then((u) => {
      docent = docentsOf(group, u);
      showSubtitle();
    });

  try {
    data = prefetched ?? (await loadGroupData(group, students, year));
    if (cohort) {
      const u = await users;
      const rowOf = new Map(students.map((s, i) => [String(s.id), i]));
      const placed = new Set<number>();
      sections = scope.classes.map((g) => ({
        id: g.id,
        name: g.name,
        docent: docentsOf(g, u),
        rows: g.student_ids
          .map((id) => rowOf.get(String(id)))
          .filter((i): i is number => i !== undefined && !placed.has(i) && !!placed.add(i))
          .sort((a, b) => a - b),
      }));
    }
  } catch {
    if (dialog.isOpen)
      dialog.el
        .querySelectorAll<HTMLElement>('[role="tabpanel"]')
        .forEach((p) => (p.innerHTML = emptyHtml(LOAD_FAILED)));
    return;
  }
  if (!dialog.isOpen) return;
  model = maakModel(data);
  showSubtitle();
  render(active);
  toonWissel();
}
