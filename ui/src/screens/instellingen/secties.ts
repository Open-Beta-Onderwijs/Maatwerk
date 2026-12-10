// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › Secties (admin; on the Gebruikers tab until step 45, decision 114): per vak the
// sectievoorzitter, the sectiesecretaris (step 35) and the Gastaccount switch (step 36), stored
// in school.json `secties` (decision 13). Since step 53b one table (board 109) whose changes wait
// for the save bar's Opslaan (decision 171).

import type { SettingsPage } from '../../components/settings-menu';
import { switchControl, type Switch } from '../../components/switch';
import { VAK_EMOJI } from '../../domain/login';
import { SUBJECT_DISPLAY } from '../../domain/rapport';
import type { EditableUser } from '../../modals/gebruiker-edit';
import { toast } from '../../shell/toast';
import { Store } from '../../store';
import { esc } from '../../utils/html';
import { el } from '../../utils/dom';

const SUBJECTS = ['nat', 'bio', 'schk', 'wi'];
const SUBJECT_LABEL = SUBJECT_DISPLAY as Record<string, string>;

type SectieRole = 'voorzitter' | 'secretaris';
const ROLE_NAME: Record<SectieRole, string> = {
  voorzitter: 'Sectievoorzitter',
  secretaris: 'Sectiesecretaris',
};

const fullName = (u: EditableUser) =>
  [u.voornaam, u.tussenvoegsel, u.achternaam].filter(Boolean).join(' ');

const loadUsers = async () => (await Store.loadUsers()) as EditableUser[];

/** The options of one dropdown: the vak's active teachers but `other` (who holds the other
 * role), and whoever holds this role now. */
function fillRole(
  select: HTMLSelectElement,
  teachers: EditableUser[],
  current: string,
  other: string,
): void {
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
  select.innerHTML = options.join('');
}

function roleSelect(vak: string, role: SectieRole): HTMLSelectElement {
  const select = document.createElement('select');
  select.id = `${role === 'voorzitter' ? 'vz' : 'sec'}-${vak}`;
  select.dataset.vak = vak;
  select.dataset.role = role;
  select.setAttribute('aria-label', `${ROLE_NAME[role]} ${SUBJECT_LABEL[vak] ?? vak}`);
  return select;
}

/** Renders the Secties page into `body`: one table, saved with the save bar. */
export async function renderSectiebestuur(body: HTMLElement): Promise<SettingsPage> {
  const [users, school] = await Promise.all([loadUsers(), Store.loadSchool()]);
  const secties = school?.secties ?? {};
  const table = el('table', 'inst-table inst-secties') as HTMLTableElement;
  table.id = 'voorzitter-list';
  table.innerHTML =
    '<thead><tr><th scope="col">Vak</th><th scope="col">Sectievoorzitter</th>' +
    '<th scope="col">Sectiesecretaris</th><th scope="col">Gastaccount</th></tr></thead><tbody></tbody>';
  const rows = new Map<string, { vz: HTMLSelectElement; sec: HTMLSelectElement; gast: Switch }>();
  for (const vak of SUBJECTS) {
    const teachers = users.filter((u) => u.actief && !u.isAdmin && (u.vakken ?? []).includes(vak));
    const vz = roleSelect(vak, 'voorzitter');
    const sec = roleSelect(vak, 'secretaris');
    // One person holds one role: neither dropdown offers whom the other holds.
    const refill = () => {
      const [v, c] = [vz.value, sec.value];
      fillRole(vz, teachers, v, c);
      fillRole(sec, teachers, c, v);
    };
    fillRole(vz, teachers, secties[vak]?.voorzitter ?? '', secties[vak]?.secretaris ?? '');
    fillRole(sec, teachers, secties[vak]?.secretaris ?? '', secties[vak]?.voorzitter ?? '');
    vz.addEventListener('change', refill);
    sec.addEventListener('change', refill);
    // Step 36 (decision 81): the admin switches the sectie's gast on knowingly.
    const gast = switchControl({
      id: `gast-${vak}`,
      label: `Gastaccount ${SUBJECT_LABEL[vak] ?? vak}`,
      checked: secties[vak]?.gast === true,
    });
    gast.button.dataset.gastVak = vak;
    gast.button.title =
      'Een gast logt zonder pincode in, leest alles van dit vak (ook leerlinggegevens) en kan niets wijzigen.';
    const tr = el('tr');
    const name = el('th') as HTMLTableCellElement;
    name.scope = 'row';
    name.innerHTML = `<span class="voorzitter-vak"><span aria-hidden="true">${VAK_EMOJI[vak] ?? ''}</span>${esc(SUBJECT_LABEL[vak] ?? vak)}</span>`;
    const cell = (child: HTMLElement, cls = '') => {
      const td = el('td', cls);
      td.append(child);
      return td;
    };
    tr.append(name, cell(vz), cell(sec), cell(gast.element, 'inst-secties__gast'));
    table.tBodies[0]!.append(tr);
    rows.set(vak, { vz, sec, gast });
  }
  // One table in a card, no heading (board 109).
  const card = el('section', 'card inst-card inst-card--table');
  card.append(table);
  body.replaceChildren(card);

  // What the page showed, per vak: the base of the three-way save (review 53b M3).
  type Roles = { voorzitter: string; secretaris: string; gast: boolean };
  const shown = new Map<string, Roles>(
    SUBJECTS.map((vak) => [
      vak,
      {
        voorzitter: secties[vak]?.voorzitter ?? '',
        secretaris: secties[vak]?.secretaris ?? '',
        gast: secties[vak]?.gast === true,
      },
    ]),
  );
  return {
    async save() {
      // Only what was changed here is written, over the newest school.json: a colleague's (or
      // the School page's) change to anything else stays. A role changed here that changed on
      // disk meanwhile too is a conflict (review 53b M3).
      try {
        await Store.updateSchool((s) => {
          const next = { ...(s.secties ?? {}) };
          for (const [vak, r] of rows) {
            const was = shown.get(vak)!;
            const now: Roles = {
              voorzitter: r.vz.value,
              secretaris: r.sec.value,
              gast: r.gast.checked(),
            };
            const sectie = { ...(next[vak] ?? {}) };
            const disk: Roles = {
              voorzitter: sectie.voorzitter ?? '',
              secretaris: sectie.secretaris ?? '',
              gast: sectie.gast === true,
            };
            for (const key of ['voorzitter', 'secretaris', 'gast'] as const) {
              if (now[key] === was[key]) continue;
              if (disk[key] !== was[key])
                throw Object.assign(new Error('conflict'), {
                  code: 'conflict',
                  updatedBy: s._meta?.updatedBy ?? null,
                });
              if (key === 'gast') {
                if (now.gast) sectie.gast = true;
                else delete sectie.gast;
              } else if (now[key]) sectie[key] = now[key];
              else delete sectie[key];
            }
            if (Object.keys(sectie).length) next[vak] = sectie;
            else delete next[vak];
          }
          s.secties = next;
        });
      } catch (e) {
        toast(
          (e as { code?: string }).code === 'conflict'
            ? 'De sectierollen zijn intussen door iemand anders gewijzigd. Kies Annuleren om ' +
                'de nieuwste versie te laden.'
            : e instanceof Error
              ? e.message
              : String(e),
          'error',
        );
        return false;
      }
      for (const [vak, r] of rows)
        shown.set(vak, {
          voorzitter: r.vz.value,
          secretaris: r.sec.value,
          gast: r.gast.checked(),
        });
      toast('Instellingen opgeslagen.', 'success');
      return true;
    },
  };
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
