// SPDX-License-Identifier: AGPL-3.0-or-later
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { choose, PACKAGES, tagProblem, WORKFLOW } from './release-packages.mjs';

const SHA = 'a'.repeat(40);
const green = (extra = {}) => ({
  id: 7,
  head_sha: SHA,
  head_branch: 'main',
  event: 'push',
  path: WORKFLOW,
  status: 'completed',
  conclusion: 'success',
  ...extra,
});
const all = () => PACKAGES.map((name) => ({ name, expired: false }));

test('the packages of a green main run of the same commit are reused', () => {
  assert.deepEqual(choose([green()], SHA, all), { id: '7', notes: [] });
});

test('any other run is not reused, and the reason is told', () => {
  for (const [extra, why] of [
    [{ head_sha: 'b'.repeat(40) }, /another commit/],
    [{ head_branch: 'step/M3.7-x' }, /not a push to main/],
    [{ event: 'pull_request' }, /not a push to main/],
    [{ path: '.github/workflows/pages.yml' }, /another workflow/],
    [{ status: 'in_progress', conclusion: null }, /not finished/],
    [{ conclusion: 'failure' }, /not green/],
    [{ conclusion: 'cancelled' }, /not green/],
  ]) {
    const asked = [];
    const { id, notes } = choose([green(extra)], SHA, (i) => asked.push(i) && all());
    assert.equal(id, '');
    assert.match(notes.join(), why);
    assert.deepEqual(asked, []);
  }
  assert.match(choose([], SHA, all).notes.join(), /no CI run/);
});

test('a missing or expired package: this run is not reused, an older complete one is', () => {
  const two = all().slice(1);
  const expired = all().map((a, i) => ({ ...a, expired: i === 2 }));
  assert.match(choose([green()], SHA, () => two).notes.join(), /maatwerk-windows-x64/);
  assert.match(choose([green()], SHA, () => expired).notes.join(), /maatwerk-linux-x86_64/);
  const runs = [green({ id: 9 }), green({ id: 8 })];
  assert.equal(choose(runs, SHA, (id) => (id === 9 ? two : all())).id, '8');
});

test('the tag must be the version in Cargo.toml', () => {
  assert.equal(tagProblem('v1.3.0', '1.3.0'), null);
  assert.match(tagProblem('v1.3.1', '1.3.0'), /does not match/);
  assert.match(tagProblem('v1.3.0-rc.1', '1.3.0'), /does not match/);
});

test('ci.yml uploads and collects the packages under these names', () => {
  const ci = readFileSync(new URL(`../${WORKFLOW}`, import.meta.url), 'utf8');
  for (const name of PACKAGES) {
    assert.ok(ci.includes(`          name: ${name}\n`), `upload ${name}`);
    assert.ok(ci.includes(`"$a"/${name}/`), `collect ${name}`);
  }
});
