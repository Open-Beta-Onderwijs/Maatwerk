// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › Secties (admin; on the Gebruikers tab until step 45, decision 114): per vak the
// sectievoorzitter, the sectiesecretaris (step 35) and the Gastaccount switch (step 36), stored
// in school.json `secties` (decision 13).

import { VAK_EMOJI } from '../../domain/login';
import { SUBJECT_DISPLAY } from '../../domain/rapport';
import type { EditableUser } from '../../modals/gebruiker-edit';
import { toast } from '../../shell/toast';
import { Store } from '../../store';
import { esc } from '../../utils/html';
import { el } from '../../utils/dom';

export const SUBJECTS = ['nat', 'bio', 'schk', 'wi'];
export const SUBJECT_LABEL = SUBJECT_DISPLAY as Record<string, string>;

export type SectieRole = 'voorzitter' | 'secretaris';
export const ROLE_NAME: Record<SectieRole, string> = {
  voorzitter: 'Sectievoorzitter',
  secretaris: 'Sectiesecretaris',
};

export const fullName = (u: EditableUser) =>
  [u.voornaam, u.tussenvoegsel, u.achternaam].filter(Boolean).join(' ');

const loadUsers = async () => (await Store.loadUsers()) as EditableUser[];

/** One dropdown: the active teachers of the vak, without the one holding the other role. */
function roleSelect(
  vak: string,
  role: SectieRole,
  teachers: EditableUser[],
  current: string,
  other: string,
): string {
  const offered = teachers.filter((u) => u.id !== other);
  const options = [
    `<option value="">Geen</option>`,
    ...offered.map(
      (u) =>
        `<option value="${esc(u.id)}"${u.id === current ? ' selected' : ''}>${esc(fullName(u))}</option>`,
    ),
  ];
  // Someone who no longer teaches the vak (or left) stays visible until changed.
  if (current && !offered.some((u) => u.id === current)) {
    options.push(
      `<option value="${esc(current)}" selected>(niet meer actief voor dit vak)</option>`,
    );
  }
  const id = `${role === 'voorzitter' ? 'vz' : 'sec'}-${vak}`;
  return `
    <div class="voorzitter-field">
      <label class="voorzitter-field-label" for="${id}">${ROLE_NAME[role]}</label>
      <select id="${id}" data-vak="${vak}" data-role="${role}">${options.join('')}</select>
    </div>`;
}

/** Renders the Secties item into `body`. */
export async function renderSectiebestuur(body: HTMLElement): Promise<void> {
  const hint = el(
    'p',
    'hint',
    'De sectievoorzitter en de sectiesecretaris van een vak wijzigen alle scores van dat vak ' +
      'en de leerlingen en docenten van de groepen. Ze loggen daarvoor in met de eigen pincode ' +
      'via de aparte badge "Sectievoorzitter" of "Sectiesecretaris". Met "Gastaccount" toont ' +
      'het inlogscherm van dat vak een Gast: zonder pincode, leest alles van het vak (ook ' +
      'leerlinggegevens) en wijzigt niets.',
  );
  const list = el('div', 'card voorzitter-list');
  list.id = 'voorzitter-list';
  body.replaceChildren(hint, list);
  await fillRoles(list);
}

/**
 * Instellingen › Sectie of a sectievoorzitter or -secretaris (decision 116): who holds the roles,
 * whether the Gastaccount is on and the teachers of the vak. Read-only: the admin sets them.
 */
export async function renderSectieOverview(body: HTMLElement, vak: string): Promise<void> {
  const [users, school] = await Promise.all([loadUsers(), Store.loadSchool()]);
  const sectie = school?.secties?.[vak] ?? {};
  const name = (id: string | null | undefined) => {
    const user = id ? users.find((u) => u.id === id) : undefined;
    return user ? fullName(user) : 'Niemand';
  };
  const teachers = users
    .filter((u) => u.actief && !u.isAdmin && (u.vakken ?? []).includes(vak))
    .map((u) => (u.afkorting ? `${fullName(u)} (${u.afkorting})` : fullName(u)))
    .sort((a, b) => a.localeCompare(b, 'nl'));

  const card = el('section', 'card inst-card sectie-overview');
  const list = el('dl', 'sectie-overview__list');
  const row = (term: string, value: HTMLElement | string) => {
    const dd = el('dd');
    dd.append(value);
    list.append(el('dt', '', term), dd);
  };
  row('Vak', SUBJECT_LABEL[vak] ?? vak);
  row(ROLE_NAME.voorzitter, name(sectie.voorzitter));
  row(ROLE_NAME.secretaris, name(sectie.secretaris));
  row('Gastaccount', sectie.gast === true ? 'Aan' : 'Uit');
  const docenten = el('ul', 'sectie-overview__docenten');
  for (const t of teachers) docenten.append(el('li', '', t));
  row(`Docenten (${teachers.length})`, teachers.length ? docenten : 'Geen');
  card.append(list);
  body.replaceChildren(
    card,
    el('p', 'hint', 'De beheerder wijzigt de sectierollen, het gastaccount en de docenten.'),
  );
}

async function fillRoles(container: HTMLElement): Promise<void> {
  const [users, school] = await Promise.all([loadUsers(), Store.loadSchool()]);
  const secties = school?.secties ?? {};
  container.innerHTML = SUBJECTS.map((vak) => {
    const teachers = users.filter((u) => u.actief && !u.isAdmin && (u.vakken ?? []).includes(vak));
    const vz = secties[vak]?.voorzitter ?? '';
    const sec = secties[vak]?.secretaris ?? '';
    return `
      <div class="voorzitter-row">
        <span class="voorzitter-vak"><span aria-hidden="true">${VAK_EMOJI[vak] ?? ''}</span>${esc(SUBJECT_LABEL[vak] ?? vak)}</span>
        ${roleSelect(vak, 'voorzitter', teachers, vz, sec)}
        ${roleSelect(vak, 'secretaris', teachers, sec, vz)}
        <label class="voorzitter-gast" title="Een gast logt zonder pincode in, leest alles van dit vak (ook leerlinggegevens) en kan niets wijzigen.">
          <input type="checkbox" data-gast-vak="${vak}"${secties[vak]?.gast === true ? ' checked' : ''} />
          Gastaccount
        </label>
      </div>`;
  }).join('');
  // Step 36 (decision 81): the admin switches the sectie's gast on knowingly.
  container.querySelectorAll<HTMLInputElement>('input[data-gast-vak]').forEach((box) => {
    box.addEventListener('change', async () => {
      const vak = box.dataset.gastVak!;
      const on = box.checked;
      try {
        await Store.updateSchool((s) => {
          const next = { ...(s.secties ?? {}) };
          const sectie = { ...(next[vak] ?? {}) };
          if (on) sectie.gast = true;
          else delete sectie.gast;
          if (Object.keys(sectie).length) next[vak] = sectie;
          else delete next[vak];
          s.secties = next;
        });
        toast(`Gastaccount ${SUBJECT_LABEL[vak]} ${on ? 'aangezet' : 'uitgezet'}.`, 'success');
      } catch (e) {
        toast(e instanceof Error ? e.message : String(e), 'error');
        await fillRoles(container);
      }
    });
  });
  container.querySelectorAll<HTMLSelectElement>('select[data-vak]').forEach((select) => {
    select.addEventListener('change', async () => {
      const vak = select.dataset.vak!;
      const role = select.dataset.role as SectieRole;
      const id = select.value || null;
      try {
        await Store.updateSchool((s) => {
          const next = { ...(s.secties ?? {}) };
          const sectie = { ...(next[vak] ?? {}) };
          if (id) sectie[role] = id;
          else delete sectie[role];
          // One person holds one role (the other dropdown does not offer them).
          const otherRole: SectieRole = role === 'voorzitter' ? 'secretaris' : 'voorzitter';
          if (id && sectie[otherRole] === id) delete sectie[otherRole];
          if (Object.keys(sectie).length) next[vak] = sectie;
          else delete next[vak];
          s.secties = next;
        });
        toast(`${ROLE_NAME[role]} ${SUBJECT_LABEL[vak]} opgeslagen.`, 'success');
      } catch (e) {
        toast(e instanceof Error ? e.message : String(e), 'error');
      }
      // The other dropdown leaves out whoever this one holds now.
      await fillRoles(container);
    });
  });
}
