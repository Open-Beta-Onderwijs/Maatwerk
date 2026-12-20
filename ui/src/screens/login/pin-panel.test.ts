// SPDX-License-Identifier: AGPL-3.0-or-later
// @vitest-environment jsdom

// The PIN panel on the one login form (review 1.0 B1): a later pick must not leave the earlier
// user's listeners on the form.

import { describe, expect, it, vi } from 'vitest';

vi.mock('../scores/session', () => ({ backendLogoutDone: () => Promise.resolve() }));

import { mountPinPanel } from './pin-panel';
import type { PinApi } from '../pin';
import type { LoginUser } from '../../domain/login';
import { backendError } from '../../bridge/errors';

const user = (id: string, voornaam: string): LoginUser =>
  ({ id, voornaam, achternaam: 'Test', hasPin: false }) as LoginUser;

function mount(form: HTMLFormElement, u: LoginUser, api: PinApi, onBack = () => {}) {
  return mountPinPanel(form, {
    user: u,
    role: 'docent',
    vak: 'nat',
    vakName: 'Natuurkunde',
    api,
    onBack,
    onLoggedIn: () => Promise.resolve(),
  });
}

describe('mountPinPanel', () => {
  it('a submit after another pick runs only for the last user', async () => {
    const setFirstPin = vi.fn(() =>
      Promise.resolve({ outcome: 'ok', retryAfterMs: 0, user: null, recoveryCodes: null }),
    );
    const api = { setFirstPin } as unknown as PinApi;
    const form = document.createElement('form');
    document.body.append(form);
    const backs: string[] = [];

    const a = mount(form, user('a', 'Anna'), api, () => backs.push('a'));
    a.dispose();
    form.replaceChildren();
    mount(form, user('b', 'Bram'), api, () => backs.push('b'));

    (form.querySelector('#pin-new') as HTMLInputElement).value = '54321';
    (form.querySelector('#pin-repeat') as HTMLInputElement).value = '54321';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(setFirstPin).toHaveBeenCalled());
    await new Promise((r) => setTimeout(r, 0));
    expect(setFirstPin.mock.calls).toEqual([['b', '54321', 'docent:nat']]);

    form.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(backs).toEqual(['b']);
    form.remove();
  });

  it('a PIN set on another PC meanwhile (code conflict) asks for that PIN (review 1.0 m52)', async () => {
    const setFirstPin = vi.fn(() =>
      Promise.reject(backendError('conflict', 'conflict on gebruikers/a.json')),
    );
    const api = { setFirstPin } as unknown as PinApi;
    const form = document.createElement('form');
    document.body.append(form);
    mount(form, user('a', 'Anna'), api);

    (form.querySelector('#pin-new') as HTMLInputElement).value = '54321';
    (form.querySelector('#pin-repeat') as HTMLInputElement).value = '54321';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(form.querySelector('#pin-input')).not.toBeNull());
    expect(form.querySelector('#pin-new')).toBeNull();
    await vi.waitFor(() => expect(form.textContent).toContain('Log in met die pincode.'));
    expect(form.textContent).not.toContain('conflict on');
    form.remove();
  });

  it('a temporary PIN asks for an own PIN, then logs in with it (M2.1)', async () => {
    const result = (outcome: string) => ({
      outcome,
      retryAfterMs: 0,
      user: null,
      recoveryCodes: null,
    });
    const verifyPin = vi.fn(() => Promise.resolve(result('mustChange')));
    const changeTemporaryPin = vi.fn(() => Promise.resolve(result('ok')));
    const api = { verifyPin, changeTemporaryPin } as unknown as PinApi;
    const form = document.createElement('form');
    document.body.append(form);
    const loggedIn = vi.fn(() => Promise.resolve());
    mountPinPanel(form, {
      user: { ...user('a', 'Anna'), hasPin: true },
      role: 'docent',
      vak: 'nat',
      vakName: 'Natuurkunde',
      api,
      onBack: () => {},
      onLoggedIn: loggedIn,
    });

    (form.querySelector('#pin-input') as HTMLInputElement).value = '24680';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(form.querySelector('#pin-new')).not.toBeNull());
    expect(form.textContent).toContain('Dit was een tijdelijke pincode.');
    // The label follows the fields, also after the busy state of the submit ends.
    await vi.waitFor(() =>
      expect(form.querySelector('#pin-ok')?.textContent).toBe('Pincode opslaan en inloggen'),
    );
    expect(loggedIn).not.toHaveBeenCalled();

    (form.querySelector('#pin-new') as HTMLInputElement).value = '13579';
    (form.querySelector('#pin-repeat') as HTMLInputElement).value = '13579';
    form.dispatchEvent(new Event('submit', { cancelable: true }));
    await vi.waitFor(() => expect(loggedIn).toHaveBeenCalled());
    expect(changeTemporaryPin.mock.calls).toEqual([['a', '24680', '13579', 'docent:nat']]);
    form.remove();
  });

  it('a new mount on the same form drops the previous listeners by itself', () => {
    const form = document.createElement('form');
    const backs: string[] = [];
    const api = {} as PinApi;
    mount(form, user('a', 'Anna'), api, () => backs.push('a'));
    mount(form, user('b', 'Bram'), api, () => backs.push('b'));
    form.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
    expect(backs).toEqual(['b']);
  });
});
