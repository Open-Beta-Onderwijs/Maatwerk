// SPDX-License-Identifier: AGPL-3.0-or-later

// The student profile (F-25; design spec 4.15, board 44): tabs Cijferverloop, Analyse and
// Onderwerpen (step M5.10, board 145 A) on a tinted body, footer "← Vorige (<naam>)" and "Volgende (<naam>) →" through the list it was
// opened from. From an overview it stacks on top, so closing returns there; Vorige/Volgende
// replace it in place. New scores and exam edits refresh it silently on the same tab. R-05: was
// modals/profiel.js (Chart.js); now HTML and CSS like the other overviews.

import {
  closeModal,
  modalRefresher,
  onModalSync,
  openModal,
  showReloadNotice,
} from '../../shell/modals';
import type { Dialog } from '../../components/dialog';
import { skelBlock, skelRegion } from '../../components/skeleton';
import { bouwVan, type Bouw } from '../../domain/bouw';
import type { Group, Student } from '../../domain/types';
import { applyStyleData } from '../../utils/style-data';
import { emptyHtml, examBadgeHtml, LOAD_FAILED } from '../../overview/common';
import { installGradeTips } from '../../overview/tooltip';
import { focusWissel, gekozenWissel } from '../../overview/wissel';
import { classVak } from '../../domain/category-sections';
import { formatShown } from '../../domain/format';
import type { TaxonomieMetNiveaus } from '../../domain/grades';
import { TAXONOMIEEN, taxonomieVoorop } from '../../domain/taxonomie';
import { leerlingenState } from '../../screens/leerlingen';
import { Store } from '../../store';
import { esc } from '../../utils/html';
import { gekozenTaxonomie, obsTableHtml, rttiCardsHtml } from './analyse';
import {
  BAR_LEGEND,
  barsHtml,
  barTip,
  dumbLegend,
  dumbRowHtml,
  axisRowHtml,
  toggleHtml,
  yearRowsHtml,
} from './cijferverloop';
import {
  eigenNiveau,
  examStats,
  loadProfile,
  seAttempts,
  yearComparisons,
  type ProfileData,
  type YearComparison,
} from './data';
import {
  laadProfielOnderwerpen,
  profielOnderwerpenHtml,
  type OnderwerpKeuze,
  type ProfielStand,
} from './onderwerpen';
import { fullName } from '../../domain/ids';
import { tellingVan } from '../../domain/onderwerp-resultaten';
import { sectieNaam } from '../../domain/vakken';
import { studentChange } from '../../sync';

type TabId = 'cijferverloop' | 'analyse' | 'onderwerpen';
const TABS: { id: TabId; label: string }[] = [
  { id: 'cijferverloop', label: 'Cijferverloop' },
  { id: 'analyse', label: 'Analyse' },
  { id: 'onderwerpen', label: 'Onderwerpen' },
];

/** The tab Onderwerpen of the window that a refresh replaces: the choice, and the lists read again. */
interface OnderwerpenVoor {
  keuze: OnderwerpKeuze;
  stand: ProfielStand | null;
}

interface WatchOptions {
  studentId: string;
  year: string;
  peers: Peer[] | null;
  activeTab: TabId;
  /** What the tab Onderwerpen shows. */
  keuze?: () => OnderwerpKeuze;
}

/** A student of the list the profile was opened from. */
export interface Peer {
  id: string;
}

/** Keep an open profile up to date; a change to the student's own record needs a notice. */
function watchProfile(dialog: Dialog & { activeTab?: string }, o: WatchOptions) {
  const currentTab = () => (dialog.activeTab ?? o.activeTab) as TabId;
  const reopen = () => openProfielModal(o.studentId, o.peers, currentTab());
  const refresh = modalRefresher(async () => {
    const fresh = await loadProfile(o.studentId, o.year);
    if (!fresh) return null;
    // The lists first, so that the new window has its contents at once and keeps its place.
    const stand =
      currentTab() === 'onderwerpen'
        ? await laadProfielOnderwerpen(fresh, o.year).catch(() => null)
        : null;
    return () => {
      const voor = { keuze: o.keuze?.() ?? 'jaar', stand } as const;
      return openProfielModal(o.studentId, o.peers, currentTab(), fresh, voor);
    };
  });
  onModalSync('scores', (ev) => {
    if (ev.id === String(o.studentId) && ev.subject === Store.getActiveSubject()) refresh();
  });
  onModalSync('exam', (ev) => {
    if (ev.subject === Store.getActiveSubject()) refresh();
  });
  onModalSync('students', (ev) => {
    if (ev.year !== o.year) return;
    const change = studentChange(ev, o.studentId);
    if (change === 'same') return;
    if (change === 'removed')
      showReloadNotice('Deze leerling is verwijderd door een collega.', closeModal);
    else
      showReloadNotice(
        'De gegevens van deze leerling zijn gewijzigd door een collega. Het venster wordt opnieuw geladen.',
        reopen,
      );
  });
}

/** "gemiddeld havo 6,8 · vwo 5,9" for a student with two averages in this school year, else empty. */
export function gemiddeldenText(rows: readonly YearComparison[], year: string): string {
  const twee = rows.filter((r) => r.key === year && r.niveau && r.student);
  return twee.length
    ? `gemiddeld ${twee.map((r) => `${r.niveau} ${formatShown(r.student!.shown, r.fmt)}`).join(' · ')}`
    : '';
}

function subtitle(d: ProfileData): string {
  const s = d.student;
  const sectie = Store.getActiveSubject();
  return [
    String(s.id),
    d.currentJaarlaag ? `jaarlaag ${d.currentJaarlaag}` : '',
    (s.schoolsoort ?? []).join(' / '),
    sectie ? sectieNaam(sectie) : '',
  ]
    .filter(Boolean)
    .join(' · ');
}

const card = (title: string, tools: string, body: string, cls = '') =>
  `<div class="ov-card pf-card${cls}"><div class="ov-card__head"><h3 class="ov-card__h3">${esc(title)}</h3><span class="ov-card__spacer"></span>${tools}</div>${body}</div>`;

/**
 * Opens a student's profile.
 * @param peers the list it was opened from (Vorige/Volgende), or null.
 */
export async function openProfielModal(
  studentId: string,
  peers: Peer[] | null = null,
  activeTab: TabId = 'cijferverloop',
  prefetched?: ProfileData,
  voor: OnderwerpenVoor | null = null,
): Promise<void> {
  const year = (leerlingenState.year || Store.getConfigSync().activeYear) as string;
  // With prefetched data (a refresh) nothing is awaited before openModal (review 43 M1).
  const d = prefetched ?? (await loadProfile(studentId, year));
  if (!d) return;
  const name = fullName(d.student) as string;
  const first = d.student.voornaam || name;

  const idx = peers && peers.length > 1 ? peers.findIndex((p) => p.id === studentId) : -1;
  const prev = idx > 0 ? peers![idx - 1]! : null;
  const next = idx >= 0 && idx < peers!.length - 1 ? peers![idx + 1]! : null;
  const footerHtml =
    (prev
      ? `<button class="btn btn--secondary" id="prof-prev" data-align="start">← Vorige (${esc(fullName(prev as Partial<Student>))})</button>`
      : '') +
    (next
      ? `<button class="btn btn--secondary" id="prof-next">Volgende (${esc(fullName(next as Partial<Student>))}) →</button>`
      : '');

  if (!d.history.length) {
    openModal({
      key: 'profile',
      title: name,
      badge: d.student.stamklas ?? '',
      subtitle: subtitle(d),
      className: 'modal-profile',
      bodyClass: 'dlg-body--tinted',
      footerHtml,
      body: '<p class="hint">Nog geen scores voor deze leerling.</p>',
      onShow: (el: HTMLElement, dialog: Dialog) => {
        watchProfile(dialog, { studentId, year, peers, activeTab });
        wireFooter(el, dialog);
      },
    });
    return;
  }

  const yearLabel = (yr: string) => {
    const jl = d.jaarlaagByYear[yr];
    return jl ? `${yr} · jaarlaag ${jl}` : yr;
  };
  const lastYear = d.years[d.years.length - 1]!;
  let bouw: Bouw =
    bouwVan(d.currentJaarlaag, d.student.schoolsoort, d.counted.at(-1)?.exam.schoolsoort) ??
    'onderbouw';
  let jaar = lastYear;
  let rttiKey = lastYear;
  let taxonomie: TaxonomieMetNiveaus | null = null;
  /** The taxonomie that the sectie has voorop for the vak of the student's classes (M6 decision 54). */
  const voorop = () =>
    taxonomieVoorop(Store.getSchoolSync().secties?.[Store.getActiveSubject() ?? '']?.taxonomie, [
      ...new Set(
        (Store.getGroupsSync(lastYear) as Group[])
          .filter((g) => g.student_ids.includes(d.student.id))
          .map((g) => classVak(g) ?? ''),
      ),
    ]);
  let owKeuze = voor?.keuze ?? 'jaar';
  let onderwerpen = voor?.stand ?? null;
  const yearOptions = d.years.map((yr): [string, string] => [yr, yr]);
  const rendered = new Set<TabId>();
  let vergelijkingen: Promise<YearComparison[]> | null = null;
  let root: HTMLElement | null = null;
  let barTests = d.counted.filter((t) => t.bouw === bouw);

  function wireFooter(el: HTMLElement, dialog: Dialog & { activeTab?: string }) {
    el.querySelector('#prof-prev')?.addEventListener('click', () =>
      openProfielModal(prev!.id, peers, (dialog.activeTab ?? activeTab) as TabId),
    );
    el.querySelector('#prof-next')?.addEventListener('click', () =>
      openProfielModal(next!.id, peers, (dialog.activeTab ?? activeTab) as TabId),
    );
  }

  const fill = (host: HTMLElement | null | undefined, html: string) => {
    if (!host) return;
    host.innerHTML = html;
    applyStyleData(host);
  };

  function renderBars() {
    barTests = d!.counted.filter((t) => t.bouw === bouw);
    fill(root?.querySelector<HTMLElement>('.pf-bars-host'), barsHtml(barTests, yearLabel));
  }

  /** The per-test rows of a school year or of the SE; the averages are read per test. */
  async function renderTests() {
    const host = root?.querySelector<HTMLElement>('.pf-tests-host');
    if (!host) return;
    const key = jaar;
    const se = key === 'se';
    const tests = se ? seAttempts(d!) : d!.attempts.filter((t) => t.exam.academic_year === key);
    if (!tests.length)
      return fill(
        host,
        `<p class="hint ov-empty">${se ? 'Geen cijfers voor SE-toetsen.' : 'Geen cijfers in dit schooljaar.'}</p>`,
      );
    const rows: string[] = [];
    for (const t of tests) {
      const yr = t.exam.academic_year ?? '';
      // With two marks a row for each, next to the average of that mark.
      const cijfers = t.cijfers ?? [{ niveau: eigenNiveau(d!, t.exam), grade: t.res.grade }];
      for (const { niveau, grade } of cijfers) {
        const s = await examStats(yr, t.exam, niveau);
        const naam = `<span class="pf-dumb__title">${esc(t.exam.title ?? '')}</span>`;
        const title = t.cijfers
          ? `<span class="pf-dumb__kop">${naam}<span class="pf-dumb__cijfer">· ${niveau}</span></span>`
          : naam;
        rows.push(
          dumbRowHtml(
            examBadgeHtml(t.exam) +
              (se
                ? `<span class="pf-dumb__two">${title}<span class="pf-dumb__year">${esc(yearLabel(yr))}</span></span>`
                : title),
            grade,
            s,
            'Toetsgemiddelde',
            first,
          ),
        );
      }
    }
    if (key === jaar && host.isConnected) fill(host, rows.join('') + axisRowHtml());
  }

  /** The cards of the levels, and the name of their taxonomie above them. */
  function toonNiveaus() {
    const keus = gekozenTaxonomie(d!, rttiKey, voorop(), taxonomie);
    const kop = root?.querySelector('.pf-rtti-kop');
    if (kop) kop.textContent = `${TAXONOMIEEN[keus].naam}-scores per toets`;
    fill(
      root?.querySelector<HTMLElement>('.pf-rtti-host'),
      rttiCardsHtml(d!, rttiKey, yearLabel, voorop(), keus),
    );
  }

  /** By the choice of the sectie (M5 decision 51). */
  function toonOnderwerpen() {
    const sectie = Store.getActiveSubject() as string | null;
    const telling = tellingVan(Store.getSchoolSync().secties?.[sectie ?? '']);
    if (onderwerpen)
      fill(
        root?.querySelector<HTMLElement>('.pf-ow-host'),
        profielOnderwerpenHtml(onderwerpen, owKeuze, telling),
      );
  }

  let onderwerpLezing = 0;
  /** Of two readings the last one is shown. */
  async function leesOnderwerpen() {
    const nr = ++onderwerpLezing;
    try {
      const stand = await laadProfielOnderwerpen(d!, year);
      if (nr !== onderwerpLezing) return;
      onderwerpen = stand;
      toonOnderwerpen();
    } catch {
      if (nr !== onderwerpLezing) return;
      onderwerpen = null;
      fill(root?.querySelector<HTMLElement>('.pf-ow-host'), emptyHtml(LOAD_FAILED));
    }
  }

  function render(tab: TabId) {
    if (!root || rendered.has(tab)) return;
    const pane = root.querySelector<HTMLElement>(`#tab-${tab}`);
    if (!pane) return;
    rendered.add(tab);
    if (tab === 'cijferverloop') {
      pane.innerHTML =
        `<div class="ov-stack">` +
        card(
          'Cijferverloop',
          toggleHtml(
            'bouw',
            [
              ['onderbouw', 'Onderbouw'],
              ['bovenbouw', 'Bovenbouw'],
            ],
            bouw,
          ),
          `${BAR_LEGEND}<div class="pf-bars-host"></div>`,
        ) +
        card(
          'Ten opzichte van het toetsgemiddelde',
          toggleHtml('jaar', [...yearOptions, ['se', 'SE']], jaar),
          `${dumbLegend(first, 'Toetsgemiddelde')}<div class="pf-tests-host">${skelBlock(160)}</div>`,
        ) +
        card(
          'Gemiddeld cijfer per jaar, ten opzichte van de jaarlaag',
          '',
          `${dumbLegend(first, 'Jaarlaaggemiddelde')}<div class="pf-years-host">${skelBlock(100)}</div>`,
        ) +
        `</div>`;
      applyStyleData(pane);
      renderBars();
      void renderTests().catch(() =>
        fill(root?.querySelector<HTMLElement>('.pf-tests-host'), emptyHtml(LOAD_FAILED)),
      );
      const years = pane.querySelector<HTMLElement>('.pf-years-host');
      void vergelijkingen!
        .then((rows) => fill(years, yearRowsHtml(rows, yearLabel, first)))
        .catch(() => fill(years, emptyHtml(LOAD_FAILED)));
    } else if (tab === 'onderwerpen') {
      const keuzes: [OnderwerpKeuze, string][] = [
        ['jaar', year],
        ['onderbouw', 'Onderbouw'],
        ['bovenbouw', 'Bovenbouw'],
        ['se', 'SE'],
      ];
      pane.innerHTML =
        `<div class="ov-stack">` +
        card(
          'Onderwerpen',
          toggleHtml('ow', keuzes, owKeuze, 'Toetsen'),
          `<div class="pf-ow-host">${skelBlock(200)}</div>`,
        ) +
        `</div>`;
      applyStyleData(pane);
      if (onderwerpen) toonOnderwerpen();
      else void leesOnderwerpen();
    } else {
      pane.innerHTML =
        `<div class="ov-stack">` +
        `<div class="ov-card__head pf-head"><h3 class="ov-card__h3 pf-rtti-kop"></h3><span class="ov-card__spacer"></span>` +
        toggleHtml('rtti', [...yearOptions, ['se', 'Examendossier']], rttiKey) +
        `</div><div class="pf-rtti-host"></div>` +
        card('Observaties per schooljaar', '', obsTableHtml(d!, yearLabel)) +
        `</div>`;
      applyStyleData(pane);
      toonNiveaus();
    }
  }

  const select = (btn: HTMLElement) => {
    btn
      .closest('.btn-toggle-group')
      ?.querySelectorAll<HTMLElement>('.pf-tog')
      .forEach((b) => {
        b.classList.toggle('selected', b === btn);
        b.setAttribute('aria-pressed', String(b === btn));
      });
  };

  const panes = TABS.map(
    ({ id: t }) =>
      `<div class="tab-pane pf-pane${t === activeTab ? '' : ' hidden'}" id="tab-${t}" role="tabpanel">` +
      skelRegion(`<div class="ov-stack">${skelBlock(300)}${skelBlock(200)}</div>`) +
      `</div>`,
  ).join('');

  openModal({
    key: 'profile',
    title: name,
    badge: d.student.stamklas ?? '',
    subtitle: subtitle(d),
    className: 'modal-profile',
    size: 'xl',
    fixedHeight: true,
    grow: true,
    bodyClass: 'dlg-body--tinted',
    tabs: TABS,
    activeTab,
    onTab: (id: string) => {
      root
        ?.querySelectorAll<HTMLElement>('.pf-pane')
        .forEach((p) => p.classList.toggle('hidden', p.id !== `tab-${id}`));
      render(id as TabId);
    },
    footerHtml,
    body: panes,
    onShow: (el: HTMLElement, dlg: Dialog) => {
      root = el;
      watchProfile(dlg, { studentId, year, peers, activeTab, keuze: () => owKeuze });
      wireFooter(el, dlg);
      // The lists of the sectie, and how a question with several onderwerpen counts.
      const opnieuw = () => {
        if (rendered.has('onderwerpen')) void leesOnderwerpen();
      };
      onModalSync('other', (ev) => {
        if (ev.relPath.startsWith('eindtermen/')) opnieuw();
      });
      onModalSync('school', opnieuw);
      // Removed with the modal (review 29 n4).
      dlg.onCleanup(
        installGradeTips(el, (key) => {
          const t = key.startsWith('b') ? barTests[Number(key.slice(1))] : undefined;
          return t ? barTip(t) : null;
        }),
      );
      el.addEventListener('click', (e) => {
        const wissel = gekozenWissel(e.target as Element);
        if (wissel?.soort === 'taxonomie') {
          taxonomie = wissel.waarde as TaxonomieMetNiveaus;
          toonNiveaus();
          return focusWissel(el, 'taxonomie');
        }
        const btn = (e.target as HTMLElement).closest<HTMLElement>('.pf-tog');
        if (!btn) return;
        select(btn);
        if (btn.dataset.bouw) {
          bouw = btn.dataset.bouw === 'bovenbouw' ? 'bovenbouw' : 'onderbouw';
          renderBars();
        } else if (btn.dataset.jaar) {
          jaar = btn.dataset.jaar;
          void renderTests().catch(() =>
            fill(el.querySelector<HTMLElement>('.pf-tests-host'), emptyHtml(LOAD_FAILED)),
          );
        } else if (btn.dataset.ow) {
          owKeuze = btn.dataset.ow as OnderwerpKeuze;
          toonOnderwerpen();
        } else if (btn.dataset.rtti) {
          rttiKey = btn.dataset.rtti;
          toonNiveaus();
        }
      });
    },
  });
  vergelijkingen = yearComparisons(d);
  render(activeTab);
  const gemiddelden = gemiddeldenText(await vergelijkingen.catch(() => []), year);
  const sub = gemiddelden && root ? (root as HTMLElement).querySelector('.dlg-subtitle') : null;
  if (sub) sub.textContent = `${subtitle(d)} · ${gemiddelden}`;
}
