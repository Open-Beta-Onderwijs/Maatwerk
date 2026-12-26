// SPDX-License-Identifier: AGPL-3.0-or-later

// The avatar in the top bar and what logging in and out changes in the shell (split from
// app.js in step 44b): the user menu (F-17), the tabs per role, the gast mode (step 36), the
// filter bar, presence and the background checks.

import { userMessage } from '../bridge/errors';
import { readPhoto, renderAvatar } from '../components/avatar';
import { closeUserMenu, toggleUserMenu } from '../components/user-menu';
import { fullName } from '../domain/ids';
import { sectieNaam } from '../domain/vakken';
import { openAiSettings } from '../modals/ai-settings';
import { openFotoWijzigen } from '../modals/foto-wijzigen';
import * as Presence from '../presence';
import { closeEditorAfterLogout } from '../modals/editor';
import { showAbout } from '../screens/about';
import { changePinFlow, renewCodesFlow } from '../screens/pin';
import { closePreview } from '../screens/opdrachten/preview';
import { closeRubricPreview } from '../screens/rubrics/preview';
import { logoutAfterSaves } from '../screens/scores/session';
import { confirmLogout } from '../services/quit-guard';
import { setGuest } from '../services/read-only';
import { type ActiveRole, Store, type User } from '../store';
import { forgetSettingsItems } from '../components/settings-menu';
import { applyCompact, applyLook, baseLook, currentLook, isCompact } from '../theme';
import { hideBerichtenButton, showBerichtenButton, wireBerichtenButton } from './berichten-button';
import { initFilterBar, resetFilterBar } from './filter-bar';
import { navigateTo, setLeaveGuard } from './nav';
import { checkDataInBackground, scheduleTamperedCheck } from './notices';
import { clearPersistent, toast } from './toast';
import { forgetYear } from './year-selects';
import { showChangesAfterLogin, showRecentChanges } from '../modals/wat-is-nieuw';

/**
 * Tabs only the admin sees (Instellingen: everyone but a gast); tabs the admin does not see
 * (rubrics: decision 25).
 */
const ADMIN_ONLY = ['gebruikers', 'instellingen'];
const TEACHER_ONLY = ['toetsen', 'rubrics', 'observaties'];

function badgeButton(): HTMLElement {
  const btn = document.getElementById('user-badge-btn');
  if (!btn) throw new Error('#user-badge-btn missing');
  return btn;
}

/** Spec 3.6: square for the admin and a sectievoorzitter login. */
const squareAvatar = (user: User, role: ActiveRole | null) => !!user.isAdmin || !!role;

function drawAvatar(btn: HTMLElement, user: User, role: ActiveRole | null): void {
  void renderAvatar(
    btn,
    user,
    { size: 38, ring: 'accent', square: squareAvatar(user, role) },
    readPhoto,
  );
}

/** The look is on screen already; only the save failed (review 50 n6). */
function lookNotSaved(e: unknown): void {
  toast(`Je weergave is niet opgeslagen. ${userMessage(e)}`, 'error');
}

function roleLabel(role: ActiveRole | null): string {
  if (role?.gast) return `Gast · ${sectieNaam(role.gast)} · alleen lezen`;
  if (!role?.bestuur) return '';
  const name = role.kind === 'secretaris' ? 'Sectiesecretaris' : 'Sectievoorzitter';
  return `${name} ${sectieNaam(role.bestuur)}`;
}

/** The line under the name in the user menu (spec 3.6). */
function menuSubtitle(user: User, role: ActiveRole | null): string {
  if (role) return roleLabel(role);
  if (user.isAdmin) return 'Beheerder';
  const vak = Store.getActiveSubject();
  return vak ? `Docent · ${sectieNaam(vak)}` : 'Docent';
}

function applyRoleVisibility(user: User, role: ActiveRole | null): void {
  // Everyone but a gast has Instellingen: the sectiebestuur theirs (decision 96), a docent the
  // eindtermen to read (M5 decisions 50, 77).
  const hidden = user.isAdmin
    ? TEACHER_ONLY
    : role?.gast
      ? ADMIN_ONLY
      : ADMIN_ONLY.filter((s) => s !== 'instellingen');
  document.querySelectorAll<HTMLElement>('.nav-btn').forEach((btn) => {
    btn.classList.toggle('hidden', hidden.includes(btn.dataset.screen ?? ''));
  });
}

function setGastMode(on: boolean): void {
  // Step 36: the gast reads, never writes; `data-gast` hides every create/edit/delete control.
  document.documentElement.toggleAttribute('data-gast', on);
  document.getElementById('gast-pill')?.classList.toggle('hidden', !on);
}

/** Redraws the top bar avatar and its tooltip from the active user (after an own-record edit). */
export function refreshUserBadge(): void {
  const user = Store.getActiveUser() as User | null;
  if (!user) return;
  const role = Store.getActiveRole();
  const btn = badgeButton();
  drawAvatar(btn, user, role);
  btn.title = `${fullName(user)}${role ? ` (${roleLabel(role)})` : ''}: gebruikersmenu`;
}

/** After a login: the avatar, the tabs and filters of this user, presence, the checks. */
export async function showUserBadge(user: User, subject: string | null): Promise<void> {
  const role = Store.getActiveRole();
  const gast = Store.isGast();
  setGastMode(gast);
  const btn = badgeButton();
  btn.dataset.userId = user.id;
  drawAvatar(btn, user, role);
  btn.title = `${fullName(user)}${role ? ` (${roleLabel(role)})` : ''}: gebruikersmenu`;
  btn.setAttribute('aria-label', 'Gebruikersmenu');
  btn.classList.remove('hidden');

  await initFilterBar(user, subject);
  applyRoleVisibility(user, role);
  showBerichtenButton();
  void Presence.start(user.id);
  if (user.isAdmin) void checkDataInBackground();
  scheduleTamperedCheck();
  // Decision 190: what changed since the version this user saw last.
  void showChangesAfterLogin(user, gast);
}

/**
 * Ends this user's session (review 1.0 m9): the logout, and a login that failed after the
 * backend accepted it. Nothing of this user stays for the next one on a shared PC: the editor,
 * the previews, presence, persistent toasts (a score error names a student), the leave guard,
 * the look and filters, the store's active user and the backend session (which also closes the
 * backend's editor, AI turns and picked files).
 */
export function endSession(): void {
  closeUserMenu();
  closeEditorAfterLogout();
  // The previews belong to this user (their buttons, rights and Berichten; review 51 m2).
  closePreview();
  closeRubricPreview();
  hideBerichtenButton();
  setGuest(false);
  setGastMode(false);
  Presence.stop();
  const btn = badgeButton();
  btn.classList.add('hidden');
  btn.replaceChildren();
  delete btn.dataset.userId;
  delete btn.dataset.avatarFoto;
  forgetYear();
  forgetSettingsItems(); // the next user's Instellingen start at the top
  setLeaveGuard(null); // nothing of this user's screens may ask the next one
  clearPersistent();
  applyLook(baseLook());
  applyCompact(false);
  resetFilterBar();
  const user = Store.getActiveUser();
  logoutAfterSaves(async () => {
    // After the queued score saves, which are stamped with the user who typed them.
    if (Store.getActiveUser()?.id === user?.id) Store.setActiveUser(null);
    await window.maatwerk.logout();
  });
}

/** Ends the session and shows the start screen (the menu's Uitloggen, a deactivated self). */
export function logOut(): void {
  endSession();
  navigateTo('startup');
}

function openUserMenu(): void {
  const user = Store.getActiveUser();
  if (!user) return;
  const role = Store.getActiveRole();
  const api = window.maatwerk;
  const btn = badgeButton();
  const onUserChanged = (saved: User) => Store.cacheUser(saved);
  const gast = Store.isGast();
  toggleUserMenu({
    anchor: btn,
    user,
    name: fullName(user),
    subtitle: menuSubtitle(user, role),
    square: squareAvatar(user, role),
    look: currentLook(),
    // Applied at once; saved in the teacher's own file (F-18, decision 3).
    onLook: (look) => {
      applyLook(look);
      // A failed save is said, not left as an unhandled rejection (review 50 n6).
      Store.savePreferences({ theme: look.theme, accent: look.accent }).catch(lookNotSaved);
    },
    compact: isCompact(),
    onCompact: (on) => {
      applyCompact(on);
      Store.savePreferences({ compact: on }).catch(lookNotSaved);
    },
    onChangePin: () => void changePinFlow(api, onUserChanged),
    onWatIsNieuw: showRecentChanges,
    onChangePhoto: () =>
      // `saveOwnPhoto` cached the saved record already (review 26-28 n4).
      void openFotoWijzigen(user, api, (saved) => drawAvatar(btn, saved, role)),
    onRenewCodes: user.isAdmin ? () => void renewCodesFlow(user, api, onUserChanged) : undefined,
    onLogout: async () => {
      // The unsaved-work registry, as the window close (review 1.0 M8): Instellingen asks, the
      // editor (also from the menu over it, 086) and the queued saves flush, and what is still
      // not saved asks once.
      if (!(await confirmLogout())) return;
      logOut();
    },
    gast,
    // Step 32c (board 62): the school switch decides whether the item opens or explains.
    ai: gast
      ? undefined
      : {
          // The core answers (step 55a.3: a teacher does not read `instellingen.json`). A failed
          // answer counts as off, as the core does for an unreadable file (decision 227, review
          // 1.0 m28); the item shows why.
          off: api.ai.schoolAllows().then(
            (on) => (on ? null : 'Uitgeschakeld door je school'),
            (e: unknown) => userMessage(e),
          ),
          onOpen: () =>
            void openAiSettings({ ai: api.ai, gebruiker: user.id }).catch((e: unknown) =>
              toast(userMessage(e), 'error'),
            ),
        },
    readPhoto,
  });
}

/** The About button and the avatar (F-17: it opens the user menu). */
export function wireUserBadge(): void {
  document.getElementById('btn-about')?.addEventListener('click', showAbout);
  badgeButton().addEventListener('click', openUserMenu);
  wireBerichtenButton();
}
