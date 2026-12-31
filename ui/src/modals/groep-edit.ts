// SPDX-License-Identifier: AGPL-3.0-or-later

// "Groep toevoegen" / "Groep bewerken" and deleting a group (TS in step 44b; the CSV imports
// are in groep-import.ts). Editing shows the students of the jaarlaag against every group of
// the same vak and jaarlaag, so a student moves between groups in one save.

import { sectieKeys, sectieNaam, vakkenInJaarlaag, vakNaam, vakTaught } from '../domain/vakken';
import { alertDialog, confirmDialog } from '../components/dialog';
import { groupWrites, inBothText, newInBoth } from '../domain/combined-vakken';
import { membershipChanges, removeWithDataText, removedWithData } from '../domain/group-membership';
import {
  compareStudents,
  fullName,
  makeGroupId,
  groupVakAfterEdit,
  parseGroupName,
  studentJaarlaag,
} from '../domain/ids';
import { mixGeweigerd, mixTekst } from '../domain/mix';
import { SCHOOLSOORTEN } from '../domain/schoolsoort';
import type { Group, Student, StudentId } from '../domain/types';
import { renderGroepen } from '../screens/groepen';
import {
  closeModal,
  formSnapshot,
  guardModalClose,
  onModalSync,
  openModal,
  showReloadNotice,
} from '../shell/modals';
import { toast } from '../shell/toast';
import { groupsYear } from '../shell/year-selects';
import { Store, type User } from '../store';
import { changedByName } from '../sync';
import { esc } from '../utils/html';

const JAARLAGEN = ['1', '2', '3', '4', '5', '6'];

const EMPTY_GROUP: Group = {
  id: '',
  name: '',
  jaarlaag: '',
  schoolsoort: [],
  docenten: [],
  student_ids: [],
};

const sameList = (a: readonly string[], b: readonly string[]) =>
  JSON.stringify(a) === JSON.stringify(b);

function toggleButtons(
  items: readonly { value: string; label: string }[],
  cls: string,
  attr: string,
  selected: (value: string) => boolean,
  disabled: (value: string) => boolean,
): string {
  return items
    .map(({ value, label }) => {
      const off = disabled(value);
      const c = `tog-btn ${cls}${selected(value) ? ' selected' : ''}${off ? ' tog-btn-disabled' : ''}`;
      return `<button type="button" class="${c}" data-${attr}="${value}"${off ? ' disabled' : ''}>${label}</button>`;
    })
    .join('');
}

/** The active teachers that teach `subject` and share a schoolsoort, as toggles. */
function docentHtml(
  users: readonly User[],
  selectedSS: readonly string[],
  selectedIds: readonly string[],
  subject: string | null,
): string {
  const vak = subject || Store.getActiveSubject() || null;
  const offered = users.filter(
    (u) =>
      !u.isAdmin &&
      u.actief &&
      (!vak || (u.vakken ?? []).includes(vak)) &&
      (selectedSS.length === 0 || (u.schoolsoort ?? []).some((ss) => selectedSS.includes(ss))),
  );
  if (offered.length === 0) {
    return `<span class="form-hint muted">Geen docenten beschikbaar voor deze sectie en schoolsoort.</span>`;
  }
  return offered
    .map((u) => {
      const sel = selectedIds.includes(u.id);
      return `<button type="button" class="tog-btn tog-btn--control docent-toggle${sel ? ' selected' : ''}" data-docent-id="${esc(u.id)}">${esc(fullName(u))}</button>`;
    })
    .join('');
}

/** The students of the year against the groups of the same vak and jaarlaag. */
function studentsSectionHtml(group: Group, students: Student[], groupsInJaarlaag: Group[]) {
  const headerCols = groupsInJaarlaag
    .map((g) => `<th class="gst-group-th">${esc(g.name)}</th>`)
    .join('');
  const rows = students
    .map((s) => {
      const jl = studentJaarlaag(s);
      const cols = groupsInJaarlaag
        .map((g) => {
          const checked = g.student_ids.includes(s.id) ? 'checked' : '';
          return `<td class="gst-check-td"><input type="checkbox"
              data-student-id="${esc(s.id)}"
              data-group-id="${esc(g.id)}"
              data-vak="${esc(g.vak ?? '')}"
              ${checked} /></td>`;
        })
        .join('');
      return `<tr data-student-id="${esc(s.id)}" data-stamklas-jl="${esc(jl)}">
          <td>${esc(fullName(s))}</td>
          <td class="gst-stamklas">${esc(s.stamklas ?? '')}</td>
          ${cols}
        </tr>`;
    })
    .join('');
  return `
      <div class="gst-label-row">
        <label>Leerlingen</label>
        ${group.jaarlaag ? `<button type="button" id="f-g-jl-filter" class="btn btn--primary btn--sm" data-active="1">Alleen leerlingen van jaarlaag ${esc(String(group.jaarlaag))} tonen</button>` : ''}
      </div>
      <div class="gst-scroll">
        <table class="gst-table">
          <thead>
            <tr>
              <th>Naam</th>
              <th>Stamklas</th>
              ${headerCols}
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>`;
}

type GroupField = 'name' | 'jaarlaag' | 'subject' | 'vak';

/** The vakken the group can have: those of its sectie, leerjaar and schoolsoort, and its own. */
function vakkenVoorGroep(
  group: Group,
  at: { subject: string; jaarlaag: string; schoolsoort: readonly string[] },
): string[] {
  if (!at.jaarlaag) return [];
  const here = group.subject === at.subject && String(group.jaarlaag) === at.jaarlaag;
  return vakkenInJaarlaag(at.subject, at.jaarlaag)
    .filter(([key, v]) => (here && group.vak === key) || vakTaught(v, at.jaarlaag, at.schoolsoort))
    .map(([key]) => key);
}

function sectieFieldHtml(subject: string | undefined, locked: boolean, cls = ''): string {
  const options = sectieKeys().map(
    (key) =>
      `<option value="${esc(key)}"${key === subject ? ' selected' : ''}>${esc(sectieNaam(key))}</option>`,
  );
  if (!subject) options.unshift('<option value="" selected>Kies een sectie</option>');
  return `
      <div class="${cls}form-group">
        <label for="f-g-sectie">Sectie</label>
        <select id="f-g-sectie"${locked ? ' disabled' : ''}>${options.join('')}</select>
      </div>`;
}

interface FormHtml {
  isEdit: boolean;
  locked: boolean;
  hasStudents: boolean;
  group: Group;
  schoolsoortHtml: string;
  sectieHtml: string;
  jaarlaagHtml: string;
  docentenHtml: string;
}

function fieldsHtml(f: FormHtml): string {
  const name = esc(f.group.name);
  if (f.isEdit) {
    return `
    <div class="u-gap-20 form-row">
      <div class="u-flex-1 u-min-w-0 form-group">
        <label>Naam (bijv. 6nat4 of 2anat)</label>
        <input id="f-gname" type="text" value="${name}" ${f.locked ? 'disabled' : ''} />
      </div>
      <div class="u-flex-none form-group">
        <label>Schoolsoort</label>
        <div class="vak-toggle-group vak-toggle-group--nowrap">${f.schoolsoortHtml}</div>
      </div>
    </div>
    <div class="u-gap-20 u-mt-4 form-row">
      ${f.sectieHtml}
      <div class="u-flex-auto u-mb-0 form-group">
        <label>Leerjaar</label>
        <div class="btn-toggle-group">${f.jaarlaagHtml}</div>
      </div>
      <div class="u-flex-1 u-min-w-0 u-mb-0 form-group">
        <label>Vak</label>
        <div class="vak-toggle-group" id="f-g-vakken"></div>
      </div>
    </div>
    <div class="u-mt-8 form-row">
      <div class="u-flex-1 u-min-w-0 u-mb-0 form-group">
        <label>Docent(en)</label>
        <div class="vak-toggle-group" id="f-g-docenten">${f.docentenHtml}</div>
      </div>
    </div>
  `;
  }
  return `
    <div class="form-group">
      <label>Naam (bijv. 6nat4 of 2anat)</label>
      <input id="f-gname" type="text" value="${name}" ${f.hasStudents ? 'disabled' : ''} />
    </div>
    <div class="form-group">
      <label>Schoolsoort</label>
      <div class="vak-toggle-group">${f.schoolsoortHtml}</div>
    </div>
    ${f.sectieHtml}
    <div class="form-group">
      <label>Leerjaar</label>
      <div class="btn-toggle-group">${f.jaarlaagHtml}</div>
    </div>
    <div class="form-group">
      <label>Vak</label>
      <div class="vak-toggle-group" id="f-g-vakken"></div>
    </div>
  `;
}

export async function openGroupModal(id: string | null): Promise<void> {
  const year = groupsYear();
  const [allStudents, users] = await Promise.all([Store.getStudents(year), Store.loadUsers()]);
  // A sorted copy: the Store's cached list keeps its own order.
  const students = [...allStudents].sort(
    (a, b) =>
      (a.stamklas ?? '').localeCompare(b.stamklas ?? '', 'nl', { numeric: true }) ||
      compareStudents(a, b),
  );

  let group: Group = structuredClone(EMPTY_GROUP);
  let groupsInJaarlaag: Group[] = [];
  if (id) {
    const found = (await Store.getGroups(year)).find((g) => g.id === id);
    if (found) group = structuredClone(found);
    groupsInJaarlaag = Store.getGroupsSync(year)
      .filter((g) => String(g.jaarlaag) === String(group.jaarlaag) && g.subject === group.subject)
      .sort((a, b) => a.name.localeCompare(b.name));
  }

  const hasStudents = group.student_ids.length > 0;
  const isEdit = !!id;
  // Step 7b, decision 13: the sectievoorzitter changes only the composition and the teachers of
  // the groups of their vak; the other fields stay locked.
  const voorzitter =
    isEdit && !Store.isAdminActive() && Store.isSectiebestuurActive(group.subject ?? '');
  if (!Store.isAdminActive() && !voorzitter) return;
  const locked = hasStudents || voorzitter;
  const fieldsLocked = isEdit && locked;
  // An unknown vak can still be filled in when the group has students (M3 decision 63).
  const vakUnknown = hasStudents && !group.vak;
  const vakLocked = isEdit && locked && (voorzitter || !vakUnknown);

  const schoolSS = Store.getSchoolSync().schoolsoort ?? [];
  const groupSS = (group.schoolsoort as string[] | undefined) ?? [];
  const form: FormHtml = {
    isEdit,
    locked,
    hasStudents,
    group,
    jaarlaagHtml: toggleButtons(
      JAARLAGEN.map((jl) => ({ value: jl, label: jl })),
      'tog-btn--square jl-btn jl-toggle',
      'jl',
      (jl) => String(group.jaarlaag) === jl,
      () => fieldsLocked,
    ),
    schoolsoortHtml: toggleButtons(
      SCHOOLSOORTEN.map((ss) => ({ value: ss, label: ss })),
      'tog-btn--control ss-toggle',
      'ss',
      (ss) => groupSS.includes(ss),
      (ss) => fieldsLocked || (schoolSS.length > 0 && !schoolSS.includes(ss)),
    ),
    sectieHtml: sectieFieldHtml(group.subject, fieldsLocked, isEdit ? 'u-flex-auto u-mb-0 ' : ''),
    docentenHtml: docentHtml(users, groupSS, group.docenten ?? [], group.subject ?? null),
  };

  const hint = voorzitter
    ? '<span class="u-d-block u-mt-8 form-hint muted">Als sectievoorzitter wijzig je de leerlingen en docenten van de groep. Naam, leerjaar, schoolsoort, sectie en vak wijzigt de beheerder.</span>'
    : vakUnknown
      ? '<span class="u-d-block u-mt-8 form-hint muted">Het vak van deze groep is onbekend: kies het hier. Naam, leerjaar, schoolsoort en sectie kunnen niet worden gewijzigd zolang er leerlingen in de groep zitten.</span>'
      : hasStudents
        ? '<span class="u-d-block u-mt-8 form-hint muted">Naam, leerjaar, schoolsoort, sectie en vak kunnen niet worden gewijzigd zolang er leerlingen in de groep zitten.</span>'
        : '';

  let save: (() => Promise<void>) | null = null; // set below; the footer's Opslaan calls it
  const dialog = openModal({
    key: 'group-edit',
    title: id ? 'Groep bewerken' : 'Groep toevoegen',
    subtitle: id ? `${group.name} · ${year}` : year,
    size: 'lg',
    fixedHeight: isEdit,
    footer: [
      { label: 'Annuleren', variant: 'secondary', onClick: 'close' },
      { label: 'Opslaan', variant: 'primary', id: 'save', onClick: () => save?.() },
    ],
    body: `
    ${fieldsHtml(form)}
    ${
      !isEdit
        ? `
    <div class="u-mb-0 form-group">
      <label>Docent(en)</label>
      <div class="vak-toggle-group" id="f-g-docenten">${form.docentenHtml}</div>
    </div>`
        : ''
    }
    ${hint}
    ${isEdit ? `<div class="u-mt-16 form-group">${studentsSectionHtml(group, students, groupsInJaarlaag)}</div>` : ''}
  `,
  });
  const el = dialog.body;
  const all = (sel: string) => [...el.querySelectorAll<HTMLElement>(sel)];
  const selectedValues = (sel: string, key: string) =>
    all(`${sel}.selected`).map((b) => b.dataset[key] ?? '');

  // A colleague changed or removed this group while it is being edited.
  if (id) {
    onModalSync('group', async (ev) => {
      if (ev.id !== id || ev.year !== year) return;
      const who = await changedByName(ev);
      if (!ev.after) {
        showReloadNotice(`Deze groep is verwijderd door ${who}.`, () => {
          closeModal();
          void renderGroepen();
        });
      } else {
        showReloadNotice(
          `Deze groep is gewijzigd door ${who}. Het venster wordt opnieuw geladen.`,
          () => void openGroupModal(id),
        );
      }
    });
  }

  // The docent toggles follow the chosen vak and schoolsoorten.
  const wireDocenten = () => {
    for (const btn of all('.docent-toggle')) {
      btn.addEventListener('click', () => btn.classList.toggle('selected'));
    }
  };
  const updateDocenten = () => {
    const host = el.querySelector('#f-g-docenten');
    if (!host) return;
    host.innerHTML = docentHtml(
      users,
      selectedValues('.ss-toggle', 'ss'),
      selectedValues('.docent-toggle', 'docentId'),
      sectie() || null,
    );
    wireDocenten();
  };
  const sectie = () => el.querySelector<HTMLSelectElement>('#f-g-sectie')?.value ?? '';
  // The vak follows the name, sectie, leerjaar and schoolsoort until one is clicked.
  let gekozenVak: string | null = null;
  const vakScope = () => ({
    name: el.querySelector<HTMLInputElement>('#f-gname')?.value.trim() ?? '',
    subject: sectie(),
    jaarlaag: selectedValues('.jl-toggle', 'jl')[0] ?? '',
    schoolsoort: selectedValues('.ss-toggle', 'ss'),
  });
  const updateVakken = () => {
    const host = el.querySelector<HTMLElement>('#f-g-vakken');
    if (!host) return;
    const at = vakScope();
    const offered = vakkenVoorGroep(group, at);
    if (gekozenVak && !offered.includes(gekozenVak)) gekozenVak = null;
    const derived = isEdit
      ? groupVakAfterEdit(group, at)
      : parseGroupName(at.name, at.subject, at.schoolsoort).vak;
    const on = gekozenVak ?? (offered.length === 1 ? offered[0]! : derived);
    host.innerHTML = offered.length
      ? toggleButtons(
          offered.map((key) => ({ value: key, label: esc(vakNaam(key)) })),
          'tog-btn--control vak-g-btn',
          'vak',
          (key) => key === on,
          () => vakLocked,
        )
      : `<span class="form-hint muted">${
          at.subject && at.jaarlaag
            ? 'Deze sectie heeft geen vak in dit leerjaar en deze schoolsoort.'
            : 'Kies eerst de sectie en het leerjaar.'
        }</span>`;
    for (const btn of host.querySelectorAll<HTMLElement>('.vak-g-btn'))
      btn.addEventListener('click', () => {
        gekozenVak = btn.dataset.vak!;
        for (const b of host.querySelectorAll('.vak-g-btn'))
          b.classList.toggle('selected', b === btn);
      });
  };
  const single = (sel: string, after?: () => void) => {
    const buttons = all(sel);
    for (const btn of buttons) {
      btn.addEventListener('click', () => {
        for (const b of buttons) b.classList.toggle('selected', b === btn);
        after?.();
      });
    }
  };
  el.querySelector('#f-g-sectie')?.addEventListener('change', () => {
    updateDocenten();
    updateVakken();
  });
  el.querySelector('#f-gname')?.addEventListener('input', updateVakken);
  single('.jl-toggle', updateVakken);
  for (const btn of all('.ss-toggle')) {
    btn.addEventListener('click', () => {
      btn.classList.toggle('selected');
      updateDocenten();
      updateVakken();
    });
  }
  wireDocenten();
  updateVakken();

  // "Alleen leerlingen van jaarlaag N tonen" (on at first).
  const filterBtn = el.querySelector<HTMLElement>('#f-g-jl-filter');
  const applyFilter = (active: boolean) => {
    for (const row of el.querySelectorAll<HTMLElement>('tbody tr')) {
      row.style.display =
        !active || row.dataset.stamklasJl === String(group.jaarlaag) ? '' : 'none';
    }
  };
  if (filterBtn) {
    applyFilter(true);
    filterBtn.addEventListener('click', () => {
      const active = filterBtn.dataset.active !== '1';
      filterBtn.dataset.active = active ? '1' : '0';
      filterBtn.classList.toggle('btn--primary', active);
      filterBtn.classList.toggle('btn--secondary', !active);
      applyFilter(active);
    });
  }

  // A student is in one group per vak and jaarlaag: checking a
  // box unchecks the student's other ones.
  if (isEdit) {
    el.querySelector('tbody')?.addEventListener('change', (e) => {
      const box = e.target as HTMLInputElement;
      if (box.type !== 'checkbox' || !box.checked) return;
      const { vak } = box.dataset;
      const several = vakkenInJaarlaag(group.subject, group.jaarlaag).length > 1;
      const others = el.querySelectorAll<HTMLInputElement>(
        `tbody input[type="checkbox"][data-student-id="${box.dataset.studentId}"]`,
      );
      for (const cb of others) {
        if (cb === box) continue;
        if (!several || (vak && cb.dataset.vak === vak)) cb.checked = false;
      }
    });
  }

  // ✕, Escape, the backdrop, the window close and a logout ask first (review 1.0 M8, 09 m3); the
  // membership table's boxes count too.
  const initial = formSnapshot(el);
  guardModalClose(() => formSnapshot(el) !== initial, null, dialog);

  save = async () => {
    const nameInput = el.querySelector<HTMLInputElement>('#f-gname');
    const name = locked ? group.name : (nameInput?.value.trim() ?? '');
    if (!name) {
      toast('Vul een naam in.', 'error');
      return;
    }
    const jaarlaag = selectedValues('.jl-toggle', 'jl')[0];
    if (!jaarlaag) {
      toast('Selecteer een jaarlaag.', 'error');
      return;
    }
    const schoolsoort = selectedValues('.ss-toggle', 'ss');
    if (schoolsoort.length === 0) {
      toast('Selecteer minimaal één schoolsoort.', 'error');
      return;
    }
    if (mixGeweigerd(isEdit ? group : null, { schoolsoort, jaarlaag })) {
      await alertDialog(mixTekst({ schoolsoort, jaarlaag }), {
        title: 'Deze niveaus kunnen niet samen',
      });
      return;
    }
    const docenten = selectedValues('.docent-toggle', 'docentId');
    const subject = sectie();
    if (!subject) {
      toast('Selecteer een sectie.', 'error');
      return;
    }
    const vak = vakLocked ? group.vak : selectedValues('.vak-g-btn', 'vak')[0];
    if (!vakLocked && !vak && el.querySelector('.vak-g-btn')) {
      toast('Selecteer een vak.', 'error');
      return;
    }
    const { before, after } = groupsAsTicked(el, groupsInJaarlaag, { ...group, vak });
    const both = isEdit ? newInBoth(Store.getSchoolSync(), before, after)[0] : undefined;
    if (both) {
      const label = (sid: string) => {
        const st = allStudents.find((s) => String(s.id) === sid);
        return st ? `${fullName(st)} (${sid})` : `Leerling ${sid}`;
      };
      await alertDialog(inBothText(Store.getSchoolSync(), both, label), {
        title: 'Leerling in twee gecombineerde vakken',
      });
      return;
    }
    if (vakUnknown && vak && !voorzitter) {
      const ok = await confirmDialog(
        `${group.name} krijgt het vak ${vakNaam(vak)}. Zolang er leerlingen in de groep zitten, kun je dat daarna niet meer wijzigen.`,
        { okLabel: 'Doorgaan' },
      );
      if (!ok) return;
    }
    const fields = { name, jaarlaag, subject, vak };
    const editable: GroupField[] = !locked
      ? ['name', 'jaarlaag', 'subject', 'vak']
      : vakLocked
        ? []
        : ['vak'];

    if (isEdit) {
      const saved = await saveMembership(el, {
        ...{ year, group, after, editable },
        fields: { ...fields, schoolsoort, docenten },
      });
      if (!saved) return;
    } else {
      await Store.upsertGroup(
        { id: makeGroupId(), ...fields, schoolsoort, docenten, student_ids: [] },
        year,
      );
    }
    dialog.close();
    toast('Groep opgeslagen.', 'success');
    void renderGroepen();
  };
}

/**
 * The groups of the vak and jaarlaag as the table was drawn and as it is ticked now; `edited` has
 * the vak that is chosen for it.
 */
function groupsAsTicked(
  el: HTMLElement,
  groups: readonly Group[],
  edited: Group,
): { before: Group[]; after: Group[] } {
  const boxes = [...el.querySelectorAll<HTMLInputElement>('tbody input[type="checkbox"]')];
  const as = (g: Group, on: (cb: HTMLInputElement) => boolean): Group => {
    const own = boxes.filter((cb) => cb.dataset.groupId === g.id);
    const drawn = new Set(own.map((cb) => cb.dataset.studentId));
    const ticked = own.filter(on).map((cb) => cb.dataset.studentId as StudentId);
    // Who is in the group and not in the table (no longer in the year) stays.
    return { ...g, student_ids: [...g.student_ids.filter((s) => !drawn.has(s)), ...ticked] };
  };
  return {
    before: groups.map((g) => as(g, (cb) => cb.defaultChecked)),
    after: groups.map((g) => as(g.id === edited.id ? edited : g, (cb) => cb.checked)),
  };
}

/**
 * Saves the edited group and the membership of the groups of its vak and jaarlaag: only what
 * the teacher changed, as a delta on the groups as they are on disk now (decision 225), so a
 * colleague's change since the dialog opened stays. A refusal half-way undoes the groups already
 * written and throws (review 1.0 m10). False when the teacher cancelled (a student with scores
 * would leave a group).
 */
async function saveMembership(
  el: HTMLElement,
  edit: {
    year: string;
    group: Group;
    /** The groups as they will be. */
    after: readonly Group[];
    /** Which of the fixed fields may change. */
    editable: readonly GroupField[];
    fields: Record<'name' | 'jaarlaag' | 'subject', string> & {
      vak: string | undefined;
      schoolsoort: string[];
      docenten: string[];
    };
  },
): Promise<boolean> {
  const { year, group, after, editable, fields } = edit;
  // A box as drawn at open is its `checked` attribute (`defaultChecked`).
  const changes = membershipChanges(
    [...el.querySelectorAll<HTMLInputElement>('tbody input[type="checkbox"]')].map((cb) => ({
      groupId: cb.dataset.groupId ?? '',
      studentId: cb.dataset.studentId ?? '',
      was: cb.defaultChecked,
      now: cb.checked,
    })),
  );

  // edit-locks.md 2.2: a student with scores the teacher takes out of a group is asked about.
  const removals = changes.map((c) => ({ before: c.remove, after: [] }));
  if (removals.some((c) => c.before.length)) {
    let withData: Set<string>;
    try {
      withData = new Set((await window.maatwerk.studentsWithData(year)).map(String));
    } catch (e) {
      console.warn('[groep] studentsWithData', e);
      withData = new Set(removals.flatMap((c) => c.before)); // fail closed: ask
    }
    const leaving = removedWithData(removals, withData);
    if (leaving.length) {
      const known = Store.getStudentsSync(year);
      const names = leaving.map((sid) => {
        const st = known.find((x) => x.id === sid);
        return st ? fullName(st) : sid;
      });
      if (!(await confirmDialog(removeWithDataText(names), { okLabel: 'Doorgaan' }))) return false;
    }
  }

  // The edited group's own fields: only those changed since the dialog opened.
  const own: Partial<Group> = {};
  if (!sameList((group.schoolsoort as string[] | undefined) ?? [], fields.schoolsoort))
    own.schoolsoort = fields.schoolsoort;
  if (!sameList(group.docenten ?? [], fields.docenten)) own.docenten = fields.docenten;
  for (const key of editable) {
    if (String(group[key] ?? '') !== String(fields[key] ?? '')) own[key] = fields[key];
  }
  const deltas = groupWrites(Store.getSchoolSync(), after, changes, group.id, own);
  if (deltas.length) await Store.saveGroupDeltas(year, deltas);
  return true;
}

export async function deleteGroup(id: string): Promise<void> {
  if (!(await confirmDialog('Groep verwijderen?', { okLabel: 'Verwijderen', danger: true }))) {
    return;
  }
  await Store.deleteGroup(id, groupsYear());
  toast('Groep verwijderd.', 'info');
  void renderGroepen();
}
