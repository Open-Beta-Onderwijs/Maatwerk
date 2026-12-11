// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import type { ShownAverage, StudentCard } from '../../domain/cards';
import {
  barHeight,
  groupDistHtml,
  groupStatsHtml,
  studentGradesHtml,
  trendArrowHtml,
} from './card-html';

const a1 = (value: number): ShownAverage => ({
  value,
  fails: value < 5.5,
  fmt: { methode: 'afronden', decimalen: 1 },
});

const BASE: StudentCard = {
  bars: [
    { grade: 6, title: '1 · Toets 1: 6,0', diagnostic: false },
    { grade: 9, title: '2 · Diagnose: 9,0', diagnostic: true },
  ],
  average: a1(6.5),
  last: 7.2,
  trend: { last: 7.2, average: 6.5, d: 0.7, level: 'slightUp' },
  se: null,
};

const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

describe('student card markup (F-07)', () => {
  it('bars, average with the trend, "laatste"', () => {
    const html = studentGradesHtml(BASE);
    expect(html).toContain('aria-label="Cijfers: 6,0, 9,0"');
    expect(html).toContain('data-bg="#9aa1ad"'); // the diagnostic bar is grey
    expect(html).toContain('aria-label="Trend: licht omhoog"');
    expect(html).toContain('trend-arrow--slightUp');
    expect(text(html)).toBe('6,5 laatste 7,2');
    expect(html).not.toContain('s-card__swap');
  });

  it('years 4-6: "laatste" and "SE" alternate, both in the tooltip and the reduced-motion line', () => {
    const html = studentGradesHtml({ ...BASE, se: a1(6.8) });
    expect(html).toContain(
      'class="s-card__swap" title="Laatste 7,2 · SE 6,8\nSE: afgerond op 1 decimaal"',
    );
    expect(html).toMatch(/s-card__swap-a">laatste <b[^>]*>7,2<\/b>/);
    expect(html).toMatch(/s-card__swap-b">SE <b[^>]*>6,8<\/b>/);
    expect(html).toMatch(/s-card__swap-both">laatste <b[^>]*>7,2<\/b> · SE <b[^>]*>6,8<\/b>/);
  });

  it('no counted grade: "Nog geen cijfers"', () => {
    const html = studentGradesHtml({ bars: [], average: null, last: null, trend: null, se: null });
    expect(text(html)).toBe('Nog geen cijfers');
  });

  it('no grade this year but an SE from earlier years: the SE only', () => {
    const html = studentGradesHtml({
      bars: [],
      average: null,
      last: null,
      trend: null,
      se: a1(6.4),
    });
    expect(text(html)).toBe('SE 6,4');
  });

  it('the shown averages follow the format, with the hover text (decisions 91-93)', () => {
    const k0: ShownAverage = { value: 5, fails: true, fmt: { methode: 'afkappen', decimalen: 0 } };
    const html = studentGradesHtml({ ...BASE, average: k0 });
    expect(text(html)).toBe('5 laatste 7,2');
    expect(html).toContain('title="Jaargemiddelde\nAfgekapt op 0 decimalen"');
    expect(html).toContain('data-color="var(--grade-fail-text)">5<');
    // Afronden 2: 5,45 is shown as such and fails (the core's flag), though round1 gives 5,5.
    const a2: ShownAverage = {
      value: 5.45,
      fails: true,
      fmt: { methode: 'afronden', decimalen: 2 },
    };
    const two = studentGradesHtml({ ...BASE, se: a2 });
    expect(two).toMatch(
      /SE <b data-color="var\(--grade-fail-text\)" title="Afgerond op 2 decimalen">5,45<\/b>/,
    );
  });

  it('bar heights in proportion, 28 px for a 10', () => {
    expect([barHeight(10), barHeight(5), barHeight(0.4), barHeight(12)]).toEqual([28, 14, 3, 28]);
  });

  it('every trend level has its label', () => {
    expect(trendArrowHtml('strongDown')).toContain('aria-label="Trend: sterk omlaag"');
  });
});

describe('group card markup (F-09, F-35)', () => {
  const year = { n: 20, mean: 6.6, sd: 1.5, fails: 15 };
  const se = { n: 20, mean: 6.2, sd: 1.3, fails: 25 };
  const upper = [1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5, 8.5, 9.5, 10];
  const hist = (bins: number[]) => ({ bins, upper, passBin: 5 });
  const yearHistogram = hist([0, 0, 0, 1, 2, 9, 6, 2, 0, 0]);
  const seHistogram = hist([0, 0, 0, 0, 5, 9, 6, 0, 0, 0]);
  const lower = { year, se: null, yearHistogram, seHistogram: null };
  const both = { year, se, yearHistogram, seHistogram };
  const none = { year: null, se: null, yearHistogram: null, seHistogram: null };
  const still = (html: string) =>
    html.match(/<span class="g-swap-still">(.*)<\/span><\/span>$/s)![1]!;
  const layer = (html: string, k: 'a' | 'b') =>
    html.match(
      new RegExp(
        `<span class="g-swap-${k}" aria-hidden="true">(.*?)</span><span class="g-swap-`,
        's',
      ),
    )![1]!;

  it('lower school: mean ± SD and % onvoldoende, the year distribution', () => {
    const html = groupStatsHtml(lower);
    expect(text(html)).toBe('6,6 ± 1,5 3 onvoldoende (15%)');
    expect(html).toContain('title="Gemiddelde van de getoonde cijfers, afgerond op 1 decimaal"');
    expect(html).not.toContain('g-card__fails--alarm');
    expect(html).not.toContain('g-swap');
    const dist = groupDistHtml(lower);
    expect(dist).toContain('aria-label="Verdeling van de rapportcijfers"');
    expect(dist.match(/class="tcard-bin"/g)).toHaveLength(5);
    expect(dist).toContain('title="≥5,5 en &lt;6,5: 9"');
    expect(dist).toContain('data-left="50%"');
  });

  it('upper school: R and SE fade, each with its own % onvoldoende (decision 97)', () => {
    const html = groupStatsHtml(both);
    expect(text(layer(html, 'a'))).toBe('R 6,6 ± 1,5 3 onvoldoende (15%)');
    expect(text(layer(html, 'b'))).toBe('SE 6,2 ± 1,3 5 onvoldoende (25%)');
    // Reduced motion and the screen reader: variant B on one line, the year counts the fails.
    expect(text(still(html))).toBe('SE 6,2 ± 1,3 · R 6,6 ± 1,5 3 onvoldoende (15%)');
    const dist = groupDistHtml(both);
    expect(layer(dist, 'a')).toContain('Verdeling van de rapportcijfers');
    expect(layer(dist, 'b')).toContain('Verdeling van de SE-cijfers');
    expect(still(dist)).toContain('Verdeling van de rapportcijfers');
  });

  it('only an SE average: the SE alone, tagged', () => {
    const html = groupStatsHtml({ ...none, se, seHistogram });
    expect(text(html)).toBe('SE 6,2 ± 1,3 5 onvoldoende (25%)');
  });

  it('% onvoldoende in the danger colour from 20%', () => {
    expect(groupStatsHtml({ ...lower, year: { ...year, fails: 20 } })).toContain(
      'g-card__fails--alarm',
    );
  });

  it('without averages: no distribution, "nog geen cijfers"', () => {
    expect(groupDistHtml(none)).toBe('');
    expect(text(groupStatsHtml(none))).toBe('nog geen cijfers');
  });
});
