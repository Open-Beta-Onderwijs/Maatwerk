// SPDX-License-Identifier: AGPL-3.0-or-later

// Gebruiker toevoegen / bewerken (admin; design spec 4.9, board 12):
// Voornaam / Tussenvoegsel / Achternaam; Afkorting + Kleur (12 swatches);
// Schoolsoort and Secties chips; Profielfoto with the square crop (F-19,
// components/photo-crop.ts). The user id is made once, so the photo's name and
// the user file always match (D28). "Beheerder toevoegen" (M2 decision 30):
// names, afkorting, kleur and a temporary PIN; the core makes the account (and
// its id), so the photo is added later with Bewerken.

import { closeModal, formSnapshot, guardModalClose, openModal } from '../shell/modals';
import { esc } from '../utils/html';
import { toast } from '../shell/toast';
import { avatarInitials, forgetAvatarPhotos, readPhoto } from '../components/avatar';
import { setBusy } from '../components/button';
import { mountPhotoCrop } from '../components/photo-crop';
import { RING_COLOURS } from '../domain/gebruikers';
import { newPinProblem } from '../domain/accounts';
import { userMessage } from '../bridge/errors';
import { sectieEmoji } from '../domain/login';
import { sectieKeys, sectieNaam } from '../domain/vakken';
import { READ_ONLY_SAVE_TEXT, isReadOnlyError } from '../services/read-only';
import { Store, type User } from '../store';
import { photoPathFor } from './foto-wijzigen';
import { SCHOOLSOORTEN } from '../domain/schoolsoort';
import { opaqueId } from '../domain/v2';

/** A user file as the Gebruikers screens edit it: every user has a voornaam. */
export type EditableUser = User & { voornaam: string };

const RING_NAMES = [
  'Blauw',
  'Groen',
  'Geel',
  'Oranje',
  'Rood',
  'Roze',
  'Paars',
  'Indigo',
  'Turquoise',
  'Bruin',
  'Leisteen',
  'Zwart',
];

/** The swatches: the 12, plus the user's own colour first when it is none of them. */
function ringChoices(current: string | null | undefined): { c: string; name: string }[] {
  const list = RING_COLOURS.map((c, i) => ({ c, name: RING_NAMES[i]! }));
  const own = (current ?? '').trim();
  if (own && !RING_COLOURS.some((c) => c.toLowerCase() === own.toLowerCase()))
    list.unshift({ c: own, name: 'Huidige kleur' });
  return list;
}

function chips(kind: 'ss' | 'vak', items: [string, string][], on: string[], off: string[] = []) {
  return items
    .map(([key, label]) => {
      const disabled = off.includes(key);
      return `<button type="button" class="tog-btn chip-btn ${kind}-toggle${on.includes(key) ? ' selected' : ''}${disabled ? ' tog-btn-disabled' : ''}"
        data-${kind}="${esc(key)}" aria-pressed="${on.includes(key)}"${disabled ? ' disabled' : ''}>${esc(label)}</button>`;
    })
    .join('');
}

export async function openUserModal(
  user: EditableUser | null,
  onSaved: () => Promise<void>,
  opts: { newAdmin?: boolean } = {},
): Promise<void> {
  const isNew = !user;
  const newAdmin = isNew && opts.newAdmin === true;
  const isAdmin = user?.isAdmin === true || newAdmin;
  // D28: one id, used for the file and for the photo.
  const id = user?.id ?? opaqueId('gebr');
  const title = newAdmin
    ? 'Beheerder toevoegen'
    : isNew
      ? 'Gebruiker toevoegen'
      : isAdmin
        ? 'Beheerder bewerken'
        : 'Gebruiker bewerken';
  const current = user?.foto ? await readPhoto(user.foto) : null;

  const schoolSS = (Store.getSchoolSync() as { schoolsoort?: string[] }).schoolsoort ?? [];
  const offSS = schoolSS.length ? SCHOOLSOORTEN.filter((s) => !schoolSS.includes(s)) : [];
  const rings = ringChoices(user?.kleur);
  let kleur = user?.kleur?.trim() || RING_COLOURS[0]!;

  const body = `
    <div class="form-row user-form-names">
      <div class="u-flex-2 form-group">
        <label for="f-uvoornaam">Voornaam</label>
        <input id="f-uvoornaam" type="text" value="${esc(user?.voornaam ?? '')}" />
      </div>
      <div class="u-flex-1 form-group">
        <label for="f-utussen">Tussenvoegsel</label>
        <input id="f-utussen" type="text" value="${esc(user?.tussenvoegsel ?? '')}" placeholder="van" />
      </div>
      <div class="u-flex-2 form-group">
        <label for="f-uachter">Achternaam</label>
        <input id="f-uachter" type="text" value="${esc(user?.achternaam ?? '')}" />
      </div>
    </div>
    <div class="form-row user-form-badge">
      <div class="form-group">
        <label for="f-uafkorting">Afkorting</label>
        <input id="f-uafkorting" type="text" maxlength="5" value="${esc(user?.afkorting ?? '')}" placeholder="bijv. JAN" class="u-uppercase user-form-afk" />
      </div>
      <div class="form-group u-flex-1">
        <span class="form-label" id="f-ukleur-label">Kleur</span>
        <div id="f-ukleur" class="ring-swatches" role="radiogroup" aria-labelledby="f-ukleur-label">
          ${rings
            .map(
              (r) =>
                `<button type="button" class="ring-swatch" role="radio" data-ring="${esc(r.c)}"
                   aria-label="${esc(r.name)}" title="${esc(r.name)}"></button>`,
            )
            .join('')}
        </div>
      </div>
    </div>
    ${
      // The admin edits only name, afkorting, kleur and foto (user 2026-12-07).
      isAdmin
        ? ''
        : `<div class="form-group">
      <span class="form-label">Schoolsoort</span>
      <div class="vak-toggle-group">${chips(
        'ss',
        SCHOOLSOORTEN.map((s) => [s, s]),
        user?.schoolsoort ?? [],
        offSS,
      )}</div>
    </div>
    <div class="form-group">
      <span class="form-label">Secties</span>
      <div class="vak-toggle-group">${chips(
        'vak',
        sectieKeys().map((s) => [s, `${sectieEmoji(s)} ${sectieNaam(s)}`]),
        user?.vakken ?? [],
      )}</div>
      <p class="form-line">Een docent logt per sectie apart in.</p>
    </div>`
    }
    ${
      newAdmin
        ? `<p class="hint">De nieuwe beheerder logt in met een tijdelijke pincode en kiest daarna
             een eigen pincode. Geef de tijdelijke pincode persoonlijk door.</p>
    <div class="form-row">
      <div class="form-group u-flex-1">
        <label for="f-upin">Tijdelijke pincode</label>
        <input id="f-upin" class="pin-input" type="password" inputmode="numeric" maxlength="8" autocomplete="off" />
      </div>
      <div class="form-group u-flex-1">
        <label for="f-upin-repeat">Herhaal de tijdelijke pincode</label>
        <input id="f-upin-repeat" class="pin-input" type="password" inputmode="numeric" maxlength="8" autocomplete="off" />
      </div>
    </div>`
        : `<div class="form-group">
      <span class="form-label">Profielfoto (optioneel)</span>
      <div class="user-form-photo"></div>
    </div>`
    }`;

  openModal({
    title,
    key: 'user-edit',
    size: 'form',
    body,
    footerHtml: `
      <button class="btn btn--primary" id="f-u-save">${isNew ? 'Toevoegen' : 'Opslaan'}</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>`,
    onShow: (content: HTMLElement) => {
      const val = (sel: string) => (content.querySelector(sel) as HTMLInputElement).value.trim();
      const photo = content.querySelector<HTMLElement>('.user-form-photo');
      const crop = photo
        ? mountPhotoCrop(photo, {
            current,
            ring: kleur,
            initials: avatarInitials({ ...user, afkorting: user?.afkorting ?? '' }),
            onError: (m) => toast(m, 'error'),
          })
        : NO_PHOTO;

      // Ring swatches: one selected; arrows move along them (a radio group).
      const swatches = [...content.querySelectorAll<HTMLButtonElement>('.ring-swatch')];
      const pick = (b: HTMLButtonElement, focus = false) => {
        kleur = b.dataset.ring!;
        for (const s of swatches) {
          const on = s === b;
          s.setAttribute('aria-checked', String(on));
          s.tabIndex = on ? 0 : -1;
        }
        crop.setRing(kleur);
        if (focus) b.focus();
      };
      for (const b of swatches) {
        b.style.background = b.dataset.ring!;
        b.style.setProperty('--ring', b.dataset.ring!);
        b.addEventListener('click', () => pick(b));
        b.addEventListener('keydown', (e) => {
          const i = swatches.indexOf(b);
          const step =
            e.key === 'ArrowRight' || e.key === 'ArrowDown'
              ? 1
              : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
                ? -1
                : 0;
          if (!step) return;
          e.preventDefault();
          pick(swatches[(i + step + swatches.length) % swatches.length]!, true);
        });
      }
      pick(
        swatches.find((s) => s.dataset.ring!.toLowerCase() === kleur.toLowerCase()) ?? swatches[0]!,
      );

      content.querySelectorAll<HTMLButtonElement>('.ss-toggle, .vak-toggle').forEach((btn) =>
        btn.addEventListener('click', () => {
          const on = btn.classList.toggle('selected');
          btn.setAttribute('aria-pressed', String(on));
        }),
      );
      // ✕, Escape, the backdrop, the window close and a logout ask first (review 1.0 M8, 09 m3).
      // The ring colour and the photo are not form fields.
      const initial = formSnapshot(content);
      const initialKleur = kleur;
      guardModalClose(
        () =>
          formSnapshot(content) !== initial ||
          kleur !== initialKleur ||
          crop.choice().kind !== 'unchanged',
      );

      const saveBtn = content.querySelector('#f-u-save') as HTMLButtonElement;
      saveBtn.addEventListener('click', async () => {
        const voornaam = val('#f-uvoornaam');
        if (!voornaam) {
          toast('Voornaam is verplicht.', 'error');
          return;
        }
        if (newAdmin) {
          await addAdmin(content, saveBtn, voornaam, kleur, onSaved);
          return;
        }
        const selected = (sel: string, key: string) =>
          [...content.querySelectorAll<HTMLElement>(`${sel}.selected`)].map((b) => b.dataset[key]!);
        setBusy(saveBtn, true);
        let foto = user?.foto ?? null;
        const choice = crop.choice();
        try {
          if (choice.kind === 'new') {
            foto = photoPathFor(id);
            await window.maatwerk.savePhoto(foto, choice.base64);
          } else if (choice.kind === 'removed') {
            foto = null;
          }
        } catch (e) {
          // The reference awaited a promise that never settled here (review 6 m5).
          console.error('[gebruikers]', e);
          toast(isReadOnlyError(e) ? READ_ONLY_SAVE_TEXT : 'Foto opslaan mislukt.', 'error');
          setBusy(saveBtn, false);
          return;
        }
        // Fields this form does not show (preferences) are kept from the record the form was
        // opened with; the PIN fields stay as stored (the core keeps them, step 55a.3).
        const saved: EditableUser = {
          ...(user ?? {}),
          id,
          voornaam,
          tussenvoegsel: val('#f-utussen'),
          achternaam: val('#f-uachter'),
          afkorting: val('#f-uafkorting').toUpperCase() || voornaam.slice(0, 3).toUpperCase(),
          schoolsoort: isAdmin ? (user?.schoolsoort ?? []) : selected('.ss-toggle', 'ss'),
          vakken: isAdmin ? (user?.vakken ?? sectieKeys()) : selected('.vak-toggle', 'vak'),
          kleur,
          foto,
          isAdmin: user?.isAdmin ?? false,
          actief: user?.actief ?? true,
        };
        try {
          // C16: saved over the version this form was opened with. A conflict or a
          // read-only refusal goes to the app's own message (shell/notices.ts).
          await Store.upsertUser(saved, user?._meta?.rev);
        } catch (e) {
          // A refused save leaves the photo as it was (review 26-28 m2).
          if (choice.kind === 'new') await undoPhoto(foto!, user?.foto ?? null, current);
          throw e;
        } finally {
          if (saveBtn.isConnected) setBusy(saveBtn, false);
        }
        // Removed and saved: the file goes too (review 26-28 m2 rest).
        if (choice.kind === 'removed' && user?.foto) void removePhotoFile(user.foto);
        forgetAvatarPhotos(); // a new photo under the same name shows at once (review 15 m8)
        closeModal();
        toast(isNew ? `${voornaam} toegevoegd.` : `${voornaam} opgeslagen.`, 'success');
        await onSaved();
      });
    },
  });
}

/** The photo crop's part the form uses, for "Beheerder toevoegen" (no photo yet). */
const NO_PHOTO = {
  setRing: () => {},
  choice: () => ({ kind: 'unchanged' }) as const,
};

/** "Beheerder toevoegen": the core makes the admin with the temporary PIN (M2.1). */
async function addAdmin(
  content: HTMLElement,
  saveBtn: HTMLButtonElement,
  voornaam: string,
  kleur: string,
  onSaved: () => Promise<void>,
): Promise<void> {
  const val = (sel: string) => (content.querySelector(sel) as HTMLInputElement).value.trim();
  const pin = val('#f-upin');
  const problem = newPinProblem(pin, val('#f-upin-repeat'));
  if (problem) {
    toast(problem, 'error');
    return;
  }
  setBusy(saveBtn, true);
  try {
    const saved = await window.maatwerk.createAdmin(
      {
        voornaam,
        tussenvoegsel: val('#f-utussen'),
        achternaam: val('#f-uachter'),
        afkorting: val('#f-uafkorting').toUpperCase() || voornaam.slice(0, 3).toUpperCase(),
        kleur,
      },
      pin,
    );
    Store.cacheUser(saved as unknown as User);
  } catch (e) {
    toast(isReadOnlyError(e) ? READ_ONLY_SAVE_TEXT : userMessage(e), 'error');
    return;
  } finally {
    if (saveBtn.isConnected) setBusy(saveBtn, false);
  }
  closeModal();
  toast(`${voornaam} toegevoegd als beheerder.`, 'success');
  await onSaved();
}

/** Deletes a photo file nobody points at any more; a failure is only logged. */
export async function removePhotoFile(path: string): Promise<void> {
  try {
    await window.maatwerk.deleteFile(path);
  } catch (e) {
    console.warn('[gebruikers] old photo not removed', e);
  }
}

/**
 * Puts the photo at `written` back as it was before a save that was then refused: the previous
 * photo when it lived there, else nothing (review 26-28 m2). Failures are only logged.
 */
export async function undoPhoto(
  written: string,
  before: string | null,
  beforeDataUrl: string | null,
): Promise<void> {
  try {
    const base64 = before === written ? beforeDataUrl?.split(',', 2)[1] : undefined;
    if (base64) await window.maatwerk.savePhoto(written, base64);
    else await window.maatwerk.deleteFile(written);
  } catch (e) {
    console.warn('[gebruikers] photo not restored', e);
  }
}
