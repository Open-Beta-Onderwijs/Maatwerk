// SPDX-License-Identifier: AGPL-3.0-or-later

import { toast } from '../shell/toast';
import { esc } from '../utils/html';
import { applyWatermerk } from '../shell/watermerk';
import { ICONS } from '../utils/icons';
import { SCHOOLSOORTEN } from '../domain/schoolsoort';
import { fullName } from '../domain/ids';

// Image types the data folder takes for afbeeldingen/ (maatwerk-core IMAGE_EXTS) and Typst can show.
const IMAGE_EXTS = ['png', 'jpg', 'jpeg', 'gif', 'svg', 'webp'];
const IMAGE_EXTS_TEXT = 'PNG-, JPG-, GIF-, SVG- of WebP';
const LOGO_ACCEPT = IMAGE_EXTS.map((ext) => `.${ext}`).join(',');

// ═══════════════════════════════════════════════════════════════════════════════
// SCREEN: School — admin-only school information
// ═══════════════════════════════════════════════════════════════════════════════

const FIELD_LABELS = { naam: 'Naam', ondertitel: 'Ondertitel', motto: 'Motto' };

export async function renderSchool() {
  const container = document.getElementById('screen-school');
  container.innerHTML = `<p class="hint">Laden…</p>`;

  const school = (await Store.loadSchool()) ?? {};
  const [logoUrl, watermerkUrl] = await Promise.all([
    school.logo ? window.maatwerk.readPhotoAsDataUrl(school.logo) : Promise.resolve(null),
    school.watermerk ? window.maatwerk.readPhotoAsDataUrl(school.watermerk) : Promise.resolve(null),
  ]);

  container.innerHTML = buildHtml(school, logoUrl, watermerkUrl);
  attachListeners(container, school);
}

// ── HTML builders ─────────────────────────────────────────────────────────────

function buildHtml(school, logoUrl, watermerkUrl) {
  return `
    <div class="screen-header">
      <h2>School</h2>
    </div>
    <div class="school-card">
      <div class="school-logo-wrap">
        <span class="school-field-label">Logo</span>
        <div class="school-logo-area" id="school-logo-area">
          ${logoHtml(logoUrl)}
        </div>
        <span class="school-hint">Gebruikt in de rapporten. PNG of SVG.</span>
        <button class="btn btn--secondary btn--sm" id="btn-edit-logo">Logo wijzigen…</button>
        <input type="file" id="input-logo" accept="${LOGO_ACCEPT}" class="hidden" />
      </div>
      <div class="school-fields">
        ${textFieldRow('naam', school.naam ?? '')}
        ${textFieldRow('ondertitel', school.ondertitel ?? '')}
        ${textFieldRow('motto', school.motto ?? '')}
        ${schoolsoortRow(school.schoolsoort ?? [])}
        ${watermerkRow(watermerkUrl)}
      </div>
    </div>`;
}

function logoHtml(url) {
  if (url) return `<img src="${esc(url)}" class="school-logo-img" alt="Logo" />`;
  return `<div class="school-logo-empty">Nog niet ingesteld</div>`;
}

function textFieldRow(field, value) {
  const label = FIELD_LABELS[field];
  const hasValue = value.length > 0;
  return `
    <div class="school-field-row" data-field="${field}">
      <div class="school-field-label">${label}</div>
      <div class="school-field-value-wrap">
        <span class="school-field-text school-field-${field}${hasValue ? '' : ' school-placeholder'}"
              data-value="${esc(value)}">${hasValue ? esc(value) : 'Nog niet ingesteld'}</span>
        <button class="btn btn--icon" data-action="edit-field" data-field="${field}"
                title="${label} bewerken">${ICONS.pen}</button>
      </div>
    </div>`;
}

function schoolsoortRow(selected) {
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

function watermerkRow(url) {
  const preview = url
    ? `<img src="${esc(url)}" class="school-watermark-img" alt="Watermerk" />`
    : `<span class="school-placeholder">Nog niet ingesteld</span>`;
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

// ── Event listeners ───────────────────────────────────────────────────────────

function attachListeners(container, school) {
  // Logo
  container.querySelector('#btn-edit-logo').addEventListener('click', () => {
    container.querySelector('#input-logo').click();
  });
  container.querySelector('#input-logo').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    await saveImageField(file, 'school-logo', 'logo', school, container);
    e.target.value = '';
  });

  // Text fields
  container.querySelectorAll('[data-action="edit-field"]').forEach((btn) => {
    btn.addEventListener('click', () => startTextEdit(btn.dataset.field, container, school));
  });

  // Schoolsoort toggles — save immediately on each click
  container.querySelectorAll('.school-ss-btn').forEach((btn) => {
    btn.addEventListener('click', async () => {
      btn.classList.toggle('selected');
      const on = btn.classList.contains('selected');
      const ss = btn.dataset.ss;
      try {
        // Toggle this one entry in the list on disk, so a colleague's toggle of
        // another entry in the meantime is kept.
        const order = [...container.querySelectorAll('.school-ss-btn')].map((b) => b.dataset.ss);
        const saved = await Store.updateSchool((cur) => {
          const list = cur.schoolsoort ?? [];
          const keep = (x) => (x === ss ? on : list.includes(x));
          cur.schoolsoort = [...order.filter(keep), ...list.filter((x) => !order.includes(x))];
        });
        school.schoolsoort = saved.schoolsoort;
        container.querySelectorAll('.school-ss-btn').forEach((b) => {
          b.classList.toggle('selected', school.schoolsoort.includes(b.dataset.ss));
        });
      } catch (_) {
        toast('Opslaan mislukt.', 'error');
      }
    });
  });

  // Watermerk
  container.querySelector('[data-action="edit-watermerk"]').addEventListener('click', () => {
    container.querySelector('#input-watermerk').click();
  });
  container.querySelector('#input-watermerk').addEventListener('change', async (e) => {
    const file = e.target.files[0];
    if (!file) return;
    const isSvg = file.name.toLowerCase().endsWith('.svg') || file.type === 'image/svg+xml';
    if (!isSvg) {
      toast('Alleen SVG-bestanden zijn toegestaan voor het watermerk.', 'error');
      e.target.value = '';
      return;
    }
    await saveImageField(file, 'school-watermerk', 'watermerk', school, container, {
      exts: ['svg'],
      text: 'SVG',
    });
    e.target.value = '';
  });
}

// ── Inline text editing ───────────────────────────────────────────────────────

function startTextEdit(field, container, school) {
  const row = container.querySelector(`.school-field-row[data-field="${field}"]`);
  const span = row.querySelector('.school-field-text');
  const editBtn = row.querySelector('[data-action="edit-field"]');
  const currentValue = span.dataset.value;

  const input = document.createElement('input');
  input.type = 'text';
  input.value = currentValue;
  input.className = `school-field-input school-field-${field}`;
  span.replaceWith(input);

  const confirmBtn = document.createElement('button');
  confirmBtn.className = 'btn btn--icon btn--primary';
  confirmBtn.title = 'Opslaan';
  confirmBtn.innerHTML = ICONS.check;

  const cancelBtn = document.createElement('button');
  cancelBtn.className = 'btn btn--icon btn--icon-danger';
  cancelBtn.title = 'Annuleren';
  cancelBtn.innerHTML = ICONS.x;

  editBtn.replaceWith(confirmBtn, cancelBtn);
  input.focus();
  input.select();

  async function doConfirm() {
    const newValue = input.value.trim();
    try {
      // C16: saved over the version this screen showed; a colleague's save in
      // between is not overwritten but shown.
      const saved = await Store.updateSchool({ [field]: newValue }, school._meta?.rev);
      school[field] = newValue;
      school._meta = saved._meta;
    } catch (e) {
      if (e?.code === 'conflict') {
        const users = await Store.loadUsers();
        const other = users.find((u) => u.id === e.updatedBy);
        const door = other ? ` door ${fullName(other)}` : '';
        toast(
          `De schoolgegevens zijn intussen${door} gewijzigd en worden opnieuw geladen.`,
          'error',
        );
        Store.invalidateSchool();
        await renderSchool();
        return;
      }
      toast('Opslaan mislukt.', 'error');
    }
    restoreDisplay(field, newValue, confirmBtn, cancelBtn, container, school);
  }

  function doCancel() {
    restoreDisplay(field, currentValue, confirmBtn, cancelBtn, container, school);
  }

  confirmBtn.addEventListener('click', doConfirm);
  cancelBtn.addEventListener('click', doCancel);
  input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') doConfirm();
    if (e.key === 'Escape') doCancel();
  });
}

function restoreDisplay(field, value, confirmBtn, cancelBtn, container, school) {
  const row = container.querySelector(`.school-field-row[data-field="${field}"]`);
  const input = row.querySelector('.school-field-input');
  const hasValue = value.length > 0;

  const newSpan = document.createElement('span');
  newSpan.className = `school-field-text school-field-${field}${hasValue ? '' : ' school-placeholder'}`;
  newSpan.dataset.value = value;
  newSpan.textContent = hasValue ? value : 'Nog niet ingesteld';
  input.replaceWith(newSpan);

  const newEditBtn = document.createElement('button');
  newEditBtn.className = 'btn btn--icon';
  newEditBtn.dataset.action = 'edit-field';
  newEditBtn.dataset.field = field;
  newEditBtn.title = `${FIELD_LABELS[field]} bewerken`;
  newEditBtn.innerHTML = ICONS.pen;
  newEditBtn.addEventListener('click', () => startTextEdit(field, container, school));

  confirmBtn.replaceWith(newEditBtn);
  cancelBtn.remove();
}

// ── Image saving ──────────────────────────────────────────────────────────────

// The largest logo or watermark: the core shows nothing bigger (review 18 m4).
const MAX_IMAGE_MB = 5;

async function saveImageField(
  file,
  fileBaseName,
  field,
  school,
  container,
  allowed = { exts: IMAGE_EXTS, text: IMAGE_EXTS_TEXT },
) {
  const ext = file.name.includes('.') ? file.name.split('.').pop().toLowerCase() : '';
  // savePhoto takes image types only (review 6a M1); the reference accepted any file. The
  // message names this field's types (review 6b n9: the watermark takes SVG only).
  if (!allowed.exts.includes(ext)) {
    toast(
      `${ext ? `Bestandstype .${ext}` : 'Dit bestandstype'} wordt niet ondersteund. ` +
        `Kies een ${allowed.text}-bestand.`,
      'error',
    );
    return;
  }
  if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
    toast(`Dit bestand is groter dan ${MAX_IMAGE_MB} MB. Kies een kleinere afbeelding.`, 'error');
    return;
  }
  const relPath = `afbeeldingen/${fileBaseName}.${ext}`;

  const dataUrl = await readFileAsDataUrl(file);
  const base64 = dataUrl.split(',')[1];

  try {
    await window.maatwerk.savePhoto(relPath, base64);
  } catch (e) {
    console.error('[school]', e);
    toast('Opslaan mislukt.', 'error');
    return;
  }
  school[field] = relPath;

  try {
    await Store.updateSchool({ [field]: relPath });
    // The background follows at once (D29: the file school.json names).
    if (field === 'watermerk') void applyWatermerk();
    toast('Afbeelding opgeslagen.', 'success');
  } catch (_) {
    toast('Opslaan mislukt.', 'error');
    return;
  }

  const reloadedUrl = await window.maatwerk.readPhotoAsDataUrl(relPath);
  if (!reloadedUrl) return;

  if (field === 'logo') {
    const area = container.querySelector('#school-logo-area');
    const existing = area.querySelector('img, .school-logo-empty');
    const img = document.createElement('img');
    img.src = reloadedUrl;
    img.className = 'school-logo-img';
    img.alt = 'Logo';
    existing.replaceWith(img);
  } else if (field === 'watermerk') {
    const preview = container.querySelector('#school-watermark-preview');
    const img = document.createElement('img');
    img.src = reloadedUrl;
    img.className = 'school-watermark-img';
    img.alt = 'Watermerk';
    preview.innerHTML = '';
    preview.appendChild(img);
  }
}

function readFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => resolve(e.target.result);
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}
