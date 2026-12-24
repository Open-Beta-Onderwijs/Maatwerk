// SPDX-License-Identifier: AGPL-3.0-or-later

// "Groepen importeren" and "Groepsindeling importeren" from CSV files (split from
// groep-edit.js in step 44b).

import { userMessage } from '../bridge/errors';
import { confirmDialog } from '../components/dialog';
import { splitInBoth } from '../domain/combined-vakken';
import { decodeCsv, parseCSV } from '../domain/csv';
import { candidateName } from '../domain/csv-import';
import { sectieNaam, vakNaam } from '../domain/vakken';
import {
  type CsvGroupRow,
  type GroupOverwrite,
  assignmentsFromCsvRows,
  groupOverwrites,
  groupsFromCsvRows,
  withImportIds,
} from '../domain/groups';
import { fullName } from '../domain/ids';
import type { Student } from '../domain/types';
import { renderGroepen } from '../screens/groepen';
import { closeModal, openModal } from '../shell/modals';
import { toast } from '../shell/toast';
import { Store, type User } from '../store';
import {
  CSV_EXAMPLES,
  type CsvExample,
  csvExampleHtml,
  wireCsvExample,
} from '../utils/csv-example';
import { esc } from '../utils/html';
import { askSchoolYear } from './school-year';

const GROUP_FIELD_LABELS: Record<string, string> = {
  name: 'Naam',
  jaarlaag: 'Leerjaar',
  subject: 'Sectie',
  schoolsoort: 'Schoolsoort',
  vak: 'Vak',
  docenten: 'Docenten',
};

/** The rows of a chosen CSV file. */
async function csvRows(file: File): Promise<Record<string, string>[]> {
  return parseCSV(decodeCsv(new Uint8Array(await file.arrayBuffer()))).rows;
}

interface ImportModal {
  title: string;
  key: string;
  example: CsvExample;
  /** Ids of the file input, the preview and the Importeren button. */
  ids: { input: string; preview: string; button: string };
  year: string;
  /** Reads the file; returns the preview HTML and whether there is something to import. */
  read: (rows: Record<string, string>[]) => { html: string; ok: boolean };
  /** Imports what `read` found; false keeps the modal open. */
  run: () => Promise<boolean>;
  /** The success toast after the import. */
  done: () => string;
}

/** The shared shape of both imports: example, file, preview, Importeren. */
function openImportModal(m: ImportModal): void {
  openModal({
    title: m.title,
    key: m.key,
    subtitle: m.year,
    footerHtml: `
      <button class="btn btn--primary" id="${m.ids.button}" disabled>Importeren</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>
    `,
    body: `
    ${csvExampleHtml(m.example)}
    <div class="form-group">
      <label>CSV-bestand</label>
      <input type="file" id="${m.ids.input}" accept=".csv,.txt" />
    </div>
    <div id="${m.ids.preview}"></div>
    `,
    onShow: (el) => {
      wireCsvExample(el, m.example, window.maatwerk, toast);
      const input = el.querySelector<HTMLInputElement>(`#${m.ids.input}`);
      const preview = el.querySelector<HTMLElement>(`#${m.ids.preview}`);
      const button = el.querySelector<HTMLButtonElement>(`#${m.ids.button}`);
      if (!input || !preview || !button) return;
      let ready = false;
      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) return;
        const { html, ok } = m.read(await csvRows(file));
        preview.innerHTML = html;
        ready = ok;
        button.disabled = !ok;
      });
      button.addEventListener('click', async () => {
        if (!ready) return;
        button.disabled = true; // one import per click
        let imported: boolean;
        try {
          imported = await m.run();
        } finally {
          button.disabled = false;
        }
        if (!imported) return;
        closeModal();
        toast(m.done(), 'success');
        void renderGroepen();
      });
    },
  });
}

/**
 * Old vs new per overwritten group (D34): changed fields, then removed students (red) and
 * added students (green).
 */
function groupOverwritesHtml(
  overwrites: readonly GroupOverwrite[],
  students: readonly Student[],
  users: readonly User[],
): string {
  const studentName = (id: unknown) => {
    const s = students.find((x) => x.id === String(id));
    return s ? fullName(s) : '(onbekende leerling)';
  };
  const show = (field: string, v: unknown) => {
    const list = Array.isArray(v) ? v : v === undefined || v === null || v === '' ? [] : [v];
    const names =
      field === 'docenten'
        ? list.map((id) => {
            const u = users.find((x) => x.id === id);
            return u ? fullName(u) : String(id);
          })
        : list.map(String);
    return names.length ? esc(names.join(', ')) : '—';
  };
  return overwrites
    .map(
      (o) => `
      <h5 class="group-diff-title">${esc(o.name)}</h5>
      <table class="preview-table group-diff"><tbody>
        ${o.fields
          .map(
            (f) =>
              `<tr class="diff-field"><td>${GROUP_FIELD_LABELS[f.field]}</td><td><span class="diff-old">${show(f.field, f.before)}</span> → ${show(f.field, f.after)}</td></tr>`,
          )
          .join('')}
        ${o.removedStudentIds
          .map(
            (id) =>
              `<tr class="diff-removed"><td>− ${esc(String(id))}</td><td>${esc(studentName(id))}</td></tr>`,
          )
          .join('')}
        ${o.addedStudentIds
          .map(
            (id) =>
              `<tr class="diff-added"><td>+ ${esc(String(id))}</td><td>${esc(studentName(id))}</td></tr>`,
          )
          .join('')}
      </tbody></table>`,
    )
    .join('');
}

/** "na → Natuurkunde"; just the name when the cell already says it. */
function vakCell(row: CsvGroupRow): string {
  const name = row.group.vak ? vakNaam(row.group.vak) : sectieNaam(row.group.subject);
  return row.vakRaw.toLowerCase() === name.toLowerCase()
    ? esc(name)
    : `${esc(row.vakRaw)} → ${esc(name)}`;
}

/** Each Docent value and what it matched (decision 110): unmatched red, another vak amber. */
function docentCell(row: CsvGroupRow): string {
  const vak = sectieNaam(row.group.subject);
  return row.docenten
    .map((m) => {
      if (!m.user) {
        const why = m.status === 'ambiguous' ? 'meerdere gebruikers' : 'onbekend';
        return `<span class="csv-bad" data-docent-status="${m.status}">${esc(m.raw)} (${why})</span>`;
      }
      const name = candidateName(m.user);
      const text =
        m.raw.toLowerCase() === name.toLowerCase() ? esc(name) : `${esc(m.raw)} → ${esc(name)}`;
      return m.otherVak
        ? `<span class="csv-warn" data-docent-status="other-vak" title="${esc(`${name} geeft geen ${vak}; wordt toch gekoppeld`)}">${text} (geen ${esc(vak)})</span>`
        : `<span data-docent-status="ok">${text}</span>`;
    })
    .join(', ');
}

/** The groups as they will be imported, with what every Vak and Docent value matched. */
function groupPreviewHtml(rows: readonly CsvGroupRow[]): string {
  if (!rows.length) return '<p class="hint">Geen geldige groepen gevonden.</p>';
  const all = rows.flatMap((r) => r.docenten);
  const bad = all.filter((m) => !m.user).length;
  const other = all.filter((m) => m.otherVak).length;
  const notes = [
    bad
      ? `<p class="csv-note csv-note--invalid">${bad === 1 ? '1 docent' : `${bad} docenten`} niet gevonden (rood): de groep wordt zonder ${bad === 1 ? 'die docent' : 'hen'} geïmporteerd.</p>`
      : '',
    other
      ? `<p class="csv-note csv-note--warn">${other === 1 ? '1 docent geeft' : `${other} docenten geven`} het vak van de groep niet (gemarkeerd): toch gekoppeld.</p>`
      : '',
  ].join('');
  return `
    <p class="u-my-8-4"><strong>${rows.length}</strong> ${rows.length === 1 ? 'groep' : 'groepen'} klaar om te importeren:</p>
    ${notes}
    <div class="csv-preview__scroll">
      <table class="preview-table">
        <thead><tr><th>Naam</th><th>Schoolsoort</th><th>Vak</th><th>Leerjaar</th><th>Docent(en)</th></tr></thead>
        <tbody>${rows
          .map(
            (r) =>
              `<tr><td>${esc(r.group.name)}</td><td>${esc(r.group.schoolsoort.join(', '))}</td><td>${vakCell(r)}</td><td>${esc(r.group.jaarlaag)}</td><td class="csv-cell--wrap">${docentCell(r)}</td></tr>`,
          )
          .join('')}</tbody>
      </table>
    </div>`;
}

async function chooseYear(): Promise<string | null> {
  const cfg = await Store.getConfig();
  return askSchoolYear(cfg.activeYear, Store.listYearsSync());
}

export async function openGroupCSVImport(): Promise<void> {
  const year = await chooseYear();
  if (!year) return;
  const users = await Store.loadUsers();
  let toImport: ReturnType<typeof groupsFromCsvRows>['groups'] = [];
  let imported = 0;

  openImportModal({
    title: 'Groepen importeren',
    key: 'group-import',
    example: CSV_EXAMPLES.groups,
    ids: { input: 'f-csv-groups', preview: 'csv-grp-preview', button: 'f-csv-grp-import' },
    year,
    read: (rows) => {
      const result = groupsFromCsvRows(rows, users);
      for (const message of result.skipped) toast(message, 'error');
      toImport = result.groups;
      return { html: groupPreviewHtml(result.rows), ok: result.groups.length > 0 };
    },
    run: async () => {
      // D34: an import replaces existing groups with the same name, including their students;
      // show what changes and ask first. C10: matched by name, since new ids no longer follow
      // from it.
      const existing = await Store.getGroups(year, null);
      // Each overwritten group carries the version shown in the preview: a colleague's change
      // while the question is open is refused, not overwritten (decision 225, no `force`).
      const seen = new Map(existing.map((g) => [g.id, g._meta]));
      const withIds = withImportIds(existing, toImport).map((g) => ({
        ...g,
        _meta: seen.get(g.id),
      }));
      const overwrites = groupOverwrites(existing, withIds);
      if (
        overwrites.length > 0 &&
        !(await confirmDialog(
          `Deze import overschrijft ${overwrites.length === 1 ? '1 bestaande groep' : `${overwrites.length} bestaande groepen`}. Rood: leerlingen die uit de groep verdwijnen; groen: leerlingen die erbij komen.`,
          {
            title: 'Groepen overschrijven?',
            okLabel: 'Overschrijven',
            danger: true,
            detailsHtml: groupOverwritesHtml(overwrites, Store.getStudentsSync(year), users),
          },
        ))
      ) {
        return false;
      }
      const failed = await Store.upsertGroups(withIds, year);
      imported = withIds.length - failed.length;
      if (failed.length) {
        const why = failed.map(
          ({ group, error }) =>
            `${group.name}: ${(error as { code?: string } | null)?.code === 'conflict' ? 'intussen door iemand anders gewijzigd' : userMessage(error)}`,
        );
        toast(`Niet geïmporteerd: ${why.join('; ')}`, 'error');
      }
      return imported > 0;
    },
    done: () => `${imported} ${imported === 1 ? 'groep' : 'groepen'} geïmporteerd voor ${year}.`,
  });
}

/** The links that are left out: the student would be in both vakken of a combination. */
function refusedHtml(refused: ReturnType<typeof splitInBoth>['refused'], year: string): string {
  if (!refused.length) return '';
  const students = Store.getStudentsSync(year);
  const groups = Store.getGroupsSync(year, null);
  const lines = refused.map(({ assignment: { groupId, studentId }, vakken }) => {
    const student = students.find((s) => s.id === studentId);
    const group = groups.find((g) => g.id === groupId);
    const [a, b] = vakken.map((v) => vakNaam(v));
    return `<li>${esc(`${student ? fullName(student) : 'Leerling'} (${studentId}) in ${group?.name ?? groupId}: zit dan in ${a} en ${b}`)}</li>`;
  });
  return `
    <p class="csv-note csv-note--invalid">${refused.length === 1 ? '1 koppeling wordt' : `${refused.length} koppelingen worden`} overgeslagen: een leerling kan niet in groepen van twee gecombineerde vakken zitten. Wijzig eerst de groepen, of laat de combinatie opheffen bij Instellingen › Combinatievakken / -groepen.</p>
    <ul class="csv-list" data-testid="csv-refused">${lines.join('')}</ul>`;
}

export async function openGroupAssignmentCSVImport(): Promise<void> {
  const year = await chooseYear();
  if (!year) return;
  let assignments: ReturnType<typeof assignmentsFromCsvRows>['assignments'] = [];
  let refused = 0;

  openImportModal({
    title: 'Groepsindeling importeren',
    key: 'group-assignment-import',
    example: CSV_EXAMPLES.assignment,
    ids: {
      input: 'f-csv-assignment',
      preview: 'csv-assignment-preview',
      button: 'f-csv-assignment-import',
    },
    year,
    read: (rows) => {
      const result = assignmentsFromCsvRows(
        rows,
        Store.getGroupsSync(year, null),
        Store.getStudentsSync(year),
      );
      for (const message of result.skipped) toast(message, 'error');
      assignments = result.assignments;
      const groups = Store.getGroupsSync(year, null);
      const split = splitInBoth(Store.getSchoolSync(), groups, assignments);
      const html =
        split.fit.length === 0
          ? '<p class="hint">Geen geldige koppelingen gevonden.</p>'
          : `<p class="u-my-8-4"><strong>${split.fit.length}</strong> ${split.fit.length === 1 ? 'koppeling' : 'koppelingen'} klaar om te importeren.</p>`;
      return { html: html + refusedHtml(split.refused, year), ok: split.fit.length > 0 };
    },
    run: async () => {
      const allGroups = await Store.getGroups(year, null);
      // Again, on the groups as they are now.
      const split = splitInBoth(Store.getSchoolSync(), allGroups, assignments);
      refused = split.refused.length;
      const byGroup = new Map<string, Set<string>>();
      for (const { groupId, studentId } of split.fit) {
        let set = byGroup.get(groupId);
        if (!set) byGroup.set(groupId, (set = new Set()));
        set.add(studentId);
      }
      for (const [groupId, studentIds] of byGroup) {
        const group = allGroups.find((g) => g.id === groupId);
        if (!group) continue;
        const newIds = [...new Set([...group.student_ids, ...studentIds])];
        await Store.upsertGroup({ ...group, student_ids: newIds }, year);
      }
      return true;
    },
    done: () =>
      `Groepsindelingen geïmporteerd voor ${year}.` +
      (refused ? ` ${refused === 1 ? '1 koppeling' : `${refused} koppelingen`} overgeslagen.` : ''),
  });
}
