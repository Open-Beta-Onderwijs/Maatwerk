// SPDX-License-Identifier: AGPL-3.0-or-later

// Notifications in the corner (split from app.js in step 44b): a toast fades after a few
// seconds; a persistent error stays until it is dismissed and is shown once per message. Where they
// stand: toast-place.ts.

import { esc } from '../utils/html';
import { keepToastsClear } from './toast-place';

export type ToastType = 'info' | 'success' | 'error';

const SHOW_MS = 3500;
const FADE_MS = 300;

function container(): HTMLElement {
  let el = document.getElementById('toast-container');
  if (!el) {
    el = document.createElement('div');
    el.id = 'toast-container';
    document.body.appendChild(el);
  }
  return el;
}

export function toast(message: string, type: ToastType = 'info'): void {
  const el = document.createElement('div');
  el.className = `toast toast-${type}`;
  el.textContent = message;
  const host = container();
  host.appendChild(el);
  keepToastsClear(host);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), FADE_MS);
  }, SHOW_MS);
}

/**
 * A red toast that stays until dismissed. `key` names what it is about (an invalid score's cell,
 * decision 181): `closePersistent(key)` closes it once that is fixed; a new one with the same key
 * replaces the old.
 */
export function persistentError(message: string, key?: string): void {
  const host = container();
  if (key) closePersistent(key);
  for (const existing of host.querySelectorAll<HTMLElement>('.toast-persistent')) {
    if (existing.dataset.msg === message) return;
  }
  const el = document.createElement('div');
  el.className = 'toast toast-error toast-persistent show';
  el.dataset.msg = message;
  if (key) el.dataset.key = key;
  el.innerHTML = `<span>${esc(message)}</span><button class="toast-dismiss">✕</button>`;
  el.querySelector('.toast-dismiss')?.addEventListener('click', () => el.remove());
  host.appendChild(el);
  keepToastsClear(host);
}

/** Closes the persistent toast named `key`, if there is one. */
export function closePersistent(key: string): void {
  for (const el of container().querySelectorAll<HTMLElement>('.toast-persistent'))
    if (el.dataset.key === key) el.remove();
}

/**
 * Closes every persistent toast (a logout, review 1.0 m9): a score save error names a student of
 * the previous session.
 */
export function clearPersistent(): void {
  for (const el of container().querySelectorAll('.toast-persistent')) el.remove();
}

/** `toast` as a parameter (modules that take it injected, for their tests). */
export type Toast = (message: string, type?: ToastType) => void;
