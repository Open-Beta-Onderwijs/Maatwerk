// SPDX-License-Identifier: AGPL-3.0-or-later

// SCREEN: Gebruikers (admin; design spec 4.9, board 12): sections BEHEERDER,
// ACTIEVE GEBRUIKERS (cards: 52 px avatar, name, vakken, an amber pill
// "Nog geen pincode"; actions "Pincode resetten" when a PIN exists, edit,
// deactivate) and GEDEACTIVEERDE GEBRUIKERS. PIN reset: Step 7b. The sectie roles
// moved to Instellingen › Secties in step 45 (decision 114).

import { toast } from '../shell/toast';
import { esc } from '../utils/html';
import { getAdminSubjectFilter, refreshFilters } from '../shell/filter-bar';
import { confirmDialog } from '../components/dialog';
import { ICONS } from '../utils/icons';
import { avatarHtml, loadAvatarPhotos, readPhoto } from '../components/avatar';
import { SUBJECT_DISPLAY } from '../domain/rapport';
import { openUserModal, type EditableUser } from '../modals/gebruiker-edit';
import { openUserCSVImport } from '../modals/gebruiker-import';
import { changePinFlow } from './pin';
import { refreshUserBadge } from '../shell/user-badge';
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

function userCard(user: EditableUser): string {
  const id = esc(user.id);
  const vakken = (user.vakken ?? []).map((v) => SUBJECT_LABEL[v] ?? v).join(', ') || '—';
  const pill = user.pinHash
    ? ''
    : `<span class="pill pill--amber" title="Stelt die in bij de volgende aanmelding">Nog geen pincode</span>`;
  // Order (spec 4.9): Pincode resetten (only with a PIN), edit, deactivate. The admin
  // changes their own PIN and edits their own name, afkorting, kleur and foto (user
  // 2026-12-07); never deactivated.
  const edit = `<button class="btn btn--icon" data-action="edit-user" data-id="${id}" title="Gebruiker bewerken" aria-label="Gebruiker bewerken">${ICONS.pen}</button>`;
  const own = Store.getActiveUser()?.id === user.id; // changePin changes the session's PIN
  const actions = user.isAdmin
    ? `
        ${own ? `<button class="btn btn--secondary btn--sm" data-action="change-pin" data-id="${id}" title="Kies een nieuwe pincode voor het beheerdersaccount">Pincode wijzigen</button>` : ''}
        ${edit}`
    : `
        ${user.pinHash ? `<button class="btn btn--secondary btn--sm" data-action="reset-pin" data-id="${id}" title="De gebruiker kiest bij de volgende aanmelding een nieuwe pincode">Pincode resetten</button>` : ''}
        ${edit}
        <button class="btn btn--icon${user.actief ? ' btn--icon-danger' : ''}" data-action="toggle-user" data-id="${id}"
                title="${user.actief ? 'Gebruiker deactiveren' : 'Gebruiker activeren'}"
                aria-label="${user.actief ? 'Gebruiker deactiveren' : 'Gebruiker activeren'}">
          ${user.actief ? ICONS.ban : ICONS.check}
        </button>`;
  return `
      <div class="card gebruiker-card">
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
  const adminUser = users.find((u) => u.isAdmin);

  let html = '';
  if (adminUser) html += `<h3 class="list-section-header">Beheerder</h3>${userCard(adminUser)}`;
  if (active.length)
    html += `<h3 class="list-section-header">Actieve gebruikers</h3>${active.map(userCard).join('')}`;
  if (inactive.length)
    html += `<h3 class="list-section-header muted">Gedeactiveerde gebruikers</h3>${inactive.map(userCard).join('')}`;
  if (!active.length && !adminUser) html = `<p class="hint">Nog geen gebruikers aangemaakt.</p>`;

  container.innerHTML = html;
  void loadAvatarPhotos(container, readPhoto);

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
        toast(err instanceof Error ? err.message : String(err), 'error');
      }
      await renderUserList();
    } else if (btn.dataset.action === 'toggle-user') {
      // A copy: the cached user changes only when the save succeeds (review 7a n6: a conflict
      // left the toggled state on screen).
      const next = { ...user, actief: !user.actief };
      try {
        await Store.upsertUser(next);
        toast(
          next.actief ? `${next.voornaam} geactiveerd.` : `${next.voornaam} gedeactiveerd.`,
          'success',
        );
      } catch (err) {
        const conflict = (err as { code?: string } | null)?.code === 'conflict';
        toast(
          conflict
            ? `${user.voornaam} is intussen door iemand anders gewijzigd. Probeer het opnieuw.`
            : `Opslaan mislukt: ${err instanceof Error ? err.message : String(err)}`,
          'error',
        );
        if (conflict) Store.forgetFile(`gebruikers/${user.id}.json`);
      }
      await renderUserList();
    }
  };
}
