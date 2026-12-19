// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { AiSendRequest, Starter } from '../bridge/ai-api';
import { MockAi } from '../bridge/mock/mock-ai';
import { DEMO_AI_NOTE, DEMO_OPGAVE, demoConversation, demoTurn } from './ai';

const TYP = '#let render_opgaven() = [\n  #opgave(titel: "A")[]\n]\n';

const request = (starter?: Starter): AiSendRequest => ({
  message: 'Help',
  context: { guide: true, diagnostics: false, pdf: false, images: false },
  attachments: [],
  buffers: { 'opdracht.typ': TYP },
  ...(starter ? { starter } : {}),
});

describe('the demo AI (M1.1b)', () => {
  it('a free message proposes the Terugblik opgave inside render_opgaven', async () => {
    const ai = new MockAi();
    ai.script = demoTurn;
    const result = await ai.send('gebr-1', 'opd-1', 'claude', request(), () => {});
    expect(result.outcome).toBe('proposal');
    expect(result.answer).toContain(DEMO_AI_NOTE);
    expect(result.proposal!.files[0]!.proposed).toBe(
      '#let render_opgaven() = [\n  #opgave(titel: "A")[]\n' + DEMO_OPGAVE + ']\n',
    );
    // The run summary counts the streamed steps.
    const conv = await ai.conversation('gebr-1', 'opd-1', 'claude');
    expect(conv.messages.at(-1)!.run!.steps.length).toBeGreaterThan(0);
  });

  it.each(['fixErrors', 'completeAnswers', 'rewrite'] as Starter[])(
    '%s answers without changes',
    async (starter) => {
      const ai = new MockAi();
      ai.script = demoTurn;
      const result = await ai.send('gebr-1', 'opd-1', 'claude', request(starter), () => {});
      expect(result.outcome).toBe('noChanges');
      expect(result.proposal).toBeNull();
      expect(result.answer).toContain(DEMO_AI_NOTE);
    },
  );

  it('the seeded conversation is a question and an answer without a proposal', () => {
    const { messages } = demoConversation();
    expect(messages.map((m) => m.fromTeacher)).toEqual([true, false]);
    expect(messages[1]!.run!.proposal).toBe(false);
  });
});
