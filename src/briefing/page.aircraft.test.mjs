import assert from 'node:assert/strict';
import test from 'node:test';
import { briefPlace } from './page.js';

const NOW = Date.now();
const SM = 1609.344;
const metarRows = [
  {
    icao: 'LLBG', lat: 32.011, lon: 34.887, observedAt: NOW - 10 * 60_000,
    windKt: 19, gustKt: null, visibilityM: 10 * SM, visibilityAtLeast: true,
    ceilingFt: null, flightCategory: 'VFR',
  },
];
const gnssRows = Array.from({ length: 12 }, (_, i) => ({ hex: `ac${i}`, lat: 32.05, lon: 34.8, degraded: false }));

function stubFetch() {
  globalThis.fetch = async (url) => {
    const u = String(url);
    const body = u.includes('gnss-integrity')
      ? { rows: gnssRows, ageMs: 1000 }
      : u.includes('/metar')
        ? { rows: metarRows }
        : null;
    if (!body) return { ok: false, status: 502, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => body };
  };
}
const target = { lat: 32.0853, lon: 34.7818, altitudeM: 100, place: 'Tel Aviv' };

test('the chosen class changes the verdict for the same weather', async () => {
  stubFetch();
  const fpv = await briefPlace({ ...target, aircraft: 'fpv' });
  const large = await briefPlace({ ...target, aircraft: 'large-multirotor' });
  assert.match(fpv, /Limits for FPV/);
  assert.match(fpv, /data-verdict="NO-GO"/, 'FPV no-go is 18 kt');
  assert.match(large, /Limits for Large multirotor/);
  assert.match(large, /data-verdict="CAUTION"/, '19 kt is only a caution for a large multirotor');
});

test('without a class the page still works with the legacy limits', async () => {
  stubFetch();
  const html = await briefPlace(target);
  assert.doesNotMatch(html, /Limits for /);
  assert.match(html, /data-verdict="CAUTION"/);
});
