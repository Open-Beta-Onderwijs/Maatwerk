// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { backendError } from '../../bridge/errors';
import { RenderCache } from './cache';

const failing = (error: unknown) => new RenderCache(() => Promise.reject(error)).get({ id: 'o1' });

describe('a failed render in the preview panel (55b.1)', () => {
  it("shows Dutch text, never the backend's own", async () => {
    const { error } = await failing(backendError('io', 'cannot read C:/data/opdracht.typ'));
    expect(error).toMatch(/^Het bestand kon niet worden gelezen/);
  });

  it('keeps the diagnostics of a Typst compile', async () => {
    const { error } = await failing(backendError('typst', 'regel 3: unknown variable: x'));
    expect(error).toBe('regel 3: unknown variable: x');
  });
});
