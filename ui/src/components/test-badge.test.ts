// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { badgeHalves, testBadgeHtml } from './test-badge';

describe('the badge in two halves (board 114 B)', () => {
  it('splits after the jaarlaag', () => {
    expect(badgeHalves('H4A01')).toEqual(['H4', 'A01']);
    expect(badgeHalves('VG5AC02-H')).toEqual(['VG5', 'AC02-H']);
    expect(badgeHalves('HV209')).toEqual(['HV2', '09']);
    expect(badgeHalves('BBKB3A11-?')).toEqual(['BBKB3', 'A11-?']);
  });

  it('keeps a code without a schoolsoort or jaarlaag whole', () => {
    for (const code of ['309', 'H12', 'H1234', 'PO', 'T', ''])
      expect(badgeHalves(code)[0]).toBe('');
  });

  it('has the type of the test and escapes', () => {
    expect(testBadgeHtml({ type: 'pta' }, 'H4A01', 'a "b"')).toBe(
      '<span class="test-badge test-badge--se" title="a &quot;b&quot;"><span class="test-badge__pre">H4</span>A01</span>',
    );
    expect(testBadgeHtml(null, '<b>')).toBe('<span class="test-badge">&lt;b&gt;</span>');
  });
});
