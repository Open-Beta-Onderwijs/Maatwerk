// SPDX-License-Identifier: AGPL-3.0-or-later

// "Leerlingen importeren" from a CSV file (split from leerling-edit.js in step 44b). Step 44c:
// Geslacht and Stamklas normalised, "Tussenvoegsel uit Achternaam halen" with a live preview.

import { studentCount } from '../overview/common';
import { type StudentImportRow, decodeCsv, parseCSV, studentImportRows } from '../domain/csv';
import { leerlingenState, renderLeerlingen } from '../screens/leerlingen';
import { closeModal, openModal } from '../shell/modals';
import { toast } from '../shell/toast';
import { Store } from '../store';
import { CSV_EXAMPLES, csvExampleHtml, wireCsvExample } from '../utils/csv-example';
import { esc } from '../utils/html';
import { askSchoolYear } from './school-year';

const count = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/** The preview: counts, then every student as it will be imported, changes marked. */
function studentPreviewHtml(rows: readonly StudentImportRow[]): string {
  if (!rows.length) return '<p class="hint">Geen leerlingen gevonden.</p>';
  const stripped = rows.filter((r) => r.achternaamWas !== undefined).length;
  const invalid = rows.filter((r) => r.geslachtInvalid !== undefined).length;
  const notes = [
    stripped
      ? `<p class="csv-note csv-note--changed" data-testid="csv-stripped">${count(stripped, 'achternaam', 'achternamen')} aangepast (gemarkeerd).</p>`
      : '',
    invalid
      ? `<p class="csv-note csv-note--invalid" data-testid="csv-geslacht-invalid">${count(invalid, 'onbekend Geslacht', 'onbekende Geslachten')}: wordt leeg geïmporteerd (rood).</p>`
      : '',
  ].join('');
  const body = rows
    .map(({ student: s, achternaamWas, geslachtInvalid }) => {
      const achternaam =
        achternaamWas !== undefined
          ? `<td class="csv-cell--changed" title="${esc(`In het bestand: ${achternaamWas}`)}">${esc(s.achternaam ?? '')}</td>`
          : `<td>${esc(s.achternaam ?? '')}</td>`;
      const geslacht =
        geslachtInvalid !== undefined
          ? `<td class="csv-cell--invalid" title="Onbekend geslacht: wordt leeg geïmporteerd">${esc(geslachtInvalid)}</td>`
          : `<td>${esc(String(s['geslacht'] ?? ''))}</td>`;
      return `<tr><td>${esc(s.id)}</td><td>${esc(s.voornaam ?? '')}</td><td>${esc(s.tussenvoegsel ?? '')}</td>${achternaam}${geslacht}<td>${esc(s.stamklas ?? '')}</td><td>${esc(s.jaarlaag ?? '')}</td><td>${esc((s.schoolsoort ?? []).join(', '))}</td></tr>`;
    })
    .join('');
  return `
    <p class="u-my-8-4"><strong>${rows.length}</strong> ${rows.length === 1 ? 'leerling' : 'leerlingen'} gevonden.</p>
    ${notes}
    <div class="csv-preview__scroll">
      <table class="preview-table">
        <thead><tr><th>Leerlingnummer</th><th>Voornaam</th><th>Tussenvoegsel</th><th>Achternaam</th><th>Geslacht</th><th>Stamklas</th><th>Jaarlaag</th><th>Schoolsoort</th></tr></thead>
        <tbody>${body}</tbody>
      </table>
    </div>`;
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
    <label class="csv-check">
      <input type="checkbox" id="f-csv-strip-tv" />
      <span>Tussenvoegsel uit Achternaam halen</span>
    </label>
    <p class="form-hint muted">Haalt de waarde uit de kolom Tussenvoegsel weg aan het begin of eind van de Achternaam ("van der Berg" of "Berg, van der" wordt "Berg").</p>
    <div id="csv-preview"></div>
    `,
    onShow: (el) => {
      wireCsvExample(el, CSV_EXAMPLES.students, window.maatwerk, toast);
      const fileInput = el.querySelector<HTMLInputElement>('#f-csv-students');
      const strip = el.querySelector<HTMLInputElement>('#f-csv-strip-tv');
      const importBtn = el.querySelector<HTMLButtonElement>('#f-csv-import');
      const preview = el.querySelector<HTMLElement>('#csv-preview');
      if (!fileInput || !strip || !importBtn || !preview) return;
      let csvRows: Record<string, string>[] | null = null;
      let rows: StudentImportRow[] = [];

      const render = () => {
        if (!csvRows) return;
        rows = studentImportRows(csvRows, { stripTussenvoegsel: strip.checked });
        preview.innerHTML = studentPreviewHtml(rows);
        importBtn.disabled = rows.length === 0;
      };

      fileInput.addEventListener('change', async () => {
        const file = fileInput.files?.[0];
        if (!file) return;
        csvRows = parseCSV(decodeCsv(new Uint8Array(await file.arrayBuffer()))).rows;
        render();
      });
      strip.addEventListener('change', render);

      importBtn.addEventListener('click', async () => {
        if (!rows.length) return;
        importBtn.disabled = true; // one import per click
        const students = rows.map((r) => r.student);
        try {
          await Store.upsertStudents(students, year);
        } finally {
          importBtn.disabled = false;
        }
        closeModal();
        toast(`${studentCount(students.length)} geïmporteerd voor ${year}.`, 'success');
        leerlingenState.year = year;
        renderLeerlingen();
      });
    },
  });
}
