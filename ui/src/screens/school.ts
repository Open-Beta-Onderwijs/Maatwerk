// SPDX-License-Identifier: AGPL-3.0-or-later

// SCREEN: School, the admin's school information (TS in step 44b): logo, naam, ondertitel,
// motto, the school's schoolsoorten and the watermark. Text fields are edited inline and saved
// over the version this screen showed (C16); schoolsoort toggles save at once.

import { readPhoto } from '../components/avatar';
import { SCHOOLSOORTEN } from '../domain/schoolsoort';
import { fullName } from '../domain/ids';
import { type School, Store, type StoreError } from '../store';
import { toast } from '../shell/toast';
import { applyWatermerk } from '../shell/watermerk';
import { esc } from '../utils/html';
import { ICONS } from '../utils/icons';

type TextField = 'naam' | 'ondertitel' | 'motto';
type ImageField = 'logo' | 'watermerk';

/** The school.json fields this screen shows. */
type SchoolInfo = School & Partial<Record<TextField | ImageField, string>>;

const FIELD_LABELS: Record<TextField, string> = {
  naam: 'Naam',
  ondertitel: 'Ondertitel',
  motto: 'Motto',
};
const PLACEHOLDER = 'Nog niet ingesteld';

interface ImageTypes {
  exts: readonly string[];
  /** For the message: "Kies een <text>-bestand." */
  text: string;
}
// Image types the data folder takes for afbeeldingen/ (maatwerk-core IMAGE_EXTS) and Typst
// can show; the watermark is SVG only (it is inverted in the dark theme).
const LOGO_TYPES: ImageTypes = {
  exts: ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'],
  text: 'PNG-, JPG-, GIF-, SVG- of WebP',
};
const WATERMERK_TYPES: ImageTypes = { exts: ['svg'], text: 'SVG' };
const LOGO_ACCEPT = LOGO_TYPES.exts.map((ext) => `.${ext}`).join(',');

// The largest logo or watermark: the core shows nothing bigger (review 18 m4).
const MAX_IMAGE_MB = 5;

function screen(): HTMLElement {
  const el = document.getElementById('screen-school');
  if (!el) throw new Error('#screen-school missing');
  return el;
}

const readImage = (rel: string | undefined) => (rel ? readPhoto(rel) : Promise.resolve(null));

export async function renderSchool(): Promise<void> {
  const container = screen();
  container.innerHTML = `<p class="hint">Laden…</p>`;
  const school: SchoolInfo = (await Store.loadSchool()) ?? {};
  const [logoUrl, watermerkUrl] = await Promise.all([
    readImage(school.logo),
    readImage(school.watermerk),
  ]);
  container.innerHTML = buildHtml(school, logoUrl, watermerkUrl);
  attachListeners(container, school);
}

// ── HTML ──────────────────────────────────────────────────────────────────────

function buildHtml(school: SchoolInfo, logoUrl: string | null, watermerkUrl: string | null) {
  return `
    <div class="screen-header">
      <h2>School</h2>
    </div>
    <div class="school-card">
      <div class="school-logo-wrap">
        <span class="school-field-label">Logo</span>
        <div class="school-logo-area" id="school-logo-area">
          ${logoUrl ? logoImgHtml(logoUrl) : `<div class="school-logo-empty">${PLACEHOLDER}</div>`}
        </div>
        <span class="school-hint">Gebruikt in de rapporten. PNG, JPG, GIF, SVG of WebP.</span>
        <button class="btn btn--secondary btn--sm" id="btn-edit-logo">Logo wijzigen…</button>
        <input type="file" id="input-logo" accept="${LOGO_ACCEPT}" class="hidden" />
      </div>
      <div class="school-fields">
        ${textFieldRow('naam')}
        ${textFieldRow('ondertitel')}
        ${textFieldRow('motto')}
        ${schoolsoortRow(school.schoolsoort ?? [])}
        ${watermerkRow(watermerkUrl)}
      </div>
    </div>`;
}

const logoImgHtml = (url: string) => `<img src="${esc(url)}" class="school-logo-img" alt="Logo" />`;
const watermerkImgHtml = (url: string) =>
  `<img src="${esc(url)}" class="school-watermark-img" alt="Watermerk" />`;

/** A text field's row; its value and button are filled by `showValue`. */
function textFieldRow(field: TextField): string {
  return `
    <div class="school-field-row" data-field="${field}">
      <div class="school-field-label">${FIELD_LABELS[field]}</div>
      <div class="school-field-value-wrap"></div>
    </div>`;
}

function schoolsoortRow(selected: readonly string[]): string {
  const buttons = SCHOOLSOORTEN.map((ss) => {
    const active = selected.includes(ss);
    return `<button type="button" class="tog-btn school-ss-btn${active ? ' selected' : ''}" data-ss="${ss}">${ss}</button>`;
  }).join('');
  return `
    <div class="school-field-row" data-field="schoolsoort">
      <div class="school-field-label">Schoolsoorten</div>
      <div class="school-field-value-wrap">
        <div class="vak-toggle-group">${buttons}</div>
      </div>
    </div>`;
}

function watermerkRow(url: string | null): string {
  const preview = url
    ? watermerkImgHtml(url)
    : `<span class="school-placeholder">${PLACEHOLDER}</span>`;
  return `
    <div class="school-field-row" data-field="watermerk">
      <div class="school-field-label">Watermerk</div>
      <div class="school-field-value-wrap school-watermark-wrap">
        <div class="school-watermark-preview" id="school-watermark-preview">${preview}</div>
        <div class="school-watermark-side">
          <span class="school-hint">Rechtsonder in de app; in het donkere thema geïnverteerd.</span>
          <button class="btn btn--secondary btn--sm" data-action="edit-watermerk">Watermerk wijzigen…</button>
        </div>
        <input type="file" id="input-watermerk" accept="image/svg+xml,.svg" class="hidden" />
      </div>
    </div>`;
}

function iconButton(className: string, title: string, icon: string): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.className = className;
  btn.title = title;
  btn.innerHTML = icon;
  return btn;
}

// ── Listeners ─────────────────────────────────────────────────────────────────

function query<T extends Element>(root: ParentNode, selector: string): T {
  const el = root.querySelector<T>(selector);
  if (!el) throw new Error(`${selector} missing`);
  return el;
}

function attachListeners(container: HTMLElement, school: SchoolInfo): void {
  for (const field of Object.keys(FIELD_LABELS) as TextField[]) {
    showValue(container, school, field);
  }

  const wireImage = (
    buttonSel: string,
    inputSel: string,
    field: ImageField,
    types: ImageTypes,
  ): void => {
    const input = query<HTMLInputElement>(container, inputSel);
    query(container, buttonSel).addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      if (file) await saveImageField(file, field, types, school, container);
      input.value = '';
    });
  };
  wireImage('#btn-edit-logo', '#input-logo', 'logo', LOGO_TYPES);
  wireImage('[data-action="edit-watermerk"]', '#input-watermerk', 'watermerk', WATERMERK_TYPES);

  // Schoolsoort toggles save at once.
  const ssButtons = [...container.querySelectorAll<HTMLElement>('.school-ss-btn')];
  const order = ssButtons.map((b) => b.dataset.ss ?? '');
  for (const btn of ssButtons) {
    btn.addEventListener('click', async () => {
      const on = btn.classList.toggle('selected');
      const ss = btn.dataset.ss ?? '';
      try {
        // Toggle this one entry in the list on disk, so a colleague's toggle of another entry
        // in the meantime is kept.
        const saved = await Store.updateSchool((cur: School) => {
          const list = cur.schoolsoort ?? [];
          const keep = (x: string) => (x === ss ? on : list.includes(x));
          cur.schoolsoort = [...order.filter(keep), ...list.filter((x) => !order.includes(x))];
        });
        school.schoolsoort = saved.schoolsoort ?? [];
        for (const b of ssButtons) {
          b.classList.toggle('selected', school.schoolsoort.includes(b.dataset.ss ?? ''));
        }
      } catch {
        toast('Opslaan mislukt.', 'error');
      }
    });
  }
}

// ── Inline text editing ───────────────────────────────────────────────────────

function valueWrap(container: HTMLElement, field: TextField): HTMLElement {
  return query(container, `.school-field-row[data-field="${field}"] .school-field-value-wrap`);
}

/** The field's value with its pen button. */
function showValue(container: HTMLElement, school: SchoolInfo, field: TextField): void {
  const value = school[field] ?? '';
  const text = document.createElement('span');
  text.className = `school-field-text school-field-${field}${value ? '' : ' school-placeholder'}`;
  text.textContent = value || PLACEHOLDER;
  const edit = iconButton('btn btn--icon', `${FIELD_LABELS[field]} bewerken`, ICONS.pen);
  edit.dataset.action = 'edit-field';
  edit.dataset.field = field;
  edit.addEventListener('click', () => startTextEdit(container, school, field));
  valueWrap(container, field).replaceChildren(text, edit);
}

function startTextEdit(container: HTMLElement, school: SchoolInfo, field: TextField): void {
  const input = document.createElement('input');
  input.type = 'text';
  input.value = school[field] ?? '';
  input.className = `school-field-input school-field-${field}`;
  const confirm = iconButton('btn btn--icon btn--primary', 'Opslaan', ICONS.check);
  const cancel = iconButton('btn btn--icon btn--icon-danger', 'Annuleren', ICONS.x);
  valueWrap(container, field).replaceChildren(input, confirm, cancel);
  input.focus();
  input.select();

  // One save at a time: Enter and a click (or Enter twice) would save over the same version,
  // and the second save would report a colleague's change that is our own.
  let saving = false;
  const save = async () => {
    if (saving) return;
    saving = true;
    if (await saveText(school, field, input.value.trim())) showValue(container, school, field);
    else saving = false;
  };
  confirm.addEventListener('click', () => void save());
  cancel.addEventListener('click', () => showValue(container, school, field));
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') void save();
    if (e.key === 'Escape') showValue(container, school, field);
  });
}

/** Saves one text field; false when the edit stays open (a failed save). */
async function saveText(school: SchoolInfo, field: TextField, value: string): Promise<boolean> {
  try {
    // C16: saved over the version this screen showed; a colleague's save in between is not
    // overwritten but shown.
    const saved = await Store.updateSchool({ [field]: value }, school._meta?.rev);
    school[field] = value;
    school._meta = saved._meta;
    return true;
  } catch (e) {
    const err = e as StoreError;
    if (err?.code === 'conflict') {
      const other = (await Store.loadUsers()).find((u) => u.id === err.updatedBy);
      const door = other ? ` door ${fullName(other)}` : '';
      toast(`De schoolgegevens zijn intussen${door} gewijzigd en worden opnieuw geladen.`, 'error');
      Store.invalidateSchool();
      await renderSchool();
      return false;
    }
    toast('Opslaan mislukt.', 'error');
    return false;
  }
}

// ── Images ────────────────────────────────────────────────────────────────────

async function saveImageField(
  file: File,
  field: ImageField,
  types: ImageTypes,
  school: SchoolInfo,
  container: HTMLElement,
): Promise<void> {
  const ext = file.name.includes('.') ? (file.name.split('.').pop() ?? '').toLowerCase() : '';
  // savePhoto takes image types only (review 6a M1); the reference accepted any file. The
  // message names this field's types (review 6b n9: the watermark takes SVG only).
  if (!types.exts.includes(ext)) {
    toast(
      `${ext ? `Bestandstype .${ext}` : 'Dit bestandstype'} wordt niet ondersteund. ` +
        `Kies een ${types.text}-bestand.`,
      'error',
    );
    return;
  }
  if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
    toast(`Dit bestand is groter dan ${MAX_IMAGE_MB} MB. Kies een kleinere afbeelding.`, 'error');
    return;
  }
  const relPath = `afbeeldingen/school-${field}.${ext}`;
  try {
    await window.maatwerk.savePhoto(relPath, await base64Of(file));
  } catch (e) {
    console.error('[school]', e);
    toast('Opslaan mislukt.', 'error');
    return;
  }
  try {
    await Store.updateSchool({ [field]: relPath });
  } catch {
    toast('Opslaan mislukt.', 'error');
    return;
  }
  school[field] = relPath;
  // The background follows at once (D29: the file school.json names).
  if (field === 'watermerk') void applyWatermerk();
  toast('Afbeelding opgeslagen.', 'success');

  const url = await readPhoto(relPath);
  if (!url) return;
  if (field === 'logo') query(container, '#school-logo-area').innerHTML = logoImgHtml(url);
  else query(container, '#school-watermark-preview').innerHTML = watermerkImgHtml(url);
}

/** The file's bytes as base64 (what savePhoto takes). */
async function base64Of(file: File): Promise<string> {
  const dataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error ?? new Error('read failed'));
    reader.readAsDataURL(file);
  });
  return dataUrl.slice(dataUrl.indexOf(',') + 1);
}
