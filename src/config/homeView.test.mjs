import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { HOME_HASH, homeHashFor } from './homeView.js';

const page = readFileSync(
  new URL('../../briefing.html', import.meta.url),
  'utf8',
);
const briefingHash = /<a class="back" href="\/(#[^"]+)"/.exec(page)?.[1];

test('a bare URL gets the home view', () => {
  assert.equal(homeHashFor(''), HOME_HASH);
  assert.equal(homeHashFor('#'), HOME_HASH);
});

test('any share link the user brought is left alone', () => {
  assert.equal(homeHashFor('#v=2&lat=1&lon=2'), null);
  assert.equal(homeHashFor('#anything'), null);
});

test('the home view is the same view the briefing Open the map button uses', () => {
  assert.equal(HOME_HASH, briefingHash);
});

test('the home view switches on zones, GNSS, aircraft, wind and weather (owner, 2026-11-25)', () => {
  const tokens = new URLSearchParams(HOME_HASH.slice(1)).get('l').split('.');
  // 8 zones, 3 GNSS, f flights, k wind, v weather radar
  for (const token of ['8', '3', 'f', 'k', 'v'])
    assert.ok(tokens.includes(token), `layer token ${token} is on`);
});
