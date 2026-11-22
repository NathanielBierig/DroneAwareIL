import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { decodeLayerStateParams } from '../data/layerState.js';
import { regionCenter, regionFramingHeightM } from '../config/region.js';

const page = readFileSync(new URL('../../briefing.html', import.meta.url), 'utf8');
const href = /<a class="back" href="([^"]+)"/.exec(page)?.[1];
const params = new URLSearchParams((href ?? '').split('#')[1] ?? '');

test('the Open the map link points at the app root with a share hash', () => {
  assert.ok(href, 'the link exists');
  assert.ok(href.startsWith('/#v=2&'), href);
});

test('the link frames the coverage region, looking straight down', () => {
  const c = regionCenter();
  assert.equal(Number(params.get('lat')), Number(c.lat.toFixed(3)));
  assert.equal(Number(params.get('lon')), Number(c.lon.toFixed(3)));
  assert.equal(Number(params.get('alt')), Math.round(regionFramingHeightM()));
  assert.equal(params.get('pitch'), '-90');
});

test('the link turns on the GNSS layer and the flights layer, nothing military', () => {
  const state = decodeLayerStateParams(params);
  assert.ok(state, 'the layer fields decode');
  assert.ok(state.enabledLayerIds.includes('gnss-integrity'));
  assert.ok(state.enabledLayerIds.includes('flights'));
  assert.ok(!state.enabledLayerIds.some((id) => id.startsWith('military')));
});

test('the link also turns on the zones layer', () => {
  const state = decodeLayerStateParams(params);
  assert.ok(state.enabledLayerIds.includes('drone-airspace'));
});
