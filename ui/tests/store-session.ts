// SPDX-License-Identifier: AGPL-3.0-or-later

// Runs the Store (src/store/) on a MockApi, like the reference harness
// ran the reference Store on a real folder (the harness, removed at 1.0).
// Used to check the Store against the goldens whose `data` case holds the
// scenario's data folder.

import { vi } from 'vitest';
import { MockApi, type MockSeed } from '../src/bridge/mock/mock-api';

/**
 * The Store as the golden tests drive it: loosely typed on purpose, since the cases feed it
 * golden inputs (numbers for ids and the like) and check that removed methods stay absent.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type LegacyStore = Record<string, (...args: any[]) => any>;

export interface StoreSession {
  Store: LegacyStore;
  api: MockApi;
}

/** files: relPath -> file content (current format), as stored in a golden `data` case. */
export async function openStore({
  files,
  subject = 'nat',
  user = 'gebr-1756713600001',
  bestuur = false,
}: {
  files: Record<string, string>;
  subject?: string | null;
  user?: string;
  /** Logs in as sectievoorzitter of `subject`: may write the scores of every student. */
  bestuur?: boolean;
}): Promise<StoreSession> {
  const seed: MockSeed = {
    files: Object.fromEntries(Object.entries(files).map(([rel, text]) => [rel, { text }])),
    dirs: [],
  };
  const admin = user === 'admin';
  const userFile = `gebruikers/${user}.json`;
  // The school's own user when the case has none: the login needs one.
  seed.files[userFile] ??= {
    text: JSON.stringify({ id: user, isAdmin: admin, vakken: subject ? [subject] : [] }),
  };
  if (bestuur && subject)
    seed.files['school.json'] ??= {
      text: JSON.stringify({ secties: { [subject]: { voorzitter: user } } }),
    };
  const api = new MockApi(seed);
  const teacher = subject ? `${bestuur ? 'bestuur' : 'docent'}:${subject}` : 'docent';
  await api.setFirstPin(user, '12345', admin ? 'beheer' : teacher);
  const g = globalThis as unknown as { window?: { maatwerk?: MockApi } };
  g.window ??= {};
  g.window.maatwerk = api;
  vi.resetModules(); // a fresh Store (module state) per session
  const { Store } = (await import('../src/store')) as unknown as { Store: LegacyStore };
  await Store.preload!();
  Store.setActiveUser!(
    user === 'admin' ? { id: 'admin', isAdmin: true } : { id: user, isAdmin: false },
  );
  if (subject !== undefined) await Store.initSubject!(subject);
  return { Store, api };
}
