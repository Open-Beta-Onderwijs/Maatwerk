// SPDX-License-Identifier: AGPL-3.0-or-later

// "Gebruikers importeren, heractiveren en deactiveren" (admin, step 44c, decisions 111-113): the
// example, the file, "Tussenvoegsel uit Achternaam halen", the plan as sections (Nieuw,
// Bijgewerkt, Heractiveerd, Niet opnieuw geïmporteerd, Overgeslagen) and the opt-in deactivation.
// Gebruikers are school-wide: no school year. One write per gebruiker through the normal save.

import { userMessage } from '../bridge/errors';
import { decodeCsv, parseCSV } from '../domain/csv';
import { VAK_NAMES, type VakKey } from '../domain/csv-import';
import {
  type FieldChange,
  type ImportField,
  type ImportUser,
  type UserImportItem,
  type UserImportPlan,
  matchedExisting,
  missingUserColumns,
  planUserImport,
} from '../domain/gebruikers-import';
import { closeModal, openModal } from '../shell/modals';
import { toast } from '../shell/toast';
import { Store } from '../store';
import { CSV_EXAMPLES, csvExampleHtml, wireCsvExample } from '../utils/csv-example';
import { esc } from '../utils/html';

const FIELD_LABELS: Record<ImportField, string> = {
  voornaam: 'Voornaam',
  tussenvoegsel: 'Tussenvoegsel',
  achternaam: 'Achternaam',
  afkorting: 'Afkorting',
  schoolsoort: 'Schoolsoort',
  vakken: 'Vakken',
};

const nameOf = (u: ImportUser) =>
  [u.voornaam, u.tussenvoegsel, u.achternaam].filter(Boolean).join(' ') || u.id;

const vakkenText = (vakken: readonly string[] | undefined) =>
  (vakken ?? []).map((v) => VAK_NAMES[v as VakKey] ?? v).join(', ') || '—';

/** "nat, schk" -> "Natuurkunde, Scheikunde" in a change row. */
function changeValue(c: FieldChange, side: 'before' | 'after'): string {
  const v = c[side];
  if (c.field === 'vakken') return esc(vakkenText(v ? v.split(', ') : []));
  return v ? esc(v) : '—';
}

function section(title: string, count: number, testId: string, body: string): string {
  if (!count) return '';
  return `
    <h4 class="csv-section" data-testid="${testId}">${esc(title)} (${count})</h4>
    ${body}`;
}

/** New gebruikers as a table; the stripped Achternaam marked. */
function newTable(items: readonly UserImportItem[]): string {
  return `
    <div class="csv-preview__scroll"><table class="preview-table">
      <thead><tr><th>Rij</th><th>Afkorting</th><th>Naam</th><th>Schoolsoort</th><th>Vakken</th></tr></thead>
      <tbody>${items
        .map(
          (i) =>
            `<tr><td>${i.row}</td><td>${esc(i.user.afkorting ?? '')}</td><td${i.achternaamWas !== undefined ? ` class="csv-cell--changed" title="${esc(`Achternaam in het bestand: ${i.achternaamWas}`)}"` : ''}>${esc(nameOf(i.user))}</td><td>${esc((i.user.schoolsoort ?? []).join(', ') || '—')}</td><td>${esc(vakkenText(i.user.vakken))}</td></tr>`,
        )
        .join('')}</tbody>
    </table></div>`;
}

/** A matched gebruiker per block: old -> new per changed field. */
function changeTable(items: readonly UserImportItem[], reactivated: boolean): string {
  return `
    <div class="csv-preview__scroll"><table class="preview-table group-diff"><tbody>${items
      .map((i) => {
        const head = `<tr class="diff-field"><td><b>${esc(i.user.afkorting ?? '')}</b></td><td><b>${esc(nameOf(i.user))}</b>${reactivated ? ' · wordt weer actief' : ''}</td></tr>`;
        const rows = i.changes
          .map(
            (c) =>
              `<tr><td>${FIELD_LABELS[c.field]}</td><td${c.field === 'achternaam' && i.achternaamWas !== undefined ? ' class="csv-cell--changed"' : ''}><span class="diff-old">${changeValue(c, 'before')}</span> → ${changeValue(c, 'after')}</td></tr>`,
          )
          .join('');
        return head + rows;
      })
      .join('')}</tbody></table></div>`;
}

/** The whole plan as the preview (decision 113). */
export function userPlanHtml(plan: UserImportPlan): string {
  const writes = plan.nieuw.length + plan.bijgewerkt.length + plan.heractiveerd.length;
  const stripped = [...plan.nieuw, ...plan.bijgewerkt, ...plan.heractiveerd].filter(
    (i) => i.achternaamWas !== undefined,
  ).length;
  const summary = `
    <p class="u-my-8-4"><strong>${writes}</strong> ${writes === 1 ? 'gebruiker wordt' : 'gebruikers worden'} opgeslagen${plan.ongewijzigd ? `; ${plan.ongewijzigd} ongewijzigd` : ''}.</p>
    ${stripped ? `<p class="csv-note csv-note--changed" data-testid="csv-stripped">${stripped === 1 ? '1 achternaam' : `${stripped} achternamen`} aangepast (gemarkeerd).</p>` : ''}`;
  const niet = plan.nietOpnieuw
    .map((u) => `<li>${esc(nameOf(u))}${u.afkorting ? ` (${esc(u.afkorting)})` : ''}</li>`)
    .join('');
  return [
    summary,
    section('Nieuw', plan.nieuw.length, 'csv-users-new', newTable(plan.nieuw)),
    section(
      'Bijgewerkt',
      plan.bijgewerkt.length,
      'csv-users-updated',
      changeTable(plan.bijgewerkt, false),
    ),
    section(
      'Heractiveerd',
      plan.heractiveerd.length,
      'csv-users-reactivated',
      changeTable(plan.heractiveerd, true),
    ),
    section(
      'Niet opnieuw geïmporteerd',
      plan.nietOpnieuw.length,
      'csv-users-missing',
      `<p class="form-hint muted">Actieve gebruikers waarvan de afkorting niet in het bestand staat.</p>
       <ul class="csv-list">${niet}</ul>
       ${
         matchedExisting(plan) > 0
           ? `<label class="csv-check"><input type="checkbox" id="f-csv-users-deactivate" /> <span>Niet opnieuw geïmporteerde gebruikers deactiveren</span></label>
       <p class="form-hint muted">Zoals de knop Deactiveren: hun koppelingen aan groepen en rollen in een sectie blijven staan.</p>`
           : `<p class="csv-note csv-note--warn" data-testid="csv-users-no-match">Geen enkele rij hoort bij een bestaande gebruiker: controleer de kolom Afkorting. Deactiveren kan pas als het bestand bestaande gebruikers bevat.</p>`
       }`,
    ),
    section(
      'Overgeslagen',
      plan.skipped.length,
      'csv-users-skipped',
      `<div class="csv-preview__scroll"><table class="preview-table">
        <thead><tr><th>Rij</th><th>Afkorting of naam</th><th>Reden</th></tr></thead>
        <tbody>${plan.skipped
          .map(
            (s) =>
              `<tr><td>${s.row}</td><td>${esc(s.label)}</td><td class="csv-cell--invalid">${esc(s.reason)}</td></tr>`,
          )
          .join('')}</tbody></table></div>`,
    ),
  ].join('');
}

export function openUserCSVImport(onDone: () => Promise<void>): void {
  openModal({
    title: 'Gebruikers importeren, heractiveren en deactiveren',
    key: 'user-import',
    footerHtml: `
      <button class="btn btn--primary" id="f-csv-users-import" disabled>Importeren</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>
    `,
    body: `
    <p class="hint">Gebruik dit aan het begin van het schooljaar. Een rij hoort bij een gebruiker met
       dezelfde afkorting; die krijgt de namen, schoolsoorten en vakken uit het bestand en wordt zo
       nodig weer actief. Pincode, kleur, foto en rollen blijven. Een nieuwe gebruiker kiest bij de
       eerste aanmelding een pincode.</p>
    ${csvExampleHtml(CSV_EXAMPLES.users)}
    <div class="form-group">
      <label>CSV-bestand</label>
      <input type="file" id="f-csv-users" accept=".csv,.txt" />
    </div>
    <label class="csv-check">
      <input type="checkbox" id="f-csv-users-strip-tv" />
      <span>Tussenvoegsel uit Achternaam halen</span>
    </label>
    <p class="form-hint muted">Haalt de waarde uit de kolom Tussenvoegsel weg aan het begin of eind van de Achternaam ("van der Berg" of "Berg, van der" wordt "Berg").</p>
    <div id="csv-users-preview"></div>
    `,
    onShow: (el) => {
      wireCsvExample(el, CSV_EXAMPLES.users, window.maatwerk, toast);
      const input = el.querySelector<HTMLInputElement>('#f-csv-users');
      const strip = el.querySelector<HTMLInputElement>('#f-csv-users-strip-tv');
      const preview = el.querySelector<HTMLElement>('#csv-users-preview');
      const button = el.querySelector<HTMLButtonElement>('#f-csv-users-import');
      if (!input || !strip || !preview || !button) return;
      let csvRows: Record<string, string>[] | null = null;
      let missing: string[] = [];
      let plan: UserImportPlan | null = null;

      const render = async () => {
        if (!csvRows) return;
        if (missing.length) {
          // Review 44c M1: a missing column would clear that field or match nobody.
          plan = null;
          preview.innerHTML = `<p class="csv-note csv-note--invalid" data-testid="csv-users-columns">Dit bestand mist ${missing.length === 1 ? 'de kolom' : 'de kolommen'} ${esc(missing.join(', '))}. Gebruik de kolommen van het voorbeeld.</p>`;
          button.disabled = true;
          return;
        }
        const users = (await Store.loadUsers()).map((u): ImportUser => ({ ...u }));
        // The deactivate choice survives a re-render (the strip toggle).
        const deactivate =
          el.querySelector<HTMLInputElement>('#f-csv-users-deactivate')?.checked ?? false;
        plan = planUserImport(csvRows, users, { stripTussenvoegsel: strip.checked });
        preview.innerHTML = rowsFound(csvRows.length) + userPlanHtml(plan);
        const box = el.querySelector<HTMLInputElement>('#f-csv-users-deactivate');
        if (box) box.checked = deactivate;
        button.disabled = !hasWork(plan, deactivate);
        box?.addEventListener('change', () => {
          button.disabled = !plan || !hasWork(plan, box.checked);
        });
      };

      input.addEventListener('change', async () => {
        const file = input.files?.[0];
        if (!file) return;
        const parsed = parseCSV(decodeCsv(new Uint8Array(await file.arrayBuffer())));
        csvRows = parsed.rows;
        missing = parsed.headers.length ? missingUserColumns(parsed.headers) : [];
        await render();
      });
      strip.addEventListener('change', () => void render());

      button.addEventListener('click', async () => {
        if (!plan) return;
        const deactivate =
          el.querySelector<HTMLInputElement>('#f-csv-users-deactivate')?.checked ?? false;
        button.disabled = true; // one import per click
        let result: { saved: number; deactivated: number; failed: string[] };
        try {
          result = await runImport(plan, deactivate);
        } finally {
          button.disabled = false;
        }
        const parts = [
          `${result.saved} ${result.saved === 1 ? 'gebruiker' : 'gebruikers'} opgeslagen`,
        ];
        if (deactivate) parts.push(`${result.deactivated} gedeactiveerd`);
        if (result.failed.length) {
          toast(`${parts.join(', ')}. Niet gelukt: ${result.failed.join('; ')}`, 'error');
          // Review 44c m3: plan again from what is saved now, so a retry does only the rest.
          await render();
        } else {
          toast(`${parts.join(', ')}.`, 'success');
          closeModal();
        }
        await onDone();
      });
    },
  });
}

const rowsFound = (n: number) => (n ? '' : '<p class="hint">Geen rijen gevonden.</p>');

const hasWork = (plan: UserImportPlan, deactivate: boolean) =>
  plan.nieuw.length + plan.bijgewerkt.length + plan.heractiveerd.length > 0 ||
  (deactivate && matchedExisting(plan) > 0 && plan.nietOpnieuw.length > 0);

/**
 * Writes the plan: one save per gebruiker, each over the version the plan read (a gebruiker
 * changed meanwhile fails on its own and is named), then the opt-in deactivation, as the
 * Deactiveren button does.
 */
async function runImport(
  plan: UserImportPlan,
  deactivate: boolean,
): Promise<{ saved: number; deactivated: number; failed: string[] }> {
  const failed: string[] = [];
  let saved = 0;
  let deactivated = 0;
  const save = async (user: ImportUser, baseRev: number | undefined) => {
    try {
      await Store.upsertUser(user, baseRev);
      return true;
    } catch (e) {
      const conflict = (e as { code?: string } | null)?.code === 'conflict';
      failed.push(
        `${nameOf(user)}: ${conflict ? 'intussen door iemand anders gewijzigd' : userMessage(e)}`,
      );
      if (conflict) Store.forgetFile(`gebruikers/${user.id}.json`);
      return false;
    }
  };
  for (const item of [...plan.nieuw, ...plan.bijgewerkt, ...plan.heractiveerd]) {
    if (await save(item.user, revOf(item.before))) saved++;
  }
  if (deactivate) {
    for (const user of plan.nietOpnieuw) {
      if (await save({ ...user, actief: false }, revOf(user))) deactivated++;
    }
  }
  return { saved, deactivated, failed };
}

const revOf = (u: ImportUser | undefined) => (u?.['_meta'] as { rev?: number } | undefined)?.rev;
