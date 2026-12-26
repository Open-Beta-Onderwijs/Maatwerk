// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › School (a screen until step 45), the admin's school information: naam,
// ondertitel, motto, the school's schoolsoorten, the number of periodes (M5.6), logo and watermark. Since step 53b (decision
// 171) plain fields without pencils: every change, the uploads too, waits for the save bar's
// Opslaan, which saves over the version this page showed (C16).

import { userMessage } from '../../bridge/errors';
import { readPhoto } from '../../components/avatar';
import { SCHOOLSOORTEN } from '../../domain/schoolsoort';
import { fullName } from '../../domain/ids';
import { aantalPeriodes } from '../../domain/periodes';
import type { PeriodeGebruiken } from '../../domain/vak-catalogue';
import { type School, Store, type StoreError } from '../../store';
import { toast } from '../../shell/toast';
import { applyWatermerk } from '../../shell/watermerk';
import type { SettingsContext, SettingsPage } from '../../components/settings-menu';
import { el } from '../../utils/dom';
import { cardButton, formRow, settingsCard } from './card';
import { periodesKaart } from './periodes-kaart';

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

/** What sits in each periode; null when that cannot be read: core then decides at the save. */
const readPeriodes = (): Promise<PeriodeGebruiken | null> =>
  window.maatwerk.schoolUsage().then(
    (u) => u.periodes,
    (e: unknown) => {
      console.error('[school]', e);
      return null;
    },
  );

const readImage = (rel: string | undefined) => (rel ? readPhoto(rel) : Promise.resolve(null));

/** An image picked but not saved yet (decision 171: uploads wait for Opslaan). */
interface StagedImage {
  relPath: string;
  base64: string;
  url: string;
}

/** Renders the School page of Instellingen; the save bar saves it. */
export async function renderSchool(
  container: HTMLElement,
  ctx?: SettingsContext,
): Promise<SettingsPage> {
  container.replaceChildren(el('p', 'hint', 'Laden…'));
  const school: SchoolInfo = (await Store.loadSchool()) ?? {};
  const [logoUrl, watermerkUrl] = await Promise.all([
    readImage(school.logo),
    readImage(school.watermerk),
  ]);

  // Gegevens: naam, ondertitel, motto.
  const inputs = new Map<TextField, HTMLInputElement>();
  const gegevens = settingsCard({ title: 'Gegevens' });
  for (const field of Object.keys(FIELD_LABELS) as TextField[]) {
    const input = document.createElement('input');
    input.type = 'text';
    input.id = `school-${field}`;
    input.className = `school-field-input school-field-${field}`;
    input.value = school[field] ?? '';
    inputs.set(field, input);
    gegevens.body.append(formRow(FIELD_LABELS[field], input, { forId: input.id }));
  }

  // Schoolsoorten: toggles, saved with Opslaan.
  const soorten = settingsCard({
    title: 'Schoolsoorten',
    line: 'Welke schoolsoorten de school heeft; alleen deze verschijnen in filters en keuzelijsten.',
  });
  const toggles = el('div', 'vak-toggle-group');
  const chosen = new Set(school.schoolsoort ?? []);
  for (const ss of SCHOOLSOORTEN) {
    const b = el(
      'button',
      `tog-btn tog-btn--control school-ss-btn${chosen.has(ss) ? ' selected' : ''}`,
      ss,
    );
    (b as HTMLButtonElement).type = 'button';
    b.dataset.ss = ss;
    b.setAttribute('aria-pressed', String(chosen.has(ss)));
    b.addEventListener('click', () => {
      const on = b.classList.toggle('selected');
      b.setAttribute('aria-pressed', String(on));
      if (on) chosen.add(ss);
      else chosen.delete(ss);
      ctx?.markDirty();
    });
    toggles.append(b);
  }
  soorten.body.append(toggles);

  const periodes = periodesKaart(() => ctx?.markDirty());
  periodes.toon(school, undefined);
  // Reads every school year: the page does not wait for it. Only the newest answer counts.
  let beurt = 0;
  const vulPeriodes = async () => {
    const mijn = ++beurt;
    const gebruik = await readPeriodes();
    if (mijn === beurt) periodes.toon(school, gebruik);
  };

  // Logo en watermerk: staged until Opslaan.
  const staged: Partial<Record<ImageField, StagedImage>> = {};
  const beelden = settingsCard({ title: 'Logo en watermerk' });
  const imageRow = (
    field: ImageField,
    label: string,
    url: string | null,
    hint: string,
    types: ImageTypes,
    accept: string,
  ) => {
    const preview = el('div', `school-image school-image--${field}`);
    preview.id = field === 'logo' ? 'school-logo-area' : 'school-watermark-preview';
    const show = (src: string | null) =>
      preview.replaceChildren(
        src
          ? Object.assign(document.createElement('img'), {
              src,
              alt: label,
              className: field === 'logo' ? 'school-logo-img' : 'school-watermark-img',
            })
          : el('span', 'school-placeholder', PLACEHOLDER),
      );
    show(url);
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.className = 'hidden';
    input.id = field === 'logo' ? 'input-logo' : 'input-watermerk';
    // The file input's own change is not an edit: the staged image is (below).
    input.dataset.noDirty = '';
    const btn = cardButton(field === 'logo' ? 'Logo wijzigen…' : 'Watermerk wijzigen…');
    btn.id = field === 'logo' ? 'btn-edit-logo' : 'btn-edit-watermerk';
    btn.dataset.action = `edit-${field}`;
    btn.addEventListener('click', () => input.click());
    input.addEventListener('change', async () => {
      const file = input.files?.[0];
      input.value = '';
      if (!file) return;
      const image = await stageImage(file, field, types);
      if (!image) return;
      staged[field] = image;
      show(image.url);
      ctx?.markDirty();
    });
    const side = el('div', 'school-image__side');
    side.append(btn, el('span', 'school-hint', hint), input);
    const control = el('div', 'school-image__row');
    control.append(preview, side);
    beelden.body.append(formRow(label, control));
  };
  imageRow(
    'logo',
    'Logo',
    logoUrl,
    'Alleen hier te zien, niet op de rapporten. PNG, JPG, GIF, SVG of WebP.',
    LOGO_TYPES,
    LOGO_ACCEPT,
  );
  imageRow(
    'watermerk',
    'Watermerk',
    watermerkUrl,
    'Rechtsonder in de app, op de rapporten en op een afgedrukte rubric; in het donkere thema ' +
      'van de app omgekeerd.',
    WATERMERK_TYPES,
    'image/svg+xml,.svg',
  );

  container.replaceChildren(gegevens.card, soorten.card, periodes.card, beelden.card);
  void vulPeriodes();

  return {
    async save() {
      // Review 53b M1: only what was changed here is written, over the newest school.json, so
      // a save of the Secties page (same file) is no conflict; a field changed here that was
      // also changed on disk meanwhile is.
      const order = [...SCHOOLSOORTEN] as string[];
      const sortSoorten = (list: readonly string[]) => [...list].sort().join('|');
      const loadedSoorten = sortSoorten(school.schoolsoort ?? []);
      const changedText = [...inputs].filter(
        ([field, input]) => input.value.trim() !== (school[field] ?? ''),
      );
      const soortenChanged = sortSoorten([...chosen]) !== loadedSoorten;
      const images = (['logo', 'watermerk'] as const).filter((f) => staged[f]);
      const aantal = periodes.gekozen();
      const clash = (cur: School & SchoolInfo) =>
        changedText.some(([field]) => (cur[field] ?? '') !== (school[field] ?? '')) ||
        (soortenChanged && sortSoorten(cur.schoolsoort ?? []) !== loadedSoorten) ||
        (aantal !== null && aantalPeriodes(cur) !== aantalPeriodes(school)) ||
        images.some((f) => (cur[f] ?? '') !== (school[f] ?? ''));
      const conflict = async (updatedBy?: string | null) => {
        const other = updatedBy
          ? (await Store.loadUsers()).find((u) => u.id === updatedBy)
          : undefined;
        const door = other ? ` door ${fullName(other)}` : '';
        toast(
          `De schoolgegevens zijn intussen${door} gewijzigd. Kies Annuleren om de nieuwste ` +
            'versie te laden.',
          'error',
        );
        Store.invalidateSchool();
      };
      // Checked before the images are written, so a refused save leaves them (review 53b m4).
      Store.invalidateSchool();
      const now = ((await Store.loadSchool()) ?? {}) as School & SchoolInfo;
      if (clash(now)) {
        await conflict(now._meta?.updatedBy);
        return false;
      }
      // The images first: school.json names them only once they are there.
      for (const field of images) {
        const image = staged[field]!;
        try {
          await window.maatwerk.savePhoto(image.relPath, image.base64);
        } catch (e) {
          console.error('[school]', e);
          toast('Opslaan mislukt.', 'error');
          return false;
        }
      }
      try {
        const saved = await Store.updateSchool((cur: School & SchoolInfo) => {
          if (clash(cur))
            throw Object.assign(new Error('conflict'), {
              code: 'conflict',
              updatedBy: cur._meta?.updatedBy ?? null,
            });
          for (const [field, input] of changedText) cur[field] = input.value.trim();
          if (soortenChanged) {
            const list = cur.schoolsoort ?? [];
            cur.schoolsoort = [
              ...order.filter((x) => chosen.has(x)),
              ...list.filter((x) => !order.includes(x)),
            ];
          }
          if (aantal !== null) cur.periodes = aantal;
          for (const field of images) cur[field] = staged[field]!.relPath;
        });
        Object.assign(school, saved);
      } catch (e) {
        const err = e as StoreError;
        if (err?.code === 'conflict') await conflict(err.updatedBy);
        else {
          toast(userMessage(e), 'error');
          // A colleague may have put a toets in a periode that would go: shown as it is now.
          if (aantal !== null) await vulPeriodes();
        }
        return false;
      }
      if (aantal !== null) await vulPeriodes();
      // The background follows at once (D29: the file school.json names).
      if (staged.watermerk) void applyWatermerk();
      delete staged.logo;
      delete staged.watermerk;
      toast('Instellingen opgeslagen.', 'success');
      return true;
    },
  };
}

// ── Images ────────────────────────────────────────────────────────────────────

/** Checks a picked image and reads it; null (with a message) when it does not fit. */
async function stageImage(
  file: File,
  field: ImageField,
  types: ImageTypes,
): Promise<StagedImage | null> {
  const ext = file.name.includes('.') ? (file.name.split('.').pop() ?? '').toLowerCase() : '';
  // savePhoto takes image types only (review 6a M1); the reference accepted any file. The
  // message names this field's types (review 6b n9: the watermark takes SVG only).
  if (!types.exts.includes(ext)) {
    toast(
      `${ext ? `Bestandstype .${ext}` : 'Dit bestandstype'} wordt niet ondersteund. ` +
        `Kies een ${types.text}-bestand.`,
      'error',
    );
    return null;
  }
  if (file.size > MAX_IMAGE_MB * 1024 * 1024) {
    toast(`Dit bestand is groter dan ${MAX_IMAGE_MB} MB. Kies een kleinere afbeelding.`, 'error');
    return null;
  }
  const base64 = await base64Of(file);
  const mime = ext === 'svg' ? 'image/svg+xml' : `image/${ext === 'jpg' ? 'jpeg' : ext}`;
  return {
    relPath: `afbeeldingen/school-${field}.${ext}`,
    base64,
    url: `data:${mime};base64,${base64}`,
  };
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
