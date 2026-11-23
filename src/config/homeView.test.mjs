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
