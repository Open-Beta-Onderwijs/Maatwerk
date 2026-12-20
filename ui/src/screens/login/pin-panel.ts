// SPDX-License-Identifier: AGPL-3.0-or-later

// The PIN block next to the chosen avatar on the login screen (V-04, design
// spec 4.2 steps 3-4, board 5): the PIN, or two fields at the first login,
// "← Andere gebruiker" and "Inloggen". After a temporary PIN an admin set
// (M2.1, `mustChange`) the same two fields ask for the user's own PIN. The PIN rules and their messages are
// unchanged (Step 7b; checked in Rust, maatwerk-core::auth). The admin's
// "Pincode vergeten?" and the recovery codes stay dialogs (screens/pin.ts).

import { esc } from '../../utils/html';
import { toast } from '../../shell/toast';
import type { PinCheck } from '../../bridge/api';
import { setBusy } from '../../components/button';
import { fullUserName, newPinProblem } from '../../domain/accounts';
import { backendRole, roleLabel, type LoginRole, type LoginUser } from '../../domain/login';
import { errorMessage, holdOff, recoverDialog, showRecoveryCodes, type PinApi } from '../pin';
import { backendLogoutDone } from '../scores/session';
import { errorCode } from '../../bridge/errors';

const PIN_SET_ELSEWHERE = 'Er is intussen al een pincode ingesteld. Log in met die pincode.';

export interface PinPanelOptions {
  user: LoginUser;
  role: LoginRole;
  /** The vak key: a bestuur login is for this vak (step 35). */
  vak: string;
  vakName: string;
  api: PinApi;
  /** "← Andere gebruiker" or Escape. */
  onBack: () => void;
  /** Starts the session with the user record (fresh from the backend when it changed). */
  onLoggedIn: (user: LoginUser) => Promise<void>;
}

const BACK_ICON = `<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
  stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
  <path d="M19 12H5M11 6l-6 6 6 6"/></svg>`;

function pinField(id: string, label: string, autocomplete: string): string {
  return `
    <label class="login-pin-label" for="${id}">${label}</label>
    <input id="${id}" class="pin-input login-pin-input" type="password" inputmode="numeric"
           maxlength="8" autocomplete="${autocomplete}" />`;
}

/** What the block asks: the PIN, a first PIN, or the user's own PIN after a temporary one. */
type Mode = 'pin' | 'first' | 'temporary';

const NEW_PIN_FIELDS = `
      <div class="login-pin-field">${pinField('pin-new', 'Nieuwe pincode', 'new-password')}</div>
      <div class="login-pin-field">${pinField('pin-repeat', 'Herhaal pincode', 'new-password')}</div>`;

function fieldsHtml(mode: Mode, isAdmin: boolean): string {
  if (mode === 'first') {
    return `
      <p class="login-pin-intro">Je logt voor het eerst in. Kies een pincode van 5 tot 8 cijfers.</p>
      ${NEW_PIN_FIELDS}`;
  }
  if (mode === 'temporary') {
    return `
      <p class="login-pin-intro">Dit was een tijdelijke pincode. Kies een eigen pincode van 5 tot 8 cijfers.</p>
      ${NEW_PIN_FIELDS}`;
  }
  const help = isAdmin
    ? `<button type="button" class="btn btn--text login-pin-forgot" id="pin-forgot">Pincode vergeten?</button>`
    : `<p class="login-pin-hint">Pincode vergeten? Vraag de beheerder om je pincode te resetten.</p>`;
  return `
    <div class="login-pin-field">${pinField('pin-input', 'Pincode', 'current-password')}</div>
    ${help}`;
}

/** The listeners of the panel mounted on each form, removed by the next mount (review 1.0 B1). */
const mounted = new WeakMap<HTMLFormElement, AbortController>();

/**
 * Fills `form` with the PIN block and wires it. Returns `focus`, called once
 * the block is in place (after the avatar's flight), and `dispose`, which
 * removes the listeners on `form` (the form stays for the next pick). A new
 * mount on the same form disposes the previous one first.
 */
export function mountPinPanel(
  form: HTMLFormElement,
  opts: PinPanelOptions,
): { focus: () => void; dispose: () => void } {
  mounted.get(form)?.abort();
  const listeners = new AbortController();
  mounted.set(form, listeners);
  const { signal } = listeners;
  const dispose = () => {
    listeners.abort();
    if (mounted.get(form) === listeners) mounted.delete(form);
  };
  const { user, api } = opts;
  const role = backendRole(opts.role, opts.vak);
  let hasPin = user.hasPin === true;
  /** The temporary PIN the user typed, once the backend said `mustChange` (M2.1). */
  let temporary: string | null = null;
  const mode = (): Mode => (!hasPin ? 'first' : temporary !== null ? 'temporary' : 'pin');

  form.noValidate = true;
  form.innerHTML = `
    <div class="login-pin-head">
      <h2 class="login-pin-name">${esc(fullUserName(user))}</h2>
      <span class="login-pin-role">${esc(roleLabel(opts.role))} · ${esc(opts.vakName)}</span>
    </div>
    <div class="login-pin-fields"></div>
    <div class="login-pin-actions">
      <button type="button" class="btn btn--text login-back" data-action="back">${BACK_ICON}Andere gebruiker</button>
      <button type="submit" class="btn btn--primary" id="pin-ok"></button>
    </div>
    <p class="pin-error" role="alert"></p>`;

  const fields = form.querySelector('.login-pin-fields') as HTMLElement;
  const ok = form.querySelector('#pin-ok') as HTMLButtonElement;
  const box = form.querySelector('.pin-error') as HTMLElement;
  const input = (id: string) => form.querySelector(`#${id}`) as HTMLInputElement | null;
  const val = (id: string) => input(id)?.value.trim() ?? '';

  /** The button follows the fields (also after `setBusy` put back the label of the click). */
  function setLabel(): void {
    if (ok.getAttribute('aria-busy') === 'true') return;
    ok.textContent = mode() === 'pin' ? 'Inloggen' : 'Pincode opslaan en inloggen';
  }

  function focus(): void {
    (input('pin-new') ?? input('pin-input'))?.focus({ preventScroll: true });
  }

  function showFields(): void {
    fields.innerHTML = fieldsHtml(mode(), Boolean(user.isAdmin));
    setLabel();
    form.querySelector('#pin-forgot')?.addEventListener('click', () => void forgot());
  }

  async function forgot(): Promise<void> {
    const check = await recoverDialog(user, api);
    if (!check) {
      focus();
      return;
    }
    toast('Nieuwe pincode ingesteld.', 'success');
    await finish((check.user ?? user) as LoginUser);
  }

  async function finish(fresh: LoginUser): Promise<void> {
    setBusy(ok, true);
    await opts.onLoggedIn(fresh);
  }

  async function firstPin(): Promise<void> {
    const pin = val('pin-new');
    const problem = newPinProblem(pin, val('pin-repeat'));
    if (problem) {
      box.textContent = problem;
      return;
    }
    let check: PinCheck;
    try {
      check = await api.setFirstPin(user.id, pin, role);
    } catch (e) {
      // Set on another PC meanwhile (core: `conflict`): log in with that PIN instead (m52).
      if (errorCode(e) === 'conflict') {
        hasPin = true;
        showFields();
        focus();
        throw new Error(PIN_SET_ELSEWHERE, { cause: e });
      }
      throw e;
    }
    const fresh = (check.user ?? user) as LoginUser;
    if (check.recoveryCodes) await showRecoveryCodes(fresh, check.recoveryCodes, api);
    await finish(fresh);
  }

  async function knownPin(): Promise<void> {
    const pin = input('pin-input')!;
    const check = await api.verifyPin(user.id, pin.value.trim(), role);
    if (check.outcome === 'ok') {
      await finish(user);
      return;
    }
    if (check.outcome === 'noPin') {
      // Reset by the admin meanwhile.
      hasPin = false;
      showFields();
      focus();
      return;
    }
    if (check.outcome === 'mustChange') {
      temporary = pin.value.trim();
      showFields();
      focus();
      return;
    }
    pin.value = '';
    pin.focus();
    holdOff(ok, box, check, 'pincode');
  }

  /** M2.1: the user's own PIN replaces the temporary one; an admin then gets recovery codes. */
  async function ownPin(): Promise<void> {
    const pin = val('pin-new');
    const problem = newPinProblem(pin, val('pin-repeat'));
    if (problem) {
      box.textContent = problem;
      return;
    }
    const check = await api.changeTemporaryPin(user.id, temporary!, pin, role);
    if (check.outcome !== 'ok') {
      // The temporary PIN changed meanwhile (another reset): type the PIN again.
      temporary = null;
      showFields();
      focus();
      holdOff(ok, box, check, 'pincode');
      return;
    }
    const fresh = (check.user ?? user) as LoginUser;
    if (check.recoveryCodes) await showRecoveryCodes(fresh, check.recoveryCodes, api);
    await finish(fresh);
  }

  async function submit(): Promise<void> {
    if (ok.disabled) return;
    box.textContent = '';
    setBusy(ok, true);
    try {
      // The previous user's logout waits for their score saves; it must not end this login.
      await backendLogoutDone();
      const step = { pin: knownPin, first: firstPin, temporary: ownPin }[mode()];
      await step();
    } catch (e) {
      box.textContent = errorMessage(e);
    } finally {
      if (ok.isConnected) {
        setBusy(ok, false);
        setLabel();
        // holdOff keeps it disabled while the wait runs.
        if (ok.dataset.holding) ok.disabled = true;
      }
    }
  }

  form.addEventListener(
    'submit',
    (e) => {
      e.preventDefault();
      void submit();
    },
    { signal },
  );
  // Not while a PIN is checked or the session starts (review 26-28 m1).
  const back = () => {
    if (ok.getAttribute('aria-busy') !== 'true') opts.onBack();
  };
  form.addEventListener(
    'keydown',
    (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        back();
      }
    },
    { signal },
  );
  form.querySelector('[data-action="back"]')!.addEventListener('click', back);
  showFields();
  return { focus, dispose };
}
