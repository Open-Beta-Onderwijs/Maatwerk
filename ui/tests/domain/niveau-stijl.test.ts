// SPDX-License-Identifier: AGPL-3.0-or-later

import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { NIVEAU_HEX } from '../../src/domain/niveau-stijl';

const tokens = readFileSync(new URL('../../src/styles/tokens.css', import.meta.url), 'utf8');
const charts = readFileSync(
  new URL('../../src/styles/overview-charts.css', import.meta.url),
  'utf8',
);

it.each(Object.entries(NIVEAU_HEX))(
  '%s is the fill of the tokens and has its classes',
  (k, hex) => {
    const token = k.startsWith('bloom') ? `--bloom-${k.slice(5)}` : `--rtti-${k}`;
    expect(tokens).toContain(`${token}: ${hex.toLowerCase()};`);
    expect(charts).toContain(`.ov-rtti--${k} {`);
    expect(charts).toContain(`.ov-rline__value--${k} {`);
  },
);
