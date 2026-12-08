// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import {
  clampAiPanelWidth,
  clampEditorSplit,
  isSchoolYear,
  savedActiveYear,
  savedAiPanelWidth,
  savedCompact,
  savedEditorSplit,
  savedLook,
  withPreferences,
} from './preferences';

describe('preferences (F-18, F-21)', () => {
  it('reads "Compacte weergave"; only true is on (decision 145)', () => {
    expect(savedCompact({})).toBe(false);
    expect(savedCompact({ preferences: { compact: true } })).toBe(true);
    expect(savedCompact({ preferences: { compact: 'ja' } })).toBe(false);
    expect(withPreferences({ id: 'u', preferences: { theme: 'dark' } }, { compact: true })).toEqual(
      {
        id: 'u',
        preferences: { theme: 'dark', compact: true },
      },
    );
  });

  it('reads a saved look; none saved is null', () => {
    expect(savedLook({})).toBeNull();
    expect(savedLook({ preferences: null })).toBeNull();
    expect(savedLook({ preferences: { theme: 'dark', accent: 'groen' } })).toEqual({
      theme: 'dark',
      accent: 'groen',
    });
    // One valid part: the other takes its default.
    expect(savedLook({ preferences: { accent: 'paars' } })).toEqual({
      theme: 'light',
      accent: 'paars',
    });
    expect(savedLook({ preferences: { theme: 'neon', accent: 'regenboog' } })).toBeNull();
  });

  it('reads the active year only when it is a school year', () => {
    expect(savedActiveYear({ preferences: { activeYear: '2024-2025' } })).toBe('2024-2025');
    expect(savedActiveYear({ preferences: { activeYear: '2024-2026' } })).toBeNull();
    expect(savedActiveYear({ preferences: { activeYear: 2024 } })).toBeNull();
    expect(savedActiveYear(null)).toBeNull();
    expect(isSchoolYear('2025-2026')).toBe(true);
  });

  it('merges into the preferences and keeps every other field', () => {
    const user = {
      id: 'u',
      pinHash: 'x',
      future: { a: 1 },
      preferences: { theme: 'dark', editorSplit: 0.4 },
    };
    const next = withPreferences(user, { accent: 'groen' });
    expect(next).toEqual({
      id: 'u',
      pinHash: 'x',
      future: { a: 1 },
      preferences: { theme: 'dark', editorSplit: 0.4, accent: 'groen' },
    });
    expect(user.preferences).toEqual({ theme: 'dark', editorSplit: 0.4 }); // not changed
  });
});

describe('editor divider position (F-16)', () => {
  it('reads a saved split between 25% and 75%; anything else is not set', () => {
    expect(savedEditorSplit({ preferences: { editorSplit: 0.4 } })).toBe(0.4);
    expect(savedEditorSplit({ preferences: { editorSplit: 0.9 } })).toBe(0.75);
    expect(savedEditorSplit({ preferences: { editorSplit: 0.1 } })).toBe(0.25);
    expect(savedEditorSplit({ preferences: { editorSplit: '0.4' } })).toBeNull();
    expect(savedEditorSplit({ preferences: { editorSplit: Number.NaN } })).toBeNull();
    expect(savedEditorSplit({})).toBeNull();
    expect(clampEditorSplit(0.4567)).toBe(0.46);
  });
});

describe('AI panel width', () => {
  it('reads a saved width of at least 380 px; anything else is not set', () => {
    expect(savedAiPanelWidth({ preferences: { aiPanelWidth: 520 } })).toBe(520);
    expect(savedAiPanelWidth({ preferences: { aiPanelWidth: 200 } })).toBe(380);
    expect(savedAiPanelWidth({ preferences: { aiPanelWidth: 5000 } })).toBe(1200);
    expect(savedAiPanelWidth({ preferences: { aiPanelWidth: '520' } })).toBeNull();
    expect(savedAiPanelWidth({ preferences: { aiPanelWidth: Number.NaN } })).toBeNull();
    expect(savedAiPanelWidth({})).toBeNull();
    expect(clampAiPanelWidth(450.6)).toBe(451);
  });
});
