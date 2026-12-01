// SPDX-License-Identifier: AGPL-3.0-or-later

// "Groepen importeren" and "Groepsindeling importeren" from CSV files (split from
// groep-edit.js in step 44b; reworked in step 44c).

import { confirmDialog } from '../components/dialog';
import { decodeCsv, parseCSV } from '../domain/csv';
import {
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
  subject: 'Vak',
  schoolsoort: 'Schoolsoort',
  subcategory: 'Subcategorie',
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

async function chooseYear(): Promise<string | null> {
  const cfg = await Store.getConfig();
  return askSchoolYear(cfg.activeYear, Store.listYearsSync());
}

export async function openGroupCSVImport(): Promise<void> {
  const year = await chooseYear();
  if (!year) return;
  const users = await Store.loadUsers();
  let toImport: ReturnType<typeof groupsFromCsvRows>['groups'] = [];

  openImportModal({
    title: 'Groepen importeren',
    key: 'group-import',
    example: CSV_EXAMPLES.groups,
    ids: { input: 'f-csv-groups', preview: 'csv-grp-preview', button: 'f-csv-grp-import' },
    year,
    read: (rows) => {
      const { groups, skipped } = groupsFromCsvRows(rows, users);
      for (const message of skipped) toast(message, 'error');
      toImport = groups;
      const html =
        groups.length === 0
          ? '<p class="hint">Geen geldige groepen gevonden.</p>'
          : `<p class="u-my-8-4"><strong>${groups.length}</strong> groepen klaar om te importeren:</p>
               <table class="preview-table">
                 <thead><tr><th>Naam</th><th>Schoolsoort</th><th>Vak</th><th>Leerjaar</th></tr></thead>
                 <tbody>${groups
                   .map(
                     (g) =>
                       `<tr><td>${esc(g.name)}</td><td>${esc(g.schoolsoort.join(', '))}</td><td>${esc(g.subject)}</td><td>${esc(String(g.jaarlaag))}</td></tr>`,
                   )
                   .join('')}</tbody>
               </table>`;
      return { html, ok: groups.length > 0 };
    },
    run: async () => {
      // D34: an import replaces existing groups with the same name, including their students;
      // show what changes and ask first. C10: matched by name, since new ids no longer follow
      // from it.
      const existing = await Store.getGroups(year, null);
      const withIds = withImportIds(existing, toImport);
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
      await Store.upsertGroups(withIds, year);
      return true;
    },
    done: () => `${toImport.length} groepen geïmporteerd voor ${year}.`,
  });
}

export async function openGroupAssignmentCSVImport(): Promise<void> {
  const year = await chooseYear();
  if (!year) return;
  let assignments: ReturnType<typeof assignmentsFromCsvRows>['assignments'] = [];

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
      const html =
        assignments.length === 0
          ? '<p class="hint">Geen geldige koppelingen gevonden.</p>'
          : `<p class="u-my-8-4"><strong>${assignments.length}</strong> koppelingen klaar om te importeren.</p>`;
      return { html, ok: assignments.length > 0 };
    },
    run: async () => {
      const byGroup = new Map<string, Set<string>>();
      for (const { groupId, studentId } of assignments) {
        let set = byGroup.get(groupId);
        if (!set) byGroup.set(groupId, (set = new Set()));
        set.add(studentId);
      }
      const allGroups = await Store.getGroups(year, null);
      for (const [groupId, studentIds] of byGroup) {
        const group = allGroups.find((g) => g.id === groupId);
        if (!group) continue;
        const newIds = [...new Set([...group.student_ids, ...studentIds])];
        await Store.upsertGroup({ ...group, student_ids: newIds }, year);
      }
      return true;
    },
    done: () => `Groepsindelingen geïmporteerd voor ${year}.`,
  });
}
