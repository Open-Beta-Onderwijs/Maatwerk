// SPDX-License-Identifier: AGPL-3.0-or-later

// "Kopieer naar…" (step 36, PLAN-2 decision 82): a gast copies an opdracht to another sectie.
// Pick the sectie, then yourself as a teacher there, then your PIN; the backend checks the PIN
// (throttled like a login) and writes under that teacher's name. The copy's vak is the target
// (of a sectie with several: those picked here, step 50.0b); the linked observaties (of this vak) stay
// behind, and the dialog says so. Step 50c (decisions 139-140) uses the same dialog for a rubric
// copy (with "Observaties delen met <vak>" / "Koppelingen weglaten") and for "Ook gebruiken in
// mijn vak…" on an observatie.

import { openModal } from '../shell/modals';
import { toast } from '../shell/toast';
import { setBusy } from '../components/button';
import { esc } from '../components/dialog';
import type { PinOutcome } from '../bridge/bindings';
import type { Opdracht } from '../domain/types';
import type { Rubric } from '../domain/rubric';
import { errorMessage, holdOff } from '../screens/pin';
import { Store } from '../store';
import { fullName } from '../domain/ids';
import { copyTargets, nietMee, sectieKeys, sectieNaam, vakNaam } from '../domain/vakken';
import { versionName } from '../domain/versies';
import { asksVakken, copyVakkenField, readCopyVakken, wireCopyVakken } from './copy-vakken';
import { readVersionPick, versionPickHtml, wireVersionPick } from './version-pick';

interface TeacherLike {
  id: string;
  actief?: boolean;
  isAdmin?: boolean;
  vakken?: string[];
  [key: string]: unknown;
}

/** The active teachers of `vak` (not the admin), by name. */
function teachersOf(users: readonly TeacherLike[], vak: string): TeacherLike[] {
  return users
    .filter((u) => u.actief !== false && !u.isAdmin && (u.vakken ?? []).includes(vak))
    .sort((a, b) => (fullName(a) as string).localeCompare(fullName(b) as string, 'nl'));
}

/** What the backend answered: a PIN outcome, and on success the toast. */
interface Outcome {
  outcome: PinOutcome;
  retryAfterMs: number;
  done: boolean;
}

interface SectieDialog {
  title: string;
  subtitle: string;
  okLabel: string;
  /** The secties offered (each with an active teacher). */
  secties: string[];
  /** Form html before the Sectie (the versions, step 52). */
  head?: string;
  /** Extra form html after the PIN (a choice), and a note. */
  extra?: (vak: string) => string;
  note?: string;
  empty: string;
  submit: (a: {
    vak: string;
    vakken: string[];
    teacherId: string;
    pin: string;
    root: Element;
  }) => Promise<Outcome>;
  success: (vak: string, teacher: string) => string;
}

/** An accepted pincode, but the copy made nothing (review 1.0 n50). */
const NOTHING_COPIED = 'Er is niets gekopieerd.';

function openSectieDialog(users: TeacherLike[], spec: SectieDialog): void {
  openModal({
    title: spec.title,
    key: 'kopieer-naar',
    size: 'md',
    subtitle: spec.subtitle,
    body: spec.secties.length
      ? `${spec.head ?? ''}<div class="form-group">
          <label class="form-label" for="kn-vak">Sectie</label>
          <select id="kn-vak" class="input">
            <option value="">Kies een sectie</option>
            ${spec.secties.map((v) => `<option value="${esc(v)}">${esc(sectieNaam(v))}</option>`).join('')}
          </select>
        </div>
        <div class="kn-vakken" hidden></div>
        <div class="form-group">
          <label class="form-label" for="kn-docent">Docent (jij)</label>
          <select id="kn-docent" class="input" disabled><option value="">Kies eerst een sectie</option></select>
        </div>
        <div class="form-group">
          <label class="form-label" for="kn-pin">Je pincode</label>
          <input id="kn-pin" class="input pin-input" type="password" inputmode="numeric" maxlength="8" autocomplete="current-password" disabled />
        </div>
        <div class="kn-extra"></div>
        ${spec.note ?? ''}
        <p class="pin-error" role="alert"></p>`
      : `<p class="hint">${esc(spec.empty)}</p>`,
    footerHtml: `
      <button class="btn btn--primary" id="kn-ok" disabled>${esc(spec.okLabel)}</button>
      <button class="btn btn--secondary" data-close-modal="1">Annuleren</button>`,
    onShow: (content: HTMLElement, d) => {
      const root = content.closest('.dlg') ?? content;
      const vak = root.querySelector<HTMLSelectElement>('#kn-vak');
      const docent = root.querySelector<HTMLSelectElement>('#kn-docent');
      const pin = root.querySelector<HTMLInputElement>('#kn-pin');
      const ok = root.querySelector<HTMLButtonElement>('#kn-ok')!;
      const box = root.querySelector<HTMLElement>('.pin-error');
      const vakken = root.querySelector<HTMLElement>('.kn-vakken');
      const extra = root.querySelector<HTMLElement>('.kn-extra');
      if (!vak || !docent || !pin || !box || !vakken || !extra) return;
      // A sectie with several vakken: at least one (step 50.0b).
      const vakkenOk = () => !asksVakken(vak.value) || readCopyVakken(vakken).length > 0;
      const versionsOk = () => readVersionPick(root, '-').length > 0;
      const ready = () => {
        if (!ok.dataset.holding)
          ok.disabled = !(
            vak.value &&
            vakkenOk() &&
            versionsOk() &&
            docent.value &&
            pin.value.trim()
          );
      };
      wireVersionPick(root, ready);
      vak.addEventListener('change', () => {
        vakken.hidden = !asksVakken(vak.value);
        vakken.innerHTML = vakken.hidden ? '' : copyVakkenField(vak.value);
        wireCopyVakken(vakken, ready);
        extra.innerHTML = vak.value && spec.extra ? spec.extra(vak.value) : '';
        const list = vak.value ? teachersOf(users, vak.value) : [];
        docent.innerHTML = list.length
          ? `<option value="">Kies jezelf</option>${list
              .map((u) => `<option value="${esc(u.id)}">${esc(fullName(u) as string)}</option>`)
              .join('')}`
          : '<option value="">Kies eerst een sectie</option>';
        docent.disabled = !list.length;
        pin.disabled = true;
        pin.value = '';
        box.textContent = '';
        ready();
      });
      docent.addEventListener('change', () => {
        pin.disabled = !docent.value;
        box.textContent = '';
        if (docent.value) pin.focus();
        ready();
      });
      pin.addEventListener('input', ready);
      const submit = async () => {
        if (ok.disabled) return;
        box.textContent = '';
        setBusy(ok, true);
        try {
          const done = await spec.submit({
            vak: vak.value,
            vakken: asksVakken(vak.value) ? readCopyVakken(vakken) : [],
            teacherId: docent.value,
            pin: pin.value.trim(),
            root,
          });
          if (done.outcome !== 'ok') {
            pin.value = '';
            pin.focus();
            holdOff(ok, box, { ...done, user: null, recoveryCodes: null }, 'pincode');
            return;
          }
          // The pincode was right, but nothing was copied (review 1.0 n50).
          if (!done.done) {
            box.textContent = NOTHING_COPIED;
            return;
          }
          d.close();
          const teacher = users.find((u) => u.id === docent.value);
          toast(
            spec.success(
              sectieNaam(vak.value),
              teacher ? (fullName(teacher) as string) : docent.value,
            ),
            'success',
          );
        } catch (e) {
          box.textContent = errorMessage(e);
        } finally {
          if (ok.isConnected) {
            setBusy(ok, false);
            if (ok.dataset.holding) ok.disabled = true;
            else ready();
          }
        }
      };
      ok.addEventListener('click', () => void submit());
      pin.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
          e.preventDefault();
          void submit();
        }
      });
      (root.querySelector<HTMLInputElement>('input[name="vpick"]') ?? vak).focus();
    },
  });
}

/** The secties of `targets` that have an active teacher. */
function withTeachers(users: TeacherLike[], targets: string[]): string[] {
  return targets.filter((v) => teachersOf(users, v).length > 0);
}

/**
 * "Kopieer naar…" for opdracht `opdracht`; `versions` are the versions of its group the gast
 * sees (step 52): two or more get a checkbox each.
 */
export async function openKopieerNaar(
  opdracht: Opdracht,
  versions: readonly Opdracht[] = [],
): Promise<void> {
  const users = (await Store.loadUsers()) as TeacherLike[];
  const own = Store.getActiveSubject() as string;
  const head = versionPickHtml(versions, opdracht.id);
  const linked = Math.max(
    ...(head ? versions : [opdracht]).map((o) => (o.observaties ?? []).length),
  );
  // The observaties belong to the opdracht's vak (Wiskunde B, not the gast's "Wiskunde").
  const from = [
    ...new Set(
      opdracht.vakken?.length ? opdracht.vakken.map((v) => vakNaam(v)) : [sectieNaam(own)],
    ),
  ];
  let copied = 0;
  let achter: string[] = [];
  openSectieDialog(users, {
    title: 'Kopieer naar…',
    subtitle: versionName(opdracht),
    okLabel: 'Kopiëren',
    head,
    // Only secties the opdracht is not in yet (step 50), with a teacher to write it.
    secties: withTeachers(users, copyTargets(sectieKeys(), own, opdracht.vakken)),
    note: linked
      ? `<p class="hint">De ${linked === 1 ? 'gekoppelde observatie gaat' : `${linked} gekoppelde observaties gaan`} niet mee: die ${linked === 1 ? 'hoort' : 'horen'} bij ${esc(from.join(', '))}.</p>`
      : '',
    empty: 'Er is geen andere sectie met docenten.',
    submit: async (a) => {
      const ids = readVersionPick(a.root, opdracht.id);
      const done = await window.maatwerk.copyOpdrachtToSectie(
        ids,
        a.vak,
        a.vakken,
        a.teacherId,
        a.pin,
      );
      copied = done.opdrachten.length;
      achter = done.droppedOnderwerpen;
      return { ...done, done: copied > 0 };
    },
    // The onderwerpen of the source's own lists do not exist there (M5.8).
    success: (vak, teacher) =>
      (copied > 1
        ? `${copied} versies gekopieerd naar ${vak}, op naam van ${teacher}.`
        : `Gekopieerd naar ${vak}, op naam van ${teacher}.`) + nietMee(achter),
  });
}

/** The observaties a rubric links (at the top and per category), once each. */
function rubricObsIds(r: Pick<Rubric, 'obs_ids' | 'categories'>): string[] {
  const ids = [...(r.obs_ids ?? []), ...r.categories.flatMap((c) => c.obs_ids ?? [])];
  return [...new Set(ids)];
}

/** "Kopieer naar…" for a rubric (step 50c): the copy, and its observaties shared or left out. */
export async function openRubricKopieerNaar(rubric: Rubric): Promise<void> {
  const users = (await Store.loadUsers()) as TeacherLike[];
  const own = Store.getActiveSubject() as string;
  const linked = rubricObsIds(rubric).length;
  const secties = withTeachers(
    users,
    sectieKeys().filter((v) => v !== own),
  );
  openSectieDialog(users, {
    title: 'Kopieer naar…',
    subtitle: rubric.naam,
    okLabel: 'Kopiëren',
    secties,
    extra: linked
      ? (vak) => {
          const name = esc(sectieNaam(vak));
          const n =
            linked === 1 ? 'De gekoppelde observatie' : `De ${linked} gekoppelde observaties`;
          return `<fieldset class="form-group kn-share">
            <legend class="form-label">${n}</legend>
            <label class="radio-row"><input type="radio" name="kn-share" value="share" checked /> Observaties delen met ${name}</label>
            <label class="radio-row"><input type="radio" name="kn-share" value="drop" /> Koppelingen weglaten</label>
          </fieldset>`;
        }
      : undefined,
    empty: 'Er is geen andere sectie met docenten.',
    submit: async (a) => {
      const share =
        a.root.querySelector<HTMLInputElement>('input[name="kn-share"]:checked')?.value !== 'drop';
      const done = await window.maatwerk.copyRubricToSectie(
        rubric.id,
        a.vak,
        a.vakken,
        a.teacherId,
        a.pin,
        linked > 0 && share,
      );
      // Shared observaties got another vak: the cached lists are stale (review 50 m5).
      if (done.sharedObservaties > 0)
        await (Store.reloadObservaties(Store.getActiveSubject()) as Promise<void>).catch(() => {});
      return { ...done, done: !!done.rubric };
    },
    success: (vak, teacher) => `Rubric gekopieerd naar ${vak}, op naam van ${teacher}.`,
  });
}

interface ObsLike {
  id: string;
  naam?: string;
  subjects?: string[];
}

/** "Ook gebruiken in mijn vak…" (step 50c): another vak may use this observatie too. */
export async function openObsDelen(obs: ObsLike, onDone: () => void): Promise<void> {
  const users = (await Store.loadUsers()) as TeacherLike[];
  const own = Store.getActiveSubject() as string;
  const vakken = obs.subjects ?? [];
  openSectieDialog(users, {
    title: 'Ook gebruiken in mijn vak…',
    subtitle: obs.naam ?? '',
    okLabel: 'Delen',
    // Not the gast's own sectie, nor one that has the observatie already.
    secties: withTeachers(users, copyTargets(sectieKeys(), own, vakken)),
    note: '<p class="hint">De observatie blijft één bestand: een wijziging geldt voor elk vak dat haar gebruikt.</p>',
    empty: 'Elke andere sectie met docenten gebruikt deze observatie al.',
    submit: async (a) => {
      const done = await window.maatwerk.shareObservatieWithSectie(
        obs.id,
        a.vak,
        a.vakken,
        a.teacherId,
        a.pin,
      );
      if (done.observatie) onDone();
      return { ...done, done: !!done.observatie };
    },
    success: (vak, teacher) => `Gedeeld met ${vak}, op naam van ${teacher}.`,
  });
}
