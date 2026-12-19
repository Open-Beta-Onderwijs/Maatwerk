// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { AiEvent, AiSendRequest } from '../ai-api';
import { MOCK_AI_LINES, MockAi } from './mock-ai';

const request = (text: string): AiSendRequest => ({
  message: 'Voeg iets toe',
  context: { guide: true, diagnostics: false, pdf: false, images: false },
  attachments: [],
  buffers: { 'opdracht.typ': text },
});

describe('MockAi', () => {
  // Decision 227 (review 1.0 m28): an unreadable instellingen.json fails closed, as the core.
  it('fails closed when the school settings cannot be read', async () => {
    const ai = new MockAi(() => '{kapot');
    await expect(ai.schoolAllows()).rejects.toMatchObject({
      code: 'invalid_argument',
      message: 'De AI-instellingen van de school konden niet gelezen worden.',
    });
    expect((await ai.detect('gebr-1', false)).school).toBe(false);
    await expect(ai.send('gebr-1', 'opd-1', 'claude', request(''), () => {})).rejects.toThrow(
      'konden niet gelezen worden',
    );
  });

  it('is on when the school settings are missing', async () => {
    expect(await new MockAi(() => null).schoolAllows()).toBe(true);
  });

  it('detects the installed CLIs', async () => {
    const ai = new MockAi();
    const d = await ai.detect('gebr-1', false);
    expect(d.providers).toHaveLength(6);
    expect(d.providers.filter((p) => p.found).map((p) => p.key)).toEqual(['claude']);
  });

  it('streams a turn, proposes and applies with one hunk', async () => {
    const ai = new MockAi();
    const events: AiEvent[] = [];
    const r = await ai.send('gebr-1', 'opd-1', 'claude', request('a\n'), (e) => events.push(e));
    expect(r.outcome).toBe('proposal');
    expect(events[0]).toEqual({ kind: 'session', id: 'mock-session' });
    const view = await ai.proposal('gebr-1', 'opd-1', 'claude', { 'opdracht.typ': 'x\na\n' });
    expect(view.statuses['opdracht.typ']).toEqual([{ kind: 'clean', at: 2 }]);
    const applied = await ai.apply(
      'gebr-1',
      'opd-1',
      'claude',
      { 'opdracht.typ': 'x\na\n' },
      {
        'opdracht.typ': [0],
      },
    );
    expect(applied.files['opdracht.typ']?.text).toBe(`x\na\n${MOCK_AI_LINES}`);
    const conv = await ai.conversation('gebr-1', 'opd-1', 'claude');
    expect(conv.messages.map((m) => m.fromTeacher)).toEqual([true, false]);
    expect(conv.messages[1]?.run?.applied).toBe(true);
    expect((await ai.conversations('gebr-1', 'opd-1')).open).toEqual(['claude']);
  });

  it('stops a slow turn and refuses a second run', async () => {
    const ai = new MockAi();
    ai.stepDelayMs = 20;
    const turn = ai.send('gebr-1', 'opd-1', 'claude', request(''), () => {});
    await expect(ai.send('gebr-1', 'opd-1', 'codex', request(''), () => {})).rejects.toThrow();
    await ai.stop('opd-1');
    const r = await turn;
    expect(r.outcome).toBe('stopped');
    expect(r.proposal).toBeNull();
  });

  it('never remembers the images chip', async () => {
    const ai = new MockAi();
    await ai.saveContext('gebr-1', 'opd-1', { guide: true, images: true });
    expect(await ai.context('gebr-1', 'opd-1')).toEqual({ guide: true });
  });
});

describe('MockAi demo hooks (M1.1b)', () => {
  const base = '#let render_opgaven() = [\n  #opgave()[]\n]\n';

  it('a script places its lines before the last line and applies them there', async () => {
    const ai = new MockAi();
    ai.script = (r) => ({ append: `  // ${r.message}\n`, at: 'beforeLastLine', answer: 'Klaar.' });
    const result = await ai.send('gebr-1', 'opd-1', 'claude', request(base), () => {});
    expect(result.answer).toBe('Klaar.');
    const file = result.proposal!.files[0]!;
    expect(file.proposed).toBe('#let render_opgaven() = [\n  #opgave()[]\n  // Voeg iets toe\n]\n');
    expect(file.hunks[0]!.baseStart).toBe(2);
    const applied = await ai.apply(
      'gebr-1',
      'opd-1',
      'claude',
      { 'opdracht.typ': base },
      {
        'opdracht.typ': [0],
      },
    );
    expect(applied.files['opdracht.typ']!.text).toBe(file.proposed);
  });

  it('nextTurn still wins over the script', async () => {
    const ai = new MockAi();
    ai.script = () => ({ answer: 'script' });
    ai.nextTurn = { answer: 'eenmalig', append: '' };
    const result = await ai.send('gebr-1', 'opd-1', 'claude', request(base), () => {});
    expect(result.answer).toBe('eenmalig');
  });

  it('every user sees a seeded conversation, and can start a new one', async () => {
    const ai = new MockAi();
    ai.seeded.set('opd-1', {
      provider: 'claude',
      messages: [{ fromTeacher: true, text: 'Hallo', at: '2026-12-01T09:00:00Z' }],
    });
    for (const user of ['gebr-1', 'gebr-2']) {
      expect((await ai.conversations(user, 'opd-1')).open).toEqual(['claude']);
      expect((await ai.conversation(user, 'opd-1', 'claude')).messages).toHaveLength(1);
    }
    expect((await ai.conversations('gebr-1', 'opd-2')).open).toEqual([]);
    await ai.newConversation('gebr-1', 'opd-1', 'claude');
    expect((await ai.conversations('gebr-1', 'opd-1')).open).toEqual([]);
    expect((await ai.conversations('gebr-2', 'opd-1')).open).toEqual(['claude']);
  });
});
