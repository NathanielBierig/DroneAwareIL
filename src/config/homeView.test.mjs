import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { HOME_HASH, LIVE_KEYS, homeHashFor } from './homeView.js';
import { defaultPanelWidths } from '../ui/panelResize.js';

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
  for (const key of LIVE_KEYS) {
    assert.match(source, new RegExp(`params\\.set\\('${key}'`), key);
  }
});

test('a copied share link is left alone', () => {
  assert.equal(homeHashFor('#anything'), null);
  // An old copied long link carries its copy time.
  assert.equal(homeHashFor(`${LIVE_HASH}&at=1700000000`), null);
});

test('a zoomed-in view address with no copy time opens zoomed out (owner, 2026-12-23)', () => {
  // A part-written address, an old bookmark or a demo link: the map always
  // opens on the whole region, not on the spot the address points at.
  const options = { viewportWidth: 390 };
  const home = homeHashFor('', options);
  assert.equal(homeHashFor('#v=2&lat=1&lon=2', options), home);
  assert.equal(
    homeHashFor('#v=2&lat=32.0853&lon=34.7818&alt=2500&pitch=-90&heading=0&map=outline', options),
    home,
  );
});

test('the home view is the same view the briefing Open the map button uses', () => {
  assert.equal(HOME_HASH, briefingHash);
});

test('the home view switches on zones, GNSS, aircraft and wind, not the US-only rain radar (owner, 2026-12-28)', () => {
  const tokens = new URLSearchParams(HOME_HASH.slice(1)).get('l').split('.');
  // 8 zones, 3 GNSS, f flights, k wind; v was the rain radar
  for (const token of ['8', '3', 'f', 'k'])
    assert.ok(tokens.includes(token), `layer token ${token} is on`);
  assert.ok(!tokens.includes('v'));
});

test('on a desktop window Israel sits in the middle of the map, which starts at the panel edge (issue 53)', () => {
  // The canvas now runs from the layers dock to the Conditions sidebar, so
  // there is no sideways shift; the height scales with that canvas so the
  // same ground fits as when the canvas ran under the dock.
  const phone = homeHashFor('', { viewportWidth: 390 });
  assert.equal(at(phone, 'lon'), 34.9);
  assert.equal(at(phone, 'alt'), 330000);
  for (const width of [1250, 1440, 1590, 1920]) {
    const hash = homeHashFor('', { viewportWidth: width });
    assert.equal(at(hash, 'lon'), 34.9, `${width}`);
    const { strip, dock, sidebar } = defaultPanelWidths(width);
    const canvas = width - sidebar - strip - dock;
    assert.equal(at(hash, 'alt'), Math.round((330000 * canvas) / (canvas + strip + dock)));
  }
});
