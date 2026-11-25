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
const ring = [
  [34.7, 32.0],
  [34.9, 32.0],
  [34.9, 32.2],
  [34.7, 32.2],
  [34.7, 32.0],
];
const zoneFeed = {
  asOf: '2026-11-23',
  rows: [
    {
      stableId: 'z1', name: 'BEN GURION CTR', typeCode: 'U', category: 'control',
      lowerAltitude: 'SFC', upperAltitude: '2,000 ft MSL',
      agency: 'Source: OpenAIP (CC BY-NC 4.0), community data. As of 2026-11-23.',
      polygons: [[ring]],
    },
  ],
};
const target = { lat: 32.0853, lon: 34.7818, altitudeM: 100, place: 'Tel Aviv' };

test('the page asks for all five feeds, and shows a labelled forecast', async () => {
  const asked = stubFetch({
    '/api/gnss-integrity': { rows: gnssRows, ageMs: 1000 },
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/aviation-weather/taf': { rows: [] },
    '/api/open-meteo/wind': { rows: windRows(18) },
    '/api/drone-airspace': zoneFeed,
  });
  const html = await briefPlace(target);
  assert.equal(asked.length, 5);
  for (const part of ['gnss-integrity', 'metar', '/taf', 'open-meteo/wind', 'drone-airspace'])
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

test('the briefing lists the zone the spot is inside, with limits and source', async () => {
  stubFetch({
    '/api/gnss-integrity': { rows: gnssRows, ageMs: 1000 },
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/drone-airspace': zoneFeed,
  });
  const html = await briefPlace(target);
  assert.match(html, /Drone zones here/);
  assert.match(html, /BEN GURION CTR/);
  assert.match(html, /SFC to 2,000 ft MSL/);
});

test('a failed zone feed reads as unavailable, never as no zones', async () => {
  stubFetch({
    '/api/gnss-integrity': { rows: gnssRows, ageMs: 1000 },
    '/api/aviation-weather/metar': { rows: metarRows },
  });
  const html = await briefPlace(target);
  assert.match(html, /Zone data is unavailable/);
  assert.doesNotMatch(html, /No zone drawn/);
});

test('a spot outside Israel says no zone data', async () => {
  stubFetch({
    '/api/gnss-integrity': { rows: gnssRows, ageMs: 1000 },
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/drone-airspace': zoneFeed,
  });
  const html = await briefPlace({ ...target, lat: 33.8938, lon: 35.5018, place: 'Selected coordinates' });
  assert.match(html, /No zone data for this area/);
});

test('the briefing shows the published advisories for a spot in the core area', async () => {
  stubFetch({
    '/api/gnss-integrity': { rows: gnssRows, ageMs: 1000 },
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/drone-airspace': zoneFeed,
  });
  const html = await briefPlace(target);
  assert.match(html, /Published advisories/);
  assert.match(html, /EASA/);
  assert.match(html, /AP 2\.1\.058A/);
  assert.match(html, /context only/i);
  // The advisory block comes after the zone section and never changes the verdict.
  assert.ok(html.indexOf('Drone zones here') < html.indexOf('Published advisories'));
  assert.match(html, /data-verdict="GO"/);
});

test('the advisories also show for a spot outside the core area', async () => {
  stubFetch({
    '/api/gnss-integrity': { rows: gnssRows, ageMs: 1000 },
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/drone-airspace': zoneFeed,
  });
  const html = await briefPlace({ ...target, lat: 33.8938, lon: 35.5018, place: 'Selected coordinates' });
  assert.match(html, /Published advisories/);
});
