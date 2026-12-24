// SPDX-License-Identifier: AGPL-3.0-or-later

// The public demo (M1.1b, decisions 25-27): the mock build with the `demo` fixture, a banner, a
// role picker instead of PINs (screens/login/login.ts) and canned AI answers. Reached only
// behind `__MAATWERK_DEMO__`; the build guard (ui/vite/demo-guard.ts) keeps it out of the app.

import type { MockApi } from '../bridge/mock/mock-api';
import { demoConversation, demoTurn } from './ai';
import { mountDemoBanner } from './banner';
import { installDownloads } from './downloads';
import { installRenders } from './renders';
import { startWithHavo } from './start-filters';

/** The opdracht that has a finished AI conversation. */
const SEEDED_OPDRACHT = 'Haakjes wegwerken';

/** The opdracht id named `naam`, from the mock's files. */
function opdrachtIdNamed(mock: MockApi, naam: string): string | null {
  for (const { path, text } of mock.peekFiles('opdrachten/')) {
    if (!path.endsWith('/opdracht.json')) continue;
    try {
      if ((JSON.parse(text) as { naam?: unknown }).naam === naam) return path.split('/')[1]!;
    } catch {
      // not this one
    }
  }
  return null;
}

export function installDemo(mock: MockApi): void {
  mock.ai.script = demoTurn;
  // Slow enough to see the steps stream in.
  mock.ai.stepDelayMs = 450;
  // No path of a computer (decision 26): the folder as a teacher would recognise it.
  mock.ai.syllabus = {
    folder: 'Gedeelde map › syllabus',
    files: [
      'Syllabus wiskunde A vwo 2026.pdf',
      'Syllabus wiskunde B vwo 2026.pdf',
      'Syllabus wiskunde A havo 2026.pdf',
    ],
  };
  const id = opdrachtIdNamed(mock, SEEDED_OPDRACHT);
  if (id) mock.ai.seeded.set(id, demoConversation());
  startWithHavo(mock);
  installRenders(mock);
  installDownloads(mock);
  mountDemoBanner();
}
