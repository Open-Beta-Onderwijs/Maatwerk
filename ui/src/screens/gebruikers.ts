// SPDX-License-Identifier: AGPL-3.0-or-later

// SCREEN: Gebruikers (admin; design spec 4.9, board 12): sections BEHEERDERS,
// ACTIEVE GEBRUIKERS (cards: 52 px avatar, name, vakken, an amber pill
// "Nog geen pincode"; actions "Pincode resetten" when a PIN exists, edit,
// deactivate) and GEDEACTIVEERDE GEBRUIKERS. PIN reset: Step 7b. The sectie roles
// moved to Instellingen › Secties in step 45 (decision 114). Several admins
// (M2 decisions 30-34): every admin in BEHEERDERS, an inactive one greyed with
// "Activeren" there; "Beheerder toevoegen"; another admin's PIN reset sets a
// temporary PIN. The core keeps one active admin with an own PIN.

import { userMessage } from '../bridge/errors';
import { toast } from '../shell/toast';
import { esc } from '../utils/html';
import { getAdminSubjectFilter, refreshFilters } from '../shell/filter-bar';
import { confirmDialog } from '../components/dialog';
import { ICONS } from '../utils/icons';
import { avatarHtml, loadAvatarPhotos, readPhoto } from '../components/avatar';
import { SUBJECT_DISPLAY } from '../domain/rapport';
import { openUserModal, type EditableUser } from '../modals/gebruiker-edit';
import { openUserCSVImport } from '../modals/gebruiker-import';
import { changePinFlow, temporaryPinDialog } from './pin';
import { logOut, refreshUserBadge } from '../shell/user-badge';
import { Store, type User } from '../store';

const SUBJECT_LABEL = SUBJECT_DISPLAY as Record<string, string>;

const fullName = (u: EditableUser) =>
  [u.voornaam, u.tussenvoegsel, u.achternaam].filter(Boolean).join(' ');

async function loadUsers(): Promise<EditableUser[]> {
  return (await Store.loadUsers()) as EditableUser[];
}

export async function renderGebruikers(): Promise<void> {
  const container = document.getElementById('screen-gebruikers') as HTMLElement;
  // Drawn once: the filter sidebar (shell/filter-bar.ts) lives in this section (step 50).
  if (container.querySelector('#user-list')) return renderUserList();
  container.innerHTML = `
    <div class="screen-head">
      <div class="screen-header screen-header--h32">
        <h2>Gebruikers</h2>
        <div class="header-actions">
          <button class="btn btn--secondary" id="btn-import-users">↑ Gebruikers importeren, heractiveren en deactiveren</button>
          <button class="btn btn--primary" id="btn-add-user">+ Gebruiker toevoegen</button>
        </div>
      </div>
      <div class="filter-row" id="filter-row-gebruikers"></div>
    </div>
    <div id="user-list" class="card-list users"></div>`;
  refreshFilters();

  await renderUserList();

  container
    .querySelector('#btn-add-user')!
    .addEventListener('click', () => void openUserModal(null, renderUserList));
  container
    .querySelector('#btn-import-users')!
    .addEventListener('click', () => openUserCSVImport(renderUserList));
}

function pinPill(user: EditableUser): string {
  if (!user.hasPin)
    return `<span class="pill pill--amber" title="Stelt die in bij de volgende aanmelding">Nog geen pincode</span>`;
  if (user.hasTemporaryPin)
    return `<span class="pill pill--amber" title="Kiest bij de volgende aanmelding een eigen pincode">Tijdelijke pincode</span>`;
  return '';
}

/** As the core's `admins::counts`: an active admin with an own PIN (not a temporary one). */
const countsAsAdmin = (u: EditableUser) =>
  u.isAdmin === true && u.actief !== false && u.hasPin === true && u.hasTemporaryPin !== true;

/**
 * `canDeactivate`: false for an admin when no other admin counts (the core would refuse it,
 * M2 decision 33), so the button is not offered.
 */
function userCard(user: EditableUser, canDeactivate = true): string {
  const id = esc(user.id);
  const vakken = user.isAdmin
    ? 'Beheerder'
    : (user.vakken ?? []).map((v) => SUBJECT_LABEL[v] ?? v).join(', ') || '—';
  // Order (spec 4.9): Pincode resetten (only with a PIN), edit, deactivate. An admin changes
  // their own PIN (user 2026-12-07); another admin's reset sets a temporary PIN (M2.1), not
  // offered for an inactive admin (the temporary PIN is for a login). A teacher keeps it.
  const who = user.isAdmin ? 'Beheerder' : 'Gebruiker';
  const edit = `<button class="btn btn--icon" data-action="edit-user" data-id="${id}" title="${who} bewerken" aria-label="${who} bewerken">${ICONS.pen}</button>`;
  const own = Store.getActiveUser()?.id === user.id; // changePin changes the session's PIN
  const pinAction = own
    ? `<button class="btn btn--secondary btn--sm" data-action="change-pin" data-id="${id}" title="Kies een nieuwe pincode voor je eigen account">Pincode wijzigen</button>`
    : user.hasPin && (user.actief || !user.isAdmin)
      ? `<button class="btn btn--secondary btn--sm" data-action="reset-pin" data-id="${id}" title="${
          user.isAdmin
            ? 'Geef een tijdelijke pincode; de beheerder kiest daarna een eigen pincode'
            : 'De gebruiker kiest bij de volgende aanmelding een nieuwe pincode'
        }">Pincode resetten</button>`
      : '';
  const toggle = user.actief ? `${who} deactiveren` : `${who} activeren`;
  const toggleButton =
    user.actief && !canDeactivate
      ? ''
      : `<button class="btn btn--icon${user.actief ? ' btn--icon-danger' : ''}" data-action="toggle-user" data-id="${id}"
                title="${toggle}" aria-label="${toggle}">
          ${user.actief ? ICONS.ban : ICONS.check}
        </button>`;
  const actions = `
        ${pinAction}
        ${edit}
        ${toggleButton}`;
  const pill = pinPill(user);
  const inactive = user.isAdmin && !user.actief ? ' gebruiker-card--inactive' : '';
  return `
      <div class="card gebruiker-card${inactive}">
        ${avatarHtml(user, { size: 52 })}
        <div class="gebruiker-card-body">
          <div class="gebruiker-card-name"><b>${esc(fullName(user))}</b>${pill}</div>
          <div class="gebruiker-card-vakken">${esc(vakken)}</div>
        </div>
        <div class="card-actions">${actions}</div>
      </div>`;
}

async function renderUserList(): Promise<void> {
  const container = document.getElementById('user-list');
  if (!container) return;

  const users = await loadUsers();
  const subjFilter = getAdminSubjectFilter() as string | null;
  const matchesFilter = (u: EditableUser) => !subjFilter || (u.vakken ?? []).includes(subjFilter);
  const active = users.filter((u) => u.actief && !u.isAdmin && matchesFilter(u));
  const inactive = users.filter((u) => !u.actief && !u.isAdmin && matchesFilter(u));
  // Active admins first, each part by name; an inactive admin stays in this section
  // (M2 decision 34).
  const admins = users
    .filter((u) => u.isAdmin)
    .sort(
      (a, b) =>
        Number(b.actief !== false) - Number(a.actief !== false) ||
        fullName(a).localeCompare(fullName(b), 'nl'),
    );

  let html = `
    <div class="list-section-row">
      <h3 class="list-section-header">Beheerders</h3>
      <button class="btn btn--secondary btn--sm" id="btn-add-admin">+ Beheerder toevoegen</button>
    </div>
    ${admins
      .map((a) =>
        userCard(
          a,
          admins.some((o) => o.id !== a.id && countsAsAdmin(o)),
        ),
      )
      .join('')}`;
  if (active.length)
    html += `<h3 class="list-section-header">Actieve gebruikers</h3>${active.map((u) => userCard(u)).join('')}`;
  if (inactive.length)
    html += `<h3 class="list-section-header muted">Gedeactiveerde gebruikers</h3>${inactive.map((u) => userCard(u)).join('')}`;
  if (!active.length && !inactive.length)
    html += `<p class="hint">Nog geen gebruikers aangemaakt.</p>`;

  container.innerHTML = html;
  void loadAvatarPhotos(container, readPhoto);

  container.querySelector('#btn-add-admin')!.addEventListener('click', () => {
    void openUserModal(null, renderUserList, { newAdmin: true });
  });

  container.onclick = async (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('button[data-action]');
    if (!btn || !container.contains(btn)) return;
    const user = (await loadUsers()).find((u) => u.id === btn.dataset.id);
    if (!user) return;
    if (btn.dataset.action === 'edit-user') {
      void openUserModal(user, async () => {
        refreshUserBadge(); // the admin's own record (review 49 M1)
        await renderUserList();
      });
    } else if (btn.dataset.action === 'change-pin') {
      // The session's own PIN: Gebruikers is admin-only, so this is the admin's account.
      await changePinFlow(window.maatwerk, (saved) => Store.cacheUser(saved));
      await renderUserList();
    } else if (btn.dataset.action === 'reset-pin' && user.isAdmin) {
      const saved = await temporaryPinDialog(user, window.maatwerk);
      if (!saved) return;
      Store.cacheUser(saved);
      toast(`${user.voornaam} heeft een tijdelijke pincode.`, 'success');
      await renderUserList();
    } else if (btn.dataset.action === 'reset-pin') {
      const ok = await confirmDialog(
        `${user.voornaam} kiest bij de volgende aanmelding een nieuwe pincode.`,
        { title: 'Pincode resetten', okLabel: 'Resetten', danger: true },
      );
      if (!ok) return;
      try {
        Store.cacheUser((await window.maatwerk.resetPin(user.id)) as User);
        toast(`Pincode van ${user.voornaam} gereset.`, 'success');
      } catch (err) {
        toast(userMessage(err), 'error');
      }
      await renderUserList();
    } else if (btn.dataset.action === 'toggle-user') {
      // A copy: the cached user changes only when the save succeeds (review 7a n6: a conflict
      // left the toggled state on screen).
      const next = { ...user, actief: !user.actief };
      const self = Store.getActiveUser()?.id === user.id;
      if (self) {
        const ok = await confirmDialog(
          'Je deactiveert je eigen account en wordt daarna uitgelogd. Een andere beheerder kan je weer activeren.',
          { title: 'Jezelf deactiveren', okLabel: 'Deactiveren', danger: true },
        );
        if (!ok) return;
      }
      try {
        await Store.upsertUser(next);
        toast(
          next.actief ? `${next.voornaam} geactiveerd.` : `${next.voornaam} gedeactiveerd.`,
          'success',
        );
        if (self) {
          logOut();
          return;
        }
      } catch (err) {
        const conflict = (err as { code?: string } | null)?.code === 'conflict';
        toast(
          conflict
            ? `${user.voornaam} is intussen door iemand anders gewijzigd. Probeer het opnieuw.`
            : `Opslaan mislukt. ${userMessage(err)}`,
          'error',
        );
        if (conflict) Store.forgetFile(`gebruikers/${user.id}.json`);
      }
      await renderUserList();
    }
  };
}
