// SPDX-License-Identifier: AGPL-3.0-or-later

// Instellingen › Secties (admin; on the Gebruikers tab until step 45, decision 114): a card per
// sectie (step M3.3, board 112 A) with its vakken in order, the sectievoorzitter, the
// sectiesecretaris (step 35) and the Gastaccount switch (step 36). Those and the order wait for the
// save bar's Opslaan (decision 171); a dialog or menu saves at once and leaves them as they are.

import type { MaatwerkApi } from '../../bridge/api';
import { errorCode, userMessage } from '../../bridge/errors';
import { reportSave } from '../../components/button';
import {
  cardMenuButton,
  showCardMenu,
  writeAction,
  type MenuAction,
} from '../../components/card-menu';
import { confirmDialog } from '../../components/dialog';
import type { SettingsContext, SettingsPage } from '../../components/settings-menu';
import { switchControl } from '../../components/switch';
import { sectieEmoji } from '../../domain/login';
import type { Vak } from '../../domain/types';
import {
  codesText,
  jaarlagenText,
  letterClash,
  placeVak,
  type SchoolUsage,
  type VakCatalogue,
} from '../../domain/vak-catalogue';
import { sectieKeys, sectieNaam, sectieOf } from '../../domain/vakken';
import { openVakModal } from '../../modals/eigen-vak';
import type { EditableUser } from '../../modals/gebruiker-edit';
import { openSectieModal } from '../../modals/sectie-edit';
import { saveSchool } from '../../modals/toetsnummers';
import { toast } from '../../shell/toast';
import { Store, type School } from '../../store';
import { esc } from '../../utils/html';
import { el, h } from '../../utils/dom';
import { ICONS } from '../../utils/icons';
import { cardButton } from './card';
import { GEBRUIK_ONBEKEND, readAll } from './gebruik';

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
      `<option value="${esc(current)}" selected>(niet meer actief voor deze sectie)</option>`,
    );
  }
  select.innerHTML = options.join('');
}

/** What the save bar saves of a sectie. */
interface Beheer {
  voorzitter: string;
  secretaris: string;
  gast: boolean;
  /** The vak keys in order. */
  vakken: string[];
}

const beheerOf = (s: NonNullable<School['secties']>[string]): Beheer => ({
  voorzitter: s?.voorzitter ?? '',
  secretaris: s?.secretaris ?? '',
  gast: s?.gast === true,
  vakken: [...(s?.vakken ?? [])],
});

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The changes on the page: what it showed (`was`) and what is chosen (`now`), per sectie. The base
 * of a three-way save (review 53b M3); a dialog that saves at once leaves them as they are.
 */
class Wijzigingen {
  readonly was = new Map<string, Beheer>();
  readonly now = new Map<string, Beheer>();

  /** Takes a newer school: a field that is not changed here follows it. */
  adopt(school: School): void {
    for (const [key, s] of Object.entries(school.secties ?? {})) {
      const disk = beheerOf(s);
      const [was, now] = [this.was.get(key), this.now.get(key)];
      if (!was || !now) {
        this.was.set(key, disk);
        this.now.set(key, structuredClone(disk));
        continue;
      }
      for (const f of ['voorzitter', 'secretaris'] as const)
        if (now[f] === was[f]) now[f] = was[f] = disk[f];
      if (now.gast === was.gast) now.gast = was.gast = disk.gast;
      if (same(now.vakken, was.vakken)) now.vakken = [...disk.vakken];
      else
        now.vakken = [
          ...now.vakken.filter((v) => disk.vakken.includes(v)),
          ...disk.vakken.filter((v) => !now.vakken.includes(v)),
        ];
      was.vakken = [...disk.vakken];
    }
    for (const key of [...this.now.keys()])
      if (!school.secties?.[key]) {
        this.now.delete(key);
        this.was.delete(key);
      }
  }

  /**
   * `school` with only what was changed here: a colleague's (or the School page's) change to
   * anything else stays. A field changed on disk meanwhile too is a conflict.
   */
  apply(school: School): School {
    const secties = { ...school.secties };
    for (const [key, now] of this.now) {
      const was = this.was.get(key)!;
      if (same(was, now)) continue;
      const sectie = secties[key];
      const disk = beheerOf(sectie);
      const next = { ...sectie };
      for (const f of ['voorzitter', 'secretaris', 'gast', 'vakken'] as const) {
        if (same(now[f], was[f])) continue;
        if (!sectie || !same(disk[f], was[f]))
          throw Object.assign(new Error('conflict'), {
            code: 'conflict',
            updatedBy: school._meta?.updatedBy ?? null,
          });
        if (f === 'vakken') next.vakken = [...now.vakken];
        else if (f === 'gast') {
          if (now.gast) next.gast = true;
          else delete next.gast;
        } else if (now[f]) next[f] = now[f];
        else delete next[f];
      }
      secties[key] = next;
    }
    return { ...school, secties };
  }
}

interface Page {
  school: School;
  users: EditableUser[];
  /** Null: a file could not be read. */
  usage: SchoolUsage | null;
  catalogue: VakCatalogue;
  staged: Wijzigingen;
  dirty(): void;
  reload(): Promise<void>;
}

function roleSelect(vak: string, role: SectieRole): HTMLSelectElement {
  const select = document.createElement('select');
  select.id = `${role === 'voorzitter' ? 'vz' : 'sec'}-${vak}`;
  select.dataset.vak = vak;
  select.dataset.role = role;
  select.setAttribute('aria-label', `${ROLE_NAME[role]} ${sectieNaam(vak)}`);
  return select;
}

/** The vakken of a sectie in order: dragged by the handle, or moved with the arrow keys. */
function vakList(p: Page, sectie: string): HTMLElement {
  const now = p.staged.now.get(sectie)!;
  const list = h('ul', { class: 'sectie-vakken', 'data-sectie': sectie });
  let dragged: string | null = null;
  const move = (vak: string, to: number) => {
    const rest = now.vakken.filter((v) => v !== vak);
    const at = Math.max(0, Math.min(to, rest.length));
    if (now.vakken[at] === vak) return;
    now.vakken = [...rest.slice(0, at), vak, ...rest.slice(at)];
    draw();
    p.dirty();
  };
  const rowOf = (key: string): HTMLElement => {
    const vak = p.school.vakken?.[key];
    const naam = vak?.naam ?? key;
    const handle = h(
      'button',
      {
        type: 'button',
        class: 'sectie-vakken__handle',
        'aria-label': `${naam} verplaatsen (pijl omhoog of omlaag)`,
        title: 'Slepen om te verplaatsen, of pijl omhoog en omlaag',
      },
      '⋮⋮',
    );
    handle.addEventListener('keydown', (e) => {
      const step = e.key === 'ArrowUp' ? -1 : e.key === 'ArrowDown' ? 1 : 0;
      if (!step) return;
      e.preventDefault();
      move(key, now.vakken.indexOf(key) + step);
      list.querySelector<HTMLElement>(`[data-vak="${CSS.escape(key)}"] button`)?.focus();
    });
    const row = h(
      'li',
      { 'data-vak': key, draggable: 'true' },
      handle,
      h('span', { class: 'sectie-vakken__naam' }, naam),
      h('span', { class: 'sectie-vakken__code' }, vak ? codesText(key, vak) : key),
      h('span', { class: 'sectie-vakken__klas' }, vak ? jaarlagenText(vak.jaarlagen) : ''),
      h(
        'span',
        { class: `sectie-vakken__letter${vak?.letter ? '' : ' is-empty'}`, title: 'Badgeletter' },
        vak?.letter ?? '—',
      ),
    );
    row.addEventListener('dragstart', (e) => {
      dragged = key;
      e.dataTransfer?.setData('text/plain', naam);
      row.classList.add('is-dragged');
    });
    row.addEventListener('dragend', () => {
      dragged = null;
      row.classList.remove('is-dragged');
    });
    row.addEventListener('dragover', (e) => {
      if (dragged === null) return;
      e.preventDefault();
      row.classList.toggle('is-over', dragged !== key);
    });
    row.addEventListener('dragleave', () => row.classList.remove('is-over'));
    row.addEventListener('drop', (e) => {
      e.preventDefault();
      row.classList.remove('is-over');
      if (dragged !== null && dragged !== key) move(dragged, now.vakken.indexOf(key));
    });
    return row;
  };
  const draw = () =>
    list.replaceChildren(
      ...(now.vakken.length
        ? now.vakken.map(rowOf)
        : [h('li', { class: 'sectie-vakken__empty' }, 'Nog geen vakken.')]),
    );
  draw();
  return list;
}

/** The vakken that are in no sectie yet. */
const losseVakken = (school: School): [string, Vak][] =>
  Object.entries(school.vakken ?? {})
    .flatMap(([k, v]) => (v && !sectieOf(k, school) ? [[k, v] as [string, Vak]] : []))
    .sort((a, b) => a[1].naam.localeCompare(b[1].naam, 'nl'));

/** Saves one change at once; true when it was saved. */
async function saveNow(p: Page, change: (s: School) => School, done: string): Promise<void> {
  try {
    if (!(await saveSchool(change))) return;
  } catch (e) {
    reportSave(e);
    return;
  }
  toast(done, 'success');
  await p.reload();
}

function editVak(p: Page, key: string, sectie?: string): void {
  openVakModal({ ...p, key, ...(sectie ? { sectie } : {}), onSaved: p.reload });
}

/** "+ Vak toevoegen": the vakken without a sectie; one that needs a badge letter opens Bewerken. */
function addVakItems(p: Page, sectie: string): MenuAction[] {
  const loose = losseVakken(p.school);
  if (!loose.length)
    return [
      {
        icon: ICONS.plus,
        label: 'Geen vakken zonder sectie',
        disabled: 'Voeg een vak toe bij Vakken, of kies daar bij een vak een andere sectie.',
        hint: 'Voeg eerst een vak toe bij Vakken.',
      },
    ];
  return loose.map(([key, vak]) =>
    writeAction({
      icon: ICONS.plus,
      label: vak.naam,
      run: () =>
        letterClash(p.school, sectie, key, vak)
          ? editVak(p, key, sectie)
          : void saveNow(
              p,
              (s) => placeVak(s, key, sectie),
              `${vak.naam} hoort nu bij deze sectie.`,
            ),
    }),
  );
}

/** Why the sectie cannot be removed (M3 decision 92; the core checks it again), or null. */
function removeBlocked(p: Page, sectie: string): string | null {
  if (p.school.secties?.[sectie]?.vakken?.length)
    return 'Er horen nog vakken bij deze sectie. Geef ze bij Vakken eerst een andere sectie.';
  if (!p.usage) return GEBRUIK_ONBEKEND;
  const u = p.usage.secties[sectie];
  if (u?.gebruikers) return 'Er zijn nog gebruikers die voor deze sectie inloggen.';
  if (u?.scores) return 'Er zijn scores van leerlingen van deze sectie bewaard.';
  if (u?.items) return 'Er zijn nog groepen, toetsen of rubrics van deze sectie.';
  return null;
}

function sectieCard(p: Page, key: string): HTMLElement {
  const now = p.staged.now.get(key)!;
  const naam = sectieNaam(key, p.school);
  const teachers = p.users.filter((u) => u.actief && !u.isAdmin && (u.vakken ?? []).includes(key));
  const vz = roleSelect(key, 'voorzitter');
  const sec = roleSelect(key, 'secretaris');
  // One person holds one role: neither dropdown offers whom the other holds.
  const refill = () => {
    fillRole(vz, teachers, now.voorzitter, now.secretaris);
    fillRole(sec, teachers, now.secretaris, now.voorzitter);
  };
  refill();
  for (const s of [vz, sec])
    s.addEventListener('change', () => {
      now.voorzitter = vz.value;
      now.secretaris = sec.value;
      refill();
    });
  // Step 36 (decision 81): the admin switches the sectie's gast on knowingly.
  const gastText = h('span', { class: 'sectie-card__gast' });
  const showGast = (on: boolean) =>
    (gastText.textContent = on ? 'Aan: leest zonder pincode' : 'Uit');
  const gast = switchControl({
    id: `gast-${key}`,
    label: `Gastaccount ${naam}`,
    checked: now.gast,
    onChange: (on) => {
      now.gast = on;
      showGast(on);
    },
  });
  showGast(now.gast);
  gast.button.dataset.gastVak = key;
  gast.button.title =
    'Een gast logt zonder pincode in, leest alles van deze sectie (ook leerlinggegevens) en kan niets wijzigen.';

  const editNaam = () => openSectieModal({ sectie: key, school: p.school, onSaved: p.reload });
  const emoji = h(
    'button',
    {
      type: 'button',
      class: 'sectie-card__emoji',
      'aria-label': `Naam en emoji van ${naam} wijzigen`,
      onclick: editNaam,
    },
    sectieEmoji(key, p.school) || '＋',
  );
  const menu = h('span');
  menu.innerHTML = cardMenuButton({ sectie: key }, `Meer acties voor ${naam}`);
  const menuButton = menu.firstElementChild as HTMLElement;
  menuButton.addEventListener('click', () => {
    const remove = async () => {
      const ok = await confirmDialog('De sectie is leeg en verdwijnt van het inlogscherm.', {
        title: `Sectie ${naam} verwijderen?`,
        okLabel: 'Verwijderen',
        danger: true,
      });
      if (ok)
        await saveNow(
          p,
          (s) => {
            const secties = { ...s.secties };
            delete secties[key];
            return { ...s, secties };
          },
          `Sectie ${naam} verwijderd.`,
        );
    };
    void showCardMenu(menuButton, [
      writeAction({ icon: ICONS.pen, label: 'Naam en emoji', run: editNaam }),
      writeAction({
        icon: ICONS.trash,
        label: 'Verwijderen',
        danger: true,
        disabled: removeBlocked(p, key),
        run: remove,
      }),
    ]);
  });
  const add = cardButton('+ Vak toevoegen', 'btn btn--sm sectie-card__add');
  add.setAttribute('aria-haspopup', 'menu');
  add.addEventListener('click', () => void showCardMenu(add, addVakItems(p, key)));

  const docenten = teachers.length === 1 ? '1 docent' : `${teachers.length} docenten`;
  return h(
    'section',
    { class: 'card sectie-card', 'data-sectie': key, 'aria-label': `Sectie ${naam}` },
    h(
      'div',
      { class: 'sectie-card__head' },
      emoji,
      h(
        'div',
        { class: 'sectie-card__text' },
        h('h4', {}, naam),
        h('span', {}, `${key} · ${docenten}`),
      ),
      menuButton,
    ),
    h('div', { class: 'sectie-card__label' }, 'Vakken, in deze volgorde'),
    vakList(p, key),
    add,
    h(
      'div',
      { class: 'sectie-card__foot' },
      h('label', { for: vz.id }, 'Voorzitter'),
      vz,
      h('label', { for: sec.id }, 'Secretaris'),
      sec,
      h('span', {}, 'Gastaccount'),
      h('span', { class: 'inst-secties__gast' }, gast.element, gastText),
    ),
  );
}

/** The amber bar with the vakken without a sectie. */
function looseNotice(p: Page): HTMLElement | null {
  const loose = losseVakken(p.school);
  if (!loose.length) return null;
  const one = loose.length === 1;
  const btn = cardButton('Indelen…');
  btn.addEventListener('click', () => {
    if (one) return editVak(p, loose[0]![0]);
    void showCardMenu(
      btn,
      loose.map(([key, vak]) => ({
        icon: ICONS.pen,
        label: vak.naam,
        run: () => editVak(p, key),
      })),
    );
  });
  return h(
    'div',
    { class: 'inst-notice', role: 'status' },
    h(
      'span',
      {},
      h('b', {}, loose.map(([, v]) => v.naam).join(', ')),
      one
        ? ' hoort nog bij geen sectie. Docenten kunnen er pas mee werken als het in een sectie staat.'
        : ' horen nog bij geen sectie. Docenten kunnen er pas mee werken als ze in een sectie staan.',
    ),
    btn,
  );
}

/** Renders the Secties page into `body`: a card per sectie (board 112 A). */
export async function renderSectiebestuur(
  body: HTMLElement,
  api: Pick<MaatwerkApi, 'vakCatalogue' | 'schoolUsage'>,
  ctx: Pick<SettingsContext, 'markDirty'>,
): Promise<SettingsPage> {
  const staged = new Wijzigingen();
  const draw = async (): Promise<void> => {
    const [users, loaded, { value: usage, notice }, catalogue] = await Promise.all([
      loadUsers(),
      Store.loadSchool(),
      readAll(api.schoolUsage(), 'secties-onbekend', 'Verwijderen kan nu niet.'),
      api.vakCatalogue(),
    ]);
    const school = loaded ?? {};
    staged.adopt(school);
    const p: Page = {
      school,
      users,
      usage,
      catalogue,
      staged,
      dirty: () => ctx.markDirty(),
      reload: draw,
    };
    const add = cardButton('+ Sectie toevoegen', 'btn btn--primary');
    add.id = 'btn-sectie';
    add.addEventListener('click', () => openSectieModal({ school, onSaved: draw }));
    const keys = sectieKeys(school).filter((k) => staged.now.has(k));
    body.replaceChildren(
      h('div', { class: 'vakken-bar vakken-bar--end' }, add),
      ...notice,
      ...[looseNotice(p)].flatMap((n) => (n ? [n] : [])),
      h(
        'div',
        { class: 'sectie-cards', id: 'voorzitter-list' },
        ...keys.map((k) => sectieCard(p, k)),
      ),
    );
  };
  await draw();
  return {
    async save() {
      try {
        if (!(await saveSchool((s) => staged.apply(s)))) return false;
      } catch (e) {
        toast(
          errorCode(e) === 'conflict'
            ? 'De secties zijn intussen door iemand anders gewijzigd. Kies Annuleren om de ' +
                'nieuwste versie te laden.'
            : userMessage(e),
          'error',
        );
        return false;
      }
      staged.was.clear();
      staged.now.clear();
      await draw();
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
  row('Vak', sectieNaam(vak));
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
