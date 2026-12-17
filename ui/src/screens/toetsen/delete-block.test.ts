// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, expect, it } from 'vitest';
import { deleteBlockText } from './delete-block';

describe('deleteBlockText (review 1.0 n44)', () => {
  it('names the toets', () => {
    expect(deleteBlockText('toets', { resits: true, scores: true })).toBe(
      'Er zijn herkansingen gekoppeld aan deze toets, verwijder die eerst.',
    );
    expect(deleteBlockText('toets', { resits: false, scores: true })).toBe(
      'Er zijn scores ingevoerd voor deze toets, de toets kan dus niet worden verwijderd.',
    );
  });

  it('names the PO', () => {
    expect(deleteBlockText('PO', { resits: true, scores: false })).toBe(
      'Er zijn herkansingen gekoppeld aan deze PO, verwijder die eerst.',
    );
    expect(deleteBlockText('PO', { resits: false, scores: true })).toBe(
      'Er zijn scores ingevoerd voor deze PO, de PO kan dus niet worden verwijderd.',
    );
  });

  it('nothing blocks', () => {
    expect(deleteBlockText('PO', { resits: false, scores: false })).toBeNull();
  });
});
