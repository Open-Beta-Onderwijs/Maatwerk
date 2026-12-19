// SPDX-License-Identifier: AGPL-3.0-or-later

// The demo's login screen (decision 25): the wordmark and three role cards (docent,
// sectievoorzitter, beheer). A click logs in without a PIN; logging out comes back here.

import { userMessage } from '../bridge/errors';
import { avatarHtml, loadAvatarPhotos, readPhoto } from '../components/avatar';
import { backendRole, loginInitials, type LoginUser } from '../domain/login';
import { showAbout } from '../screens/about';
import { enterApp } from '../screens/login/login';
import { backendLogoutDone, scoreSavesDone } from '../screens/scores/session';
import { toast } from '../shell/toast';
import { Store } from '../store';
import { esc } from '../utils/html';
import { DEMO_VAK, demoAccounts, type DemoAccount } from './accounts';
import './demo.css';

/** The mock backend's PIN-less login (`MockApi.loginWithoutPin`). */
interface DemoBackend {
  loginWithoutPin(userId: string, role: string): Promise<void>;
}

const asset = (name: string) => new URL(`../assets/brand/${name}`, import.meta.url).href;

function cardHtml(a: DemoAccount, i: number): string {
  const name = [a.user.voornaam, a.user.tussenvoegsel, a.user.achternaam].filter(Boolean).join(' ');
  return `
    <button type="button" class="demo-role" data-index="${i}" data-role="${a.role}">
      ${avatarHtml(a.user, { size: 80, square: a.role !== 'docent', initials: loginInitials(a.user, a.role) })}
      <span class="demo-role-title">${esc(a.title)}</span>
      <span class="demo-role-name">${esc(name)}</span>
      <span class="demo-role-text">${esc(a.text)}</span>
    </button>`;
}

export async function renderRolePicker(container: HTMLElement): Promise<void> {
  const [users] = await Promise.all([Store.loadUsers(), Store.loadSchool()]);
  const accounts = demoAccounts(
    users as LoginUser[],
    Store.voorzitterOf(DEMO_VAK) as string | null,
    Store.secretarisOf(DEMO_VAK) as string | null,
  );
  container.innerHTML = `
    <div class="demo-picker">
      <div class="demo-picker-mark">
        <img class="demo-picker-wordmark theme-light-only" src="${asset('maatwerk-wordmark.svg')}" alt="Maatwerk" />
        <img class="demo-picker-wordmark theme-dark-only" src="${asset('maatwerk-wordmark-dark.svg')}" alt="Maatwerk" />
        <h1 class="demo-picker-title">Probeer Maatwerk</h1>
        <p class="demo-picker-hint">Kies een rol. Je hebt geen pincode nodig.</p>
      </div>
      <div class="demo-roles" role="group" aria-label="Rol">${accounts.map(cardHtml).join('')}</div>
      <button type="button" class="demo-picker-about" data-action="about">Over Maatwerk</button>
    </div>`;
  void loadAvatarPhotos(container, readPhoto);
  container.querySelector('[data-action="about"]')!.addEventListener('click', () => showAbout());

  let busy = false;
  container.querySelectorAll<HTMLButtonElement>('.demo-role').forEach((b) => {
    b.addEventListener('click', () => {
      const a = accounts[Number(b.dataset.index)];
      if (busy || !a) return;
      busy = true;
      void (async () => {
        try {
          await scoreSavesDone();
          // The previous user's logout waits for their saves; it must not end this login.
          await backendLogoutDone();
          const backend = window.maatwerk as unknown as DemoBackend;
          await backend.loginWithoutPin(a.user.id, backendRole(a.role, DEMO_VAK));
          await enterApp(container, a.user, a.role, DEMO_VAK);
        } catch (e) {
          toast(userMessage(e), 'error');
        } finally {
          busy = false;
        }
      })();
    });
  });
  container.querySelector<HTMLButtonElement>('.demo-role')?.focus({ preventScroll: true });
}
