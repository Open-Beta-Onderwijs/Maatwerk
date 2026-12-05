// SPDX-License-Identifier: AGPL-3.0-or-later

// Berichten in Scores invoeren (step 48, design section 3.1): the header button with the unread
// pill, the 380 px side panel with the exam family's thread, and the column a `#` chip marks.
// Opening the panel marks the thread read. The modal grows by the panel when the window allows
// (decision 122); otherwise the grids narrow and scroll.

import { BerichtenThread, type TagState } from '../../components/berichten/thread';
import {
  examThreadId,
  pillText,
  unreadAria,
  type Suggestion,
  type Tag,
} from '../../domain/berichten';
import { formatNumber } from '../../domain/format';
import { fullName } from '../../domain/ids';
import type { Exam, Group, Observatie, Student } from '../../domain/types';
import { onModalCleanup, onModalSync } from '../../shell/modals';
import { Store } from '../../store';
import type { User } from '../../store/types';
import { esc } from '../../utils/html';
import { ICONS } from '../../utils/icons';
import { gridLayout } from './cells';
import { examGroups } from './roster';
import { session } from './session';

/** The header button, after the N-term stepper (design 3.1). */
export const BERICHTEN_BUTTON_HTML = `<button type="button" class="btn btn--secondary btn--sm ber-open-btn"
  id="sc-berichten" aria-expanded="false" aria-label="${unreadAria(0)}">${ICONS.message}<span>Berichten</span><span class="ber-pill" aria-hidden="true"></span></button>`;

/** "3a, 3b en 3c". */
export function joinNl(items: readonly string[]): string {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} en ${items.at(-1)}`;
}

/** "J. de Vries (VRI)": the colleague label in a chip and the `@` list. */
export function colleagueLabel(u: User): string {
  const initial = u.voornaam?.trim()?.[0];
  const name = [initial ? `${initial}.` : '', u.tussenvoegsel, u.achternaam]
    .filter(Boolean)
    .join(' ');
  const afk = u.afkorting?.trim();
  return afk ? `${name || afk} (${afk})` : name || fullName(u);
}

/** A question's label as the grid heading shows it: "3", "II.2", or P/B/D. */
export function questionLabel(q: Exam['questions'][number]): string {
  const section = String(q.section ?? '').trim();
  const number = String(q.number ?? '').trim();
  if (!number) return q.id;
  return section ? `${section}.${number}` : number;
}

interface Who {
  users: User[];
  groups: Group[];
  students: Student[];
  obs: Observatie[];
  vak: string;
  me: string;
}

/** The people linked to the exam: group teachers, the sectie and the admins (decision 100). */
function linkedIds(who: Who): Set<string> {
  const ids = new Set(who.groups.flatMap((g) => g.docenten ?? []));
  for (const id of [Store.voorzitterOf(who.vak), Store.secretarisOf(who.vak)]) if (id) ids.add(id);
  for (const u of who.users) if (u.isAdmin) ids.add(u.id);
  return ids;
}

function roleOf(who: Who, id: string, linked: readonly string[]): string {
  if (id === Store.voorzitterOf(who.vak)) return 'sectievoorzitter';
  if (id === Store.secretarisOf(who.vak)) return 'sectiesecretaris';
  if (who.users.find((u) => u.id === id)?.isAdmin) return 'beheerder';
  return linked.includes(id) || linkedIds(who).has(id) ? '' : 'getagd';
}

function suggestions(who: Who, exam: Exam, trigger: string): Suggestion[] {
  if (trigger === '@') {
    const linked = linkedIds(who);
    return who.users
      .filter((u) => u.id !== who.me && u.actief !== false)
      .map((u) => ({
        kind: 'collega' as const,
        id: u.id,
        label: colleagueLabel(u),
        sub: linked.has(u.id)
          ? roleOf(who, u.id, []) || 'docent'
          : 'niet gekoppeld, leest mee na tag',
        section: 'Collega’s',
      }))
      .sort((a, b) => a.label.localeCompare(b.label, 'nl'));
  }
  if (trigger === '#') {
    const vragen: Suggestion[] = exam.questions.map((q) => ({
      kind: 'vraag',
      id: q.id,
      label: questionLabel(q),
      sub: [`${formatNumber(q.max_points)} pt`, q.rtti].filter(Boolean).join(' · '),
      section: 'Vragen',
      maxPoints: q.max_points,
      ...(q.rtti ? { rtti: q.rtti } : {}),
    }));
    const obs: Suggestion[] = who.obs.map((o) => ({
      kind: 'observatie',
      id: o.id,
      label: [o.icon, o.naam].filter(Boolean).join(' '),
      section: 'Observaties',
    }));
    return [...vragen, ...obs];
  }
  return who.groups.flatMap((g) =>
    who.students
      .filter((s) => g.student_ids.includes(s.id))
      .map((s) => ({
        kind: 'leerling' as const,
        id: s.id,
        label: fullName(s),
        sub: g.name,
        section: 'Leerlingen',
      })),
  );
}

function tagState(who: Who, exam: Exam, tag: Tag): TagState {
  switch (tag.kind) {
    case 'collega':
      return who.users.some((u) => u.id === tag.id && u.actief !== false)
        ? {}
        : { removed: 'Deze collega werkt hier niet meer' };
    case 'leerling':
      return who.students.some((s) => s.id === tag.id)
        ? {}
        : { removed: 'Deze leerling staat niet meer in de leerlingenlijst' };
    case 'observatie':
      return who.obs.some((o) => o.id === tag.id)
        ? {}
        : { removed: 'Deze observatie hoort niet meer bij de toets' };
    case 'vraag': {
      const q = exam.questions.find((x) => x.id === tag.id);
      if (!q) return { removed: 'Deze vraag bestaat niet meer' };
      const pts = tag.maxPoints ?? q.max_points;
      const rtti = tag.rtti ?? q.rtti;
      if (pts === q.max_points && rtti === q.rtti) return {};
      return {
        changed: `Gewijzigd sinds dit bericht: nu ${formatNumber(q.max_points)} pt${q.rtti ? ` · ${q.rtti}` : ''}`,
      };
    }
    default:
      return {};
  }
}

/** The grid column of a `#` tag, or -1 (as `gridLayout` numbers them). */
function columnOf(exam: Exam, obs: Observatie[], tag: Tag): number {
  const layout = gridLayout(exam, obs.length, []);
  if (tag.kind === 'vraag') {
    const qi = exam.questions.findIndex((q) => q.id === tag.id);
    return qi < 0 ? -1 : layout.firstQCol + qi;
  }
  if (tag.kind === 'observatie') {
    const oi = obs.findIndex((o) => o.id === tag.id);
    return oi < 0 ? -1 : layout.obsStart + oi;
  }
  return -1;
}

/** Wires the button and the panel; call in the modal's `onShow`. */
export async function wireScoreBerichten(el: HTMLElement, exam: Exam, year: string): Promise<void> {
  const btn = el.querySelector<HTMLButtonElement>('#sc-berichten');
  if (!btn) return;
  const thread = examThreadId(year, Store.getExamsSync(year) as Exam[], exam.id);
  const me = Store.getActiveUser()?.id;
  if (Store.isGast() || !thread || !me) {
    btn.remove();
    return;
  }
  const api = window.maatwerk;
  const dlg = el.closest<HTMLElement>('.dlg') ?? el;
  const pill = btn.querySelector<HTMLElement>('.ber-pill')!;
  let panel: { aside: HTMLElement; view: BerichtenThread } | null = null;
  let marked: Tag | null = null;

  const setUnread = (n: number) => {
    pill.textContent = pillText(n);
    btn.setAttribute('aria-label', unreadAria(n));
  };
  const refreshPill = async () => {
    const rows = await api.berichtenThreads().catch(() => []);
    if (!panel) setUnread(rows.find((r) => r.thread === thread)?.unread ?? 0);
  };

  const who = async (): Promise<Who> => ({
    users: Store.getUsersSync() ?? (await Store.loadUsers()),
    groups: examGroups(exam, year),
    students: Store.getStudentsSync(year) as Student[],
    obs: session.activeObs,
    vak: exam.subject ?? Store.getActiveSubject() ?? '',
    me,
  });

  const footerMark = () => {
    const footer = dlg.querySelector<HTMLElement>('.dlg-footer');
    footer?.querySelector('.sc-ber-mark-note')?.remove();
    if (!footer || !marked) return;
    const note = document.createElement('span');
    note.className = 'sc-ber-mark-note';
    const what = marked.kind === 'vraag' ? 'vraag' : 'observatie';
    note.innerHTML = `Gemarkeerd: ${esc(what)} ${esc(marked.label)} <button type="button"
      class="sc-ber-mark-x" aria-label="Markering wissen">${ICONS.x}</button>`;
    note.querySelector('button')!.addEventListener('click', () => mark(null));
    footer.querySelector('#sc-saved')?.before(note);
  };

  const mark = (tag: Tag | null) => {
    const same = tag && marked && tag.kind === marked.kind && tag.id === marked.id;
    marked = same ? null : tag;
    session.berMarkCol = marked ? columnOf(exam, session.activeObs, marked) : -1;
    for (const table of el.querySelectorAll('.score-grid-table')) {
      table.querySelectorAll('thead th').forEach((th, i) => {
        th.classList.toggle('sc-ber-mark', i === session.berMarkCol);
      });
    }
    session.gridInstances.forEach((g) => g.render());
    footerMark();
    panel?.view.refreshChips();
  };

  const close = () => {
    if (!panel) return;
    panel.view.destroy();
    panel.aside.remove();
    panel = null;
    dlg.classList.remove('ber-side-open');
    btn.setAttribute('aria-expanded', 'false');
    btn.classList.remove('is-pressed');
    mark(null);
    void refreshPill();
    btn.focus();
  };

  const open = async () => {
    const w = await who();
    const groups = w.groups.map((g) => g.name);
    const view = new BerichtenThread(
      {
        thread,
        kind: exam.kind === 'po' ? 'po' : 'toets',
        title: exam.title ?? '',
        ...(exam.volgnummer ? { badge: String(exam.volgnummer) } : {}),
        audience: `${groups.length ? `Docenten van ${joinNl(groups)}, ` : ''}sectie ${w.vak} en wie getagd is`,
        me,
        users: new Map(w.users.map((u) => [u.id, u])),
        roleOf: (id, linked) => roleOf(w, id, linked),
        suggestions: (t) => suggestions(w, exam, t),
        tagState: (tag) => tagState(w, exam, tag),
        onTagClick: (tag) => mark(tag),
        isMarked: (tag) => !!marked && marked.kind === tag.kind && marked.id === tag.id,
        compact: true,
        onClose: close,
        onRead: () => setUnread(0),
      },
      api,
    );
    const aside = document.createElement('aside');
    aside.className = 'sc-ber-side';
    aside.append(view.el);
    el.querySelector('#sc-grid-container')!.after(aside);
    panel = { aside, view };
    dlg.classList.add('ber-side-open');
    btn.setAttribute('aria-expanded', 'true');
    btn.classList.add('is-pressed');
    await view.load();
    view.focus();
  };

  btn.addEventListener('click', () => (panel ? close() : void open()));
  onModalSync('bericht', (ev) => {
    if (ev.id === thread && !panel) void refreshPill();
  });
  onModalCleanup(() => {
    panel?.view.destroy();
    panel = null;
    session.berMarkCol = -1;
  });
  await refreshPill();
}
