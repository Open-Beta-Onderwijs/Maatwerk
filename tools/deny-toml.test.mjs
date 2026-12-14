// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { denyAllowlist, denyTargets } from './deny-toml.mjs';

test('deny.toml lists every shipped platform (review 1.0 M14)', () => {
  assert.deepEqual(
    new Set(denyTargets()),
    new Set([
      'x86_64-pc-windows-msvc',
      'aarch64-apple-darwin',
      'x86_64-apple-darwin',
      'x86_64-unknown-linux-gnu',
    ]),
  );
});

test('the allowlist is read whole, comments skipped', () => {
  const allow = denyAllowlist();
  assert.ok(allow.includes('MIT'));
  assert.ok(allow.includes('BlueOak-1.0.0'));
  assert.ok(allow.includes('AGPL-3.0-or-later'));
  assert.ok(
    allow.every((id) => /^[A-Za-z0-9.+-]+( WITH [A-Za-z0-9.+-]+)?$/.test(id)),
    allow,
  );
});
