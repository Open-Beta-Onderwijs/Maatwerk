// SPDX-License-Identifier: AGPL-3.0-or-later

// An example CSV in the import dialogs (F-02): shown, and saved with "Voorbeeld
// opslaan…" as a file to fill in (semicolons, as Dutch Excel writes them; the
// import also takes commas). The names are made up.

import { userMessage } from '../bridge/errors';
import { parseCSV } from '../domain/csv';
import { esc } from './html';
import type { Toast } from '../shell/toast';

export interface CsvExample {
  /** The suggested file name. */
  file: string;
  text: string;
}

export const CSV_EXAMPLES = {
  students: {
    file: 'Voorbeeld leerlingen.csv',
    text: [
      'Leerlingnummer;Voornaam;Tussenvoegsel;Achternaam;Geslacht;Stamklas;Jaarlaag;Schoolsoort',
      '100001;Anna;de;Vries;V;3A;3;Havo',
      '100002;Bram;;Jansen;M;3A;3;Havo, Vwo',
      '100003;Chris;van;Dijk;X;4B;4;Vwo',
    ].join('\r\n'),
  },
  groups: {
    file: 'Voorbeeld groepen.csv',
    text: [
      'Naam;Schoolsoort;Vak;Leerjaar;Docent',
      '3a nat;Havo;Natuurkunde;3;Jan de Vries',
      '4b bio;Vwo;Biologie;4;',
      '5v wisb;Vwo;wisb;5;JV, KO',
    ].join('\r\n'),
  },
  users: {
    file: 'Voorbeeld gebruikers.csv',
    text: [
      'Voornaam;Tussenvoegsel;Achternaam;Afkorting;Schoolsoort;Vakken',
      'Jan;de;Vries;VRI;Havo, Vwo;Natuurkunde, Scheikunde',
      'Kim;;Oost;OOS;Vwo;bio',
      'Sam;van;Dijk;DIJ;Havo;wisb',
    ].join('\r\n'),
  },
  assignment: {
    file: 'Voorbeeld groepsindeling.csv',
    text: ['Naam;Leerlingnummer', '3a nat;100001', '3a nat;100002', '4b bio;100003'].join('\r\n'),
  },
} satisfies Record<string, CsvExample>;

/**
 * The example block (decision 105): the example as a table (its header row = the expected
 * columns), then the raw text, then the save button.
 */
export function csvExampleHtml(example: CsvExample): string {
  const { headers, rows } = parseCSV(example.text);
  const cells = (values: readonly string[], tag: 'th' | 'td') =>
    values.map((v) => `<${tag}>${esc(v)}</${tag}>`).join('');
  return `
    <div class="csv-example">
      <p class="muted">Verwachte kolommen, met een voorbeeld:</p>
      <div class="csv-example__table">
        <table class="preview-table" aria-label="Voorbeeld als tabel">
          <thead><tr>${cells(headers, 'th')}</tr></thead>
          <tbody>${rows
            .map(
              (r) =>
                `<tr>${cells(
                  headers.map((h) => r[h] ?? ''),
                  'td',
                )}</tr>`,
            )
            .join('')}</tbody>
        </table>
      </div>
      <p class="muted">Als CSV-tekst:</p>
      <pre class="csv-example__text" aria-label="Voorbeeld">${esc(example.text)}</pre>
      <button type="button" class="btn btn--secondary btn--sm" data-action="save-csv-example">Voorbeeld opslaan…</button>
    </div>`;
}

/** Wires the save button in `root`; `toast` reports the outcome. */
export function wireCsvExample(
  root: HTMLElement,
  example: CsvExample,
  api: { saveTextAs(name: string, content: string): Promise<string | null> },
  toast: Toast,
): void {
  root.querySelector('[data-action="save-csv-example"]')?.addEventListener('click', async () => {
    try {
      const path = await api.saveTextAs(example.file, example.text);
      if (path) toast(`Opgeslagen: ${path}`, 'success');
    } catch (e) {
      toast(userMessage(e), 'error');
    }
  });
}
