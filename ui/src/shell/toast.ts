// SPDX-License-Identifier: AGPL-3.0-or-later

// Notifications in the corner (split from app.js in step 44b): a toast fades after a few
// seconds; a persistent error stays until it is dismissed and is shown once per message.

import { esc } from '../utils/html';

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
  container().appendChild(el);
  setTimeout(() => el.classList.add('show'), 10);
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), FADE_MS);
  }, SHOW_MS);
}

export function persistentError(message: string): void {
  const host = container();
  for (const existing of host.querySelectorAll<HTMLElement>('.toast-persistent')) {
    if (existing.dataset.msg === message) return;
  }
  const el = document.createElement('div');
  el.className = 'toast toast-error toast-persistent show';
  el.dataset.msg = message;
  el.innerHTML = `<span>${esc(message)}</span><button class="toast-dismiss">✕</button>`;
  el.querySelector('.toast-dismiss')?.addEventListener('click', () => el.remove());
  host.appendChild(el);
}

/** `toast` as a parameter (modules that take it injected, for their tests). */
export type Toast = (message: string, type?: ToastType) => void;
