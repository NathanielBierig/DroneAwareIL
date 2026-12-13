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

test('on a desktop window the home view shifts west so Israel sits mid-way between the panels', () => {
  // UX review 2026-12-13: the layers panel (about 345 px) covers the map's
  // left side, so Israel looked off-centre. The shift is half the panel.
  const lonOf = (hash) => Number(new URLSearchParams(hash.slice(1)).get('lon'));
  const wide = homeHashFor('', { viewportWidth: 1440 });
  assert.ok(Math.abs(lonOf(wide) - (34.9 - 0.86)) < 0.02, String(lonOf(wide)));
  const wider = homeHashFor('', { viewportWidth: 1920 });
  assert.ok(lonOf(wider) > lonOf(wide) && lonOf(wider) < 34.9);
  // The phone layout has no side panel: no shift.
  assert.equal(homeHashFor('', { viewportWidth: 390 }), HOME_HASH);
  assert.equal(homeHashFor('#v=2&lat=1&lon=2', { viewportWidth: 1440 }), null);
});
