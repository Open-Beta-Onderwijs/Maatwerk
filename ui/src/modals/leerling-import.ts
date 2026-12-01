// SPDX-License-Identifier: AGPL-3.0-or-later

// "Leerlingen importeren" from a CSV file (split from leerling-edit.js in step 44b; reworked in
// step 44c).

import { decodeCsv, parseCSV, studentsFromCsvRows } from '../domain/csv';
import { leerlingenState, renderLeerlingen } from '../screens/leerlingen';
import { closeModal, openModal } from '../shell/modals';
import { toast } from '../shell/toast';
import { Store } from '../store';
import { CSV_EXAMPLES, csvExampleHtml, wireCsvExample } from '../utils/csv-example';
import { esc } from '../utils/html';
import { askSchoolYear } from './school-year';

const PREVIEW_ROWS = 5;

function previewHtml(rows: Record<string, string>[]): string {
  const first = rows[0] ?? {};
  return `
    <p class="u-my-8-4"><strong>${rows.length}</strong> leerlingen gevonden (eerste ${PREVIEW_ROWS}):</p>
    <table class="preview-table">
      <thead><tr>${Object.keys(first)
        .map((h) => `<th>${esc(h)}</th>`)
        .join('')}</tr></thead>
      <tbody>${rows
        .slice(0, PREVIEW_ROWS)
        .map(
          (r) =>
            `<tr>${Object.values(r)
              .map((v) => `<td>${esc(v)}</td>`)
              .join('')}</tr>`,
        )
        .join('')}
      </tbody></table>`;
}

export async function openStudentCSVImport(): Promise<void> {
  const cfg = await Store.getConfig();
  const year = await askSchoolYear(cfg.activeYear, Store.listYearsSync());
  if (!year) return;

  openModal({
    title: 'Leerlingen importeren',
    key: 'student-import',
    subtitle: year,
    footerHtml: `
      <button class="btn btn--primary" id="f-csv-import" disabled>Importeren</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>
    `,
    body: `
    ${csvExampleHtml(CSV_EXAMPLES.students)}
    <div class="form-group">
      <label>CSV-bestand</label>
      <input type="file" id="f-csv-students" accept=".csv,.txt" />
    </div>
    <div id="csv-preview"></div>
    `,
    onShow: (el) => {
      wireCsvExample(el, CSV_EXAMPLES.students, window.maatwerk, toast);
      const fileInput = el.querySelector<HTMLInputElement>('#f-csv-students');
      const importBtn = el.querySelector<HTMLButtonElement>('#f-csv-import');
      const preview = el.querySelector<HTMLElement>('#csv-preview');
      if (!fileInput || !importBtn || !preview) return;
      let rows: Record<string, string>[] | null = null;

      fileInput.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        rows = parseCSV(decodeCsv(new Uint8Array(await file.arrayBuffer()))).rows;
        if (!rows.length) {
          preview.innerHTML = '<p class="hint">Geen rijen gevonden.</p>';
          importBtn.disabled = true;
          return;
        }
        preview.innerHTML = previewHtml(rows);
        importBtn.disabled = false;
      });

      importBtn.addEventListener('click', async () => {
        if (!rows?.length) return;
        importBtn.disabled = true; // one import per click
        const students = studentsFromCsvRows(rows);
        try {
          await Store.upsertStudents(students, year);
        } finally {
          importBtn.disabled = false;
        }
        closeModal();
        toast(`${students.length} leerlingen geïmporteerd voor ${year}.`, 'success');
        leerlingenState.year = year;
        renderLeerlingen();
      });
    },
  });
}
