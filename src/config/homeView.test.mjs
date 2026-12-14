import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { HOME_HASH, homeHashFor } from './homeView.js';

const page = readFileSync(
  new URL('../../briefing.html', import.meta.url),
  'utf8',
);
const briefingHash = /<a class="back" href="\/(#[^"]+)"/.exec(page)?.[1];

const at = (hash, key) => Number(new URLSearchParams(hash.slice(1)).get(key));

// The address the app itself writes while you use it (copied from a browser).
const LIVE_HASH =
  '#v=2&lat=31.9000&lon=35.1000&alt=900000&heading=40&pitch=-55&roll=0&style=normal&bloom=0&sharpen=0&bi=100&bv=2&si=49&hud=tactical&hv=0&dm=OFF&dd=50&da=elastic&kf=16&ko=5&cr=0&sc=0&scf=35&map=outline&l=f&lo=f.e.1_k.o.n&ui=d.c.0';

test('a bare URL gets the home view, straight down, north up, closer in', () => {
  for (const bare of ['', '#']) {
    const home = homeHashFor(bare);
    assert.equal(at(home, 'heading'), 0);
    assert.equal(at(home, 'pitch'), -90);
    assert.ok(at(home, 'alt') < at(HOME_HASH, 'alt'), 'closer than before');
  }
});

test('the address left over from the last visit starts over (#36)', () => {
  // Otherwise a reload or reopened tab brings back its tilt and its layers.
  const home = homeHashFor('', { viewportWidth: 1440 });
  assert.equal(homeHashFor(LIVE_HASH, { viewportWidth: 1440 }), home);
});

test('the Open the map link gets the same home view as a bare URL', () => {
  const options = { viewportWidth: 1440 };
  assert.equal(homeHashFor(HOME_HASH, options), homeHashFor('', options));
});

test('every key the leftover test looks for is one the app always writes', () => {
  const source = readFileSync(
    new URL('../sharelink.js', import.meta.url),
    'utf8',
  );
  for (const key of new URLSearchParams(LIVE_HASH.slice(1)).keys()) {
    if (['l', 'lo', 'ui'].includes(key)) continue;
    assert.match(source, new RegExp(`params\\.set\\('${key}'`), key);
  }
});

test('any share link the user brought is left alone', () => {
  assert.equal(homeHashFor('#v=2&lat=1&lon=2'), null);
  assert.equal(homeHashFor('#anything'), null);
  // An old copied long link carries its copy time.
  assert.equal(homeHashFor(`${LIVE_HASH}&at=1700000000`), null);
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
  const phone = homeHashFor('', { viewportWidth: 390 });
  assert.equal(at(phone, 'lon'), 34.9); // no side panel: no shift
  const wide = homeHashFor('', { viewportWidth: 1440 });
  // 5 degrees across a 1000 px canvas at 440 km, scaled to the home height.
  const span = (5 * at(wide, 'alt')) / 440_000;
  const shift = (172.5 * span) / 1000;
  assert.ok(Math.abs(at(wide, 'lon') - (34.9 - shift)) < 0.002, wide);
  const wider = homeHashFor('', { viewportWidth: 1920 });
  assert.ok(at(wider, 'lon') > at(wide, 'lon') && at(wider, 'lon') < 34.9);
  assert.equal(homeHashFor('#v=2&lat=1&lon=2', { viewportWidth: 1440 }), null);
});
