// SPDX-License-Identifier: AGPL-3.0-or-later

// Theme tokens (design spec 2.1-2.2): the accent list in theme.ts and the
// rules in styles/tokens.css stay in sync, and the spec's contrast promises
// hold for every accent.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ACCENTS, ACCENT_FILL, normaliseLook } from '../src/domain/look';

const css = readFileSync(new URL('../src/styles/tokens.css', import.meta.url), 'utf8');

function accentRule(name: string): Record<string, string> {
  const m = new RegExp(`html\\[data-accent='${name}'\\]\\s*\\{([^}]*)\\}`).exec(css);
  if (!m) throw new Error(`no rule for ${name}`);
  return Object.fromEntries(
    [...(m[1] ?? '').matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((x) => [x[1], (x[2] ?? '').trim()]),
  );
}

/** The declarations of the rule with exactly this selector (first match). */
function rule(selector: string): Record<string, string> {
  const uncommented = (block: string) => block.replace(/\/\*[\s\S]*?\*\//g, '').trim();
  const at = css
    .split(/(?<=\})/)
    .map(uncommented)
    .find((block) => block.startsWith(`${selector} {`));
  if (!at) throw new Error(`no rule ${selector}`);
  const body = at.slice(at.indexOf('{') + 1, at.lastIndexOf('}'));
  return Object.fromEntries(
    [...body.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((x) => [x[1], (x[2] ?? '').trim()]),
  );
}

function luminance(hex: string): number {
  const lin = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(1) + 0.7152 * lin(3) + 0.0722 * lin(5);
}

function contrast(a: string, b: string): number {
  const [la, lb] = [luminance(a), luminance(b)];
  return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05);
}

/** What text sits on: cards and modals, and the window background. */
const LIGHT_GROUNDS = ['#ffffff', '#f5f6f8'];
const DARK_GROUNDS = ['#1d2128', '#14171c'];
const DARK_SURFACE = DARK_GROUNDS[0]!;

describe('accent tokens', () => {
  it('has 21 accents, blauw included', () => {
    expect(ACCENTS).toHaveLength(21);
    expect(ACCENTS).toContain('blauw');
  });

  it.each(ACCENTS)('%s: tokens.css matches theme.ts and passes the contrast rules', (name) => {
    const rule = accentRule(name);
    const get = (k: string) => rule[k] ?? '#ffffff';
    expect(rule['--accent']).toBe(ACCENT_FILL[name]);
    const onAccent = rule['--on-accent'] ?? '#ffffff';
    expect(contrast(get('--accent'), onAccent)).toBeGreaterThanOrEqual(4.5);
    // On the window background too (review 1.0 m70).
    for (const ground of LIGHT_GROUNDS)
      expect(contrast(get('--accent-text-light'), ground)).toBeGreaterThanOrEqual(4.5);
    for (const ground of DARK_GROUNDS)
      expect(contrast(get('--accent-text-dark'), ground)).toBeGreaterThanOrEqual(4.5);
    const onAnti = rule['--on-anti'] ?? '#ffffff';
    expect(contrast(get('--anti'), onAnti)).toBeGreaterThanOrEqual(4.5);
  });

  it('the default accent in :root is blauw', () => {
    expect(rule(':root')['--accent']).toBe(ACCENT_FILL.blauw);
  });

  it('zwart turns light on the dark surface, with dark text, and stays black in the score grid', () => {
    const dark = rule("html[data-theme='dark'][data-accent='zwart']");
    expect(dark).toEqual({ '--accent': '#e7eaf0', '--on-accent': '#111418' });
    expect(contrast(dark['--accent']!, dark['--on-accent']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark['--accent']!, DARK_SURFACE)).toBeGreaterThanOrEqual(3);
    const zwart = "html[data-theme='dark'][data-accent='zwart']";
    expect(rule(`${zwart} .score-grid,\n${zwart} .po-sc-table`)).toEqual({
      '--accent': '#111418',
      '--on-accent': '#ffffff',
    });
  });
});

/** Design spec 2.1, the neutrals table: token, light, dark. */
const NEUTRALS: [string, string, string][] = [
  ['--bg', '#f5f6f8', '#14171c'],
  ['--surface', '#ffffff', '#1d2128'],
  ['--surface-2', '#eef0f3', '#272c35'],
  ['--border', '#e1e4ea', '#30363f'],
  ['--border-strong', '#c9ced8', '#434a57'],
  ['--line', '#eef0f3', '#262b33'],
  ['--text', '#1b2230', '#e7eaf0'],
  ['--muted', '#5d6675', '#a3abb8'],
  ['--disabled', '#9aa1ad', '#6b7380'],
  ['--danger', '#b42318', '#ff8a80'],
  ['--danger-fill', '#c0362c', '#c0362c'],
  ['--scrim', 'rgba(16, 24, 40, 0.42)', 'rgba(0, 0, 0, 0.55)'],
  ['--brand', '#2e3e50', '#2e3e50'],
];

describe('neutral tokens (spec 2.1)', () => {
  const light = rule(
    ":root,\nhtml[data-theme='dark'] .score-grid,\nhtml[data-theme='dark'] .po-sc-table",
  );
  const dark = rule("html[data-theme='dark']");
  it.each(NEUTRALS)('%s: %s light, %s dark', (token, l, d) => {
    expect(light[token]).toBe(l);
    // A token the dark block does not set keeps the light value.
    expect(dark[token] ?? light[token]).toBe(d);
  });

  it('muted text passes 4.5:1 on the surface in both themes', () => {
    expect(contrast(light['--muted']!, light['--surface']!)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(dark['--muted']!, dark['--surface']!)).toBeGreaterThanOrEqual(4.5);
  });
});

/**
 * Review 1.0 M17: an RTTI letter or percentage passes 4.5:1 on the surface and the background.
 * Decision 234 (user) accepts less for light T1 and T2, which keep their fill colour as text, and
 * on the band of the RTTI-verloop, which stays as visible as it was.
 */
describe('RTTI text shades (spec 2.6)', () => {
  const CATS = ['r', 't1', 't2', 'i'];
  const LOOKS = {
    light: {
      tokens: rule(
        ":root,\nhtml[data-theme='dark'] .score-grid,\nhtml[data-theme='dark'] .po-sc-table",
      ),
      grounds: LIGHT_GROUNDS,
      except: ['t1', 't2'],
    },
    dark: {
      tokens: rule("html[data-theme='dark']"),
      grounds: DARK_GROUNDS,
      except: [] as string[],
    },
  };
  const THEMES = ['light', 'dark'] as const;

  it.each(THEMES)('%s: on --surface and --bg', (theme) => {
    const { tokens, grounds, except } = LOOKS[theme];
    for (const cat of CATS.filter((c) => !except.includes(c)))
      for (const ground of grounds)
        expect(contrast(tokens[`--rtti-${cat}-text`]!, ground), cat).toBeGreaterThanOrEqual(4.5);
  });

  it('light T1 and T2 keep the fill colour (decision 234)', () => {
    for (const cat of LOOKS.light.except)
      expect(LOOKS.light.tokens[`--rtti-${cat}-text`]).toBe(rule(':root')[`--rtti-${cat}`]);
  });
});

describe('normaliseLook', () => {
  it('keeps valid values', () => {
    expect(normaliseLook({ theme: 'dark', accent: 'geel' })).toEqual({
      theme: 'dark',
      accent: 'geel',
    });
  });

  it('falls back to light and blauw', () => {
    expect(normaliseLook(null)).toEqual({ theme: 'light', accent: 'blauw' });
    expect(normaliseLook({ theme: 'sepia', accent: 'toString' })).toEqual({
      theme: 'light',
      accent: 'blauw',
    });
  });
});
