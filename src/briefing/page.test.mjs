import assert from 'node:assert/strict';
import test from 'node:test';
import { briefPlace } from './page.js';
import { gnssCellKey } from '../layers/gnss/records.js';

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
// The /api/gnss-integrity answer as the server sends it: cell tallies, no aircraft ids.
const gnssAnswer = (cells) => ({
  fetchedAt: NOW - 1000,
  ageMs: 1000,
  anchor: { lat: 32, lon: 35 },
  radiusNm: 250,
  classifier: 'gev-nic-nacp-v2',
  window: { windowMs: 7_200_000, filledMs: 7_200_000, filling: false, cells },
});
const gnssFeed = gnssAnswer([
  { id: gnssCellKey(32.0853, 34.7818), aircraft: 12, degraded: 0 },
]);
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
    '/api/gnss-integrity': gnssFeed,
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
    '/api/gnss-integrity': gnssFeed,
    '/api/aviation-weather/metar': { rows: metarRows },
  });
  const html = await briefPlace(target);
  assert.match(html, /No forecast is included/);
  assert.doesNotMatch(html, /class="tag">FORECAST</);
  assert.match(html, /data-verdict="GO"/);
});

test('the briefing lists the zone the spot is inside, with limits and source', async () => {
  stubFetch({
    '/api/gnss-integrity': gnssFeed,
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
    '/api/gnss-integrity': gnssFeed,
    '/api/aviation-weather/metar': { rows: metarRows },
  });
  const html = await briefPlace(target);
  assert.match(html, /Zone data is unavailable/);
  assert.doesNotMatch(html, /No zone drawn/);
});

test('a spot outside Israel says no zone data', async () => {
  stubFetch({
    '/api/gnss-integrity': gnssFeed,
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/drone-airspace': zoneFeed,
  });
  const html = await briefPlace({ ...target, lat: 33.8938, lon: 35.5018, place: 'Selected coordinates' });
  assert.match(html, /No zone data for this area/);
});

test('the briefing shows the published advisories for a spot in the core area', async () => {
  stubFetch({
    '/api/gnss-integrity': gnssFeed,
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
    '/api/gnss-integrity': gnssFeed,
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/drone-airspace': zoneFeed,
  });
  const html = await briefPlace({ ...target, lat: 33.8938, lon: 35.5018, place: 'Selected coordinates' });
  assert.match(html, /Published advisories/);
});

test('the GNSS reading is the hex at the spot, from the cell tallies the map draws', async () => {
  stubFetch({
    '/api/gnss-integrity': gnssAnswer([
      { id: gnssCellKey(target.lat, target.lon), aircraft: 12, degraded: 0 },
      // The next hex north is high; it must not leak into this spot.
      { id: gnssCellKey(target.lat + 0.3, target.lon), aircraft: 10, degraded: 8 },
    ]),
    '/api/aviation-weather/metar': { rows: metarRows },
  });
  const html = await briefPlace(target);
  assert.match(html, /12 aircraft, 0 with low accuracy/);
  assert.doesNotMatch(html, /No aircraft reported navigation accuracy/);
  assert.doesNotMatch(html, /GNSS feed is unavailable/);
});

test('a high hex at the spot reads as high', async () => {
  stubFetch({
    '/api/gnss-integrity': gnssAnswer([
      { id: gnssCellKey(target.lat, target.lon), aircraft: 20, degraded: 9 },
    ]),
    '/api/aviation-weather/metar': { rows: metarRows },
  });
  const html = await briefPlace(target);
  assert.match(html, /20 aircraft, 9 with low accuracy, score 40\.0%/);
});

for (const [what, answer] of [
  ['a failed GNSS feed', undefined],
  ['an empty GNSS window', gnssAnswer([])],
  ['an answer with no window', { ageMs: 1000 }],
])
  test(`${what} reads as unavailable, never as clear`, async () => {
    stubFetch({
      '/api/gnss-integrity': answer,
      '/api/aviation-weather/metar': { rows: metarRows },
    });
    const html = await briefPlace(target);
    assert.match(html, /The GNSS feed is unavailable/);
    assert.match(html, /GNSS interference indicators:<\/strong> The GNSS feed is unavailable/);
    assert.doesNotMatch(html, /No indicators in the data we hold|Not enough aircraft/);
  });
