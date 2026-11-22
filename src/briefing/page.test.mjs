import assert from 'node:assert/strict';
import test from 'node:test';
import { briefPlace } from './page.js';

const NOW = Date.now();
const HOUR = 3_600_000;
const SM = 1609.344;

const metarRows = [
  {
    icao: 'LLBG', lat: 32.011, lon: 34.887, observedAt: NOW - 10 * 60_000,
    windKt: 5, gustKt: null, visibilityM: 10 * SM, visibilityAtLeast: true,
    ceilingFt: null, flightCategory: 'VFR',
  },
];
const gnssRows = Array.from({ length: 12 }, (_, i) => ({
  hex: `ac${i}`, lat: 32.05, lon: 34.8, degraded: false,
}));
const windRows = (speed) => [
  {
    icao: 'LLBG', lat: 32.011, lon: 34.887,
    hours: Array.from({ length: 8 }, (_, i) => ({
      time: Math.floor(NOW / HOUR) * HOUR + i * HOUR,
      heights: [10, 80, 120, 180].map((heightM) => ({ heightM, speedKt: speed, dirDeg: 200 })),
      gust10Kt: null,
    })),
  },
];

function stubFetch(routes) {
  const asked = [];
  globalThis.fetch = async (url) => {
    asked.push(String(url));
    const key = Object.keys(routes).find((k) => String(url).includes(k));
    const body = key ? routes[key] : undefined;
    if (body instanceof Error || body === undefined)
      return { ok: false, status: 502, json: async () => ({}) };
    return { ok: true, status: 200, json: async () => body };
  };
  return asked;
}
const target = { lat: 32.0853, lon: 34.7818, altitudeM: 100, place: 'Tel Aviv' };

test('the page asks for all four feeds, and shows a labelled forecast', async () => {
  const asked = stubFetch({
    '/api/gnss-integrity': { rows: gnssRows, ageMs: 1000 },
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/aviation-weather/taf': { rows: [] },
    '/api/open-meteo/wind': { rows: windRows(18) },
  });
  const html = await briefPlace(target);
  assert.equal(asked.length, 4);
  for (const part of ['gnss-integrity', 'metar', '/taf', 'open-meteo/wind'])
    assert.ok(asked.some((u) => u.includes(part)), part);
  assert.match(html, /class="tag">FORECAST</);
  assert.match(html, /data-verdict="CAUTION"/);
});

test('when both forecast feeds fail the briefing still renders and says no forecast is included', async () => {
  stubFetch({
    '/api/gnss-integrity': { rows: gnssRows, ageMs: 1000 },
    '/api/aviation-weather/metar': { rows: metarRows },
  });
  const html = await briefPlace(target);
  assert.match(html, /No forecast is included/);
  assert.doesNotMatch(html, /class="tag">FORECAST</);
  assert.match(html, /data-verdict="GO"/);
});
