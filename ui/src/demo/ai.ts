// SPDX-License-Identifier: AGPL-3.0-or-later

// The AI assistant in the demo (decision 26): visible, with canned answers instead of a real
// CLI. A turn streams a few believable steps; "Nieuwe opgave" and a free message propose an
// opgave, the other starters answer without changes. One opdracht has a finished conversation.

import type { AiEvent, AiMessage, AiSendRequest, ProviderKey, Starter } from '../bridge/ai-api';
import type { MockTurn } from '../bridge/mock/mock-ai';

/** Under every canned answer: what the visitor sees is an example. */
export const DEMO_AI_NOTE =
  '_Demo: dit is een vast voorbeeldantwoord. In Maatwerk zelf werkt de assistent met een ' +
  'AI-programma op je eigen computer, zoals Claude Code._';

/** The opgave the demo proposes, inside `render_opgaven` (before its closing `]`). */
export const DEMO_OPGAVE = [
  '  #opgave(titel: "Terugblik")[',
  '    #vraag(punten: 1, antwoord: [Eigen antwoord; bespreek het met je docent.])[Welke fout maakte je het vaakst in deze opdracht? Geef een voorbeeld uit je eigen werk.]',
  '    #vraag(punten: 1, antwoord: [Eigen antwoord.])[Schrijf in één zin op hoe je die fout de volgende keer voorkomt.]',
  '  ]',
  '',
].join('\n');

const steps = (...s: AiEvent[]): AiEvent[] => [
  { kind: 'session', id: 'demo-session' },
  { kind: 'step', step: 'thinking', title: 'Nadenken', detail: null },
  ...s,
];

const READ: AiEvent[] = [
  { kind: 'step', step: 'read', title: 'Lezen: opdrachtinstructies', detail: null },
  { kind: 'step', step: 'read', title: 'Lezen: opdracht.typ', detail: null },
];

const CHECK: AiEvent[] = [
  { kind: 'step', step: 'check', title: 'Opdracht controleren', detail: null },
  { kind: 'stepOutput', text: 'Geen fouten of waarschuwingen.', error: false },
];

const answer = (text: string) => `${text}\n\n${DEMO_AI_NOTE}`;

const NO_CHANGES: Partial<Record<Starter, string>> = {
  fixErrors:
    'Ik heb de opdracht gecontroleerd: er zijn geen fouten of waarschuwingen. De opdracht ' +
    'compileert en elke vraag heeft punten en een antwoord.',
  completeAnswers:
    'Alle vragen hebben al een antwoord. Ik heb niets veranderd; wil je dat ik de ' +
    'antwoorden uitgebreider maak, met de tussenstappen erbij?',
  rewrite:
    'Een paar voorstellen voor de uitleg:\n\n' +
    '- Begin met één uitgewerkt voorbeeld en geef de regel daarna.\n' +
    '- Zet de veelgemaakte fout in een eigen blok, met een fout en een goed antwoord naast ' +
    'elkaar.\n' +
    '- Houd de zinnen kort: leerlingen die deze opdracht krijgen, lezen vaak snel.\n\n' +
    'Zal ik dit zo in de opdracht zetten?',
};

/** The canned turn for a message (MockAi.script). */
export function demoTurn(request: AiSendRequest): MockTurn {
  const text = request.starter ? NO_CHANGES[request.starter] : undefined;
  if (text) {
    return {
      events: [...steps(...READ, ...CHECK), { kind: 'text', text }],
      append: '',
      answer: answer(text),
    };
  }
  const done =
    'Ik heb aan het eind een opgave **Terugblik** toegevoegd: twee korte vragen waarin de ' +
    'leerling terugkijkt op de eigen fouten. Bekijk het voorstel en neem over wat je wilt.';
  return {
    events: [
      ...steps(
        ...READ,
        { kind: 'step', step: 'edit', title: 'Bestand bewerken: opdracht.typ', detail: null },
        ...CHECK,
      ),
      { kind: 'text', text: done },
    ],
    append: DEMO_OPGAVE,
    at: 'beforeLastLine',
    answer: answer(done),
  };
}

/** The finished conversation on the opdracht "Haakjes wegwerken": a question, no changes. */
export function demoConversation(): { provider: ProviderKey; messages: AiMessage[] } {
  const text =
    'Bij haakjes wegwerken zie ik in toetsen vooral deze fouten:\n\n' +
    '1. **Alleen de eerste term vermenigvuldigen:** `3(x + 4) = 3x + 4`.\n' +
    '2. **Het minteken vergeten:** `-(x - 3) = -x - 3` in plaats van `-x + 3`.\n' +
    '3. **Bij dubbele haakjes een term overslaan:** `(x + 3)(x + 4) = x² + 12`.\n\n' +
    'De uitleg noemt de eerste twee al. Voor de derde kun je een voorbeeld toevoegen met de ' +
    'vier pijltjes (elke term keer elke term). Zal ik dat doen?';
  return {
    provider: 'claude',
    messages: [
      {
        fromTeacher: true,
        text: 'Welke fouten maken leerlingen vaak bij haakjes wegwerken? Ik wil de uitleg daarop afstemmen.',
        at: '2026-12-14T15:42:00Z',
      },
      {
        fromTeacher: false,
        text: answer(text),
        at: '2026-12-14T15:42:38Z',
        run: {
          end: 'finished',
          elapsedMs: 38_000,
          steps: [
            { step: 'read', title: 'Lezen: opdracht.typ', error: false },
            { step: 'read', title: 'Lezen: opdrachtinstructies', error: false },
          ],
          lines: [],
          authFailed: false,
          fixRounds: 0,
          proposal: false,
          applied: false,
        },
      },
    ],
  };
}
