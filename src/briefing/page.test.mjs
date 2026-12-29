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
    raw: 'METAR LLBG 221140Z 24006KT CAVOK 20/10 Q1015',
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
// Zone data that loaded, with nothing near the spot.
const farZoneFeed = {
  ...zoneFeed,
  rows: [
    { ...zoneFeed.rows[0], polygons: [[ring.map(([x, y]) => [x + 1, y])]] },
  ],
};
const target = { lat: 32.0853, lon: 34.7818, altitudeM: 100, place: 'Tel Aviv' };

test('the page asks for all six feeds, and shows a labelled forecast', async () => {
  const asked = stubFetch({
    '/api/gnss-integrity': gnssFeed,
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/aviation-weather/taf': { rows: [] },
    '/api/open-meteo/wind': { rows: windRows(18) },
    '/api/drone-airspace': zoneFeed,
  });
  const html = await briefPlace(target);
  assert.equal(asked.length, 6);
  // The rain is asked for by its rough cell, never by the exact spot.
  assert.ok(asked.includes('/api/open-meteo-rain?lat=32.1&lon=34.8'));
  for (const part of ['gnss-integrity', 'metar', '/taf', 'open-meteo/wind', 'drone-airspace'])
    assert.ok(asked.some((u) => u.includes(part)), part);
  assert.match(html, /class="tag">FORECAST</);
  assert.match(html, /data-verdict="CAUTION"/);
});

test('when both forecast feeds fail the briefing still renders and says no forecast is included', async () => {
  stubFetch({
    '/api/gnss-integrity': gnssFeed,
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/drone-airspace': farZoneFeed,
  });
  const html = await briefPlace(target);
  assert.match(html, /No forecast is included/);
  assert.doesNotMatch(html, /class="tag">FORECAST</);
  assert.match(html, /data-verdict="GO"/);
});

test('a zone feed that fails gives CAUTION, never a clear spot', async () => {
  stubFetch({
    '/api/gnss-integrity': gnssFeed,
    '/api/aviation-weather/metar': { rows: metarRows },
  });
  const html = await briefPlace(target);
  assert.match(html, /data-verdict="CAUTION"/);
  assert.match(html, /Zone data is unavailable, so this spot cannot be checked against zones/);
});

test('the briefing lists the zone the spot is inside, with limits and source', async () => {
  stubFetch({
    '/api/gnss-integrity': gnssFeed,
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/drone-airspace': zoneFeed,
  });
  const html = await briefPlace(target);
  assert.match(html, /You're inside 1 zone: check before flying|You&#39;re inside 1 zone: check before flying/);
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
  assert.match(html, /published advisories, latest: /);
  assert.match(html, /EASA/);
  assert.match(html, /AP 2\.1\.058A/);
  assert.match(html, /context only/i);
  // The advisory toggle comes after the zones toggle. The CAUTION is the zone's.
  assert.ok(html.indexOf('class="zones fold"') < html.indexOf('class="zones advisories fold"'));
  assert.match(html, /data-verdict="CAUTION"/);
});

test('the advisories also show for a spot outside the core area', async () => {
  stubFetch({
    '/api/gnss-integrity': gnssFeed,
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/drone-airspace': zoneFeed,
  });
  const html = await briefPlace({ ...target, lat: 33.8938, lon: 35.5018, place: 'Selected coordinates' });
  assert.match(html, /published advisories, latest: /);
});

// Issue 18: the side bar order, the pinned bar, and how fresh the data is.
test('the sections come in the owner\'s order, with the zones and advisories toggles closed', async () => {
  stubFetch({
    '/api/gnss-integrity': gnssFeed,
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/drone-airspace': zoneFeed,
  });
  const html = await briefPlace(target);
  const order = [
    'class="notice"',
    'class="verdict"',
    'class="zones fold"',
    'class="conditions fold"',
    'id="why"',
    'Latest published advisory',
    'What this does not tell you',
    'class="how fold"',
    'class="zones advisories fold"',
  ].map((marker) => html.indexOf(marker));
  assert.ok(order.every((at) => at >= 0), `all present: ${order}`);
  assert.deepEqual([...order].sort((a, b) => a - b), order);
  assert.doesNotMatch(html, /<details[^>]* open/);
  assert.equal(html.match(/Awareness only, not for flight decisions/g).length, 1);
});

test('the pinned bar names the verdict and the place, and starts hidden', async () => {
  stubFetch({
    '/api/gnss-integrity': gnssFeed,
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/drone-airspace': zoneFeed,
  });
  const html = await briefPlace(target);
  assert.match(html, /<button type="button" class="pin" hidden[^>]*>.*Caution · Tel Aviv<\/button>/);
});

test('a "Data as of" line says how fresh the weather, GNSS and advisories are', async () => {
  stubFetch({
    '/api/gnss-integrity': gnssFeed,
    '/api/aviation-weather/metar': { rows: metarRows },
    '/api/drone-airspace': zoneFeed,
  });
  const html = await briefPlace(target);
  assert.match(html, /Data as of: weather 10m ago \(LLBG\), GNSS &lt;1m ago, advisories checked \d{4}-\d{2}-\d{2}\./);
});

test('a failed feed reads unavailable in the "Data as of" line, never a time', async () => {
  stubFetch({});
  const html = await briefPlace(target);
  assert.match(html, /Data as of: weather unavailable, GNSS unavailable, advisories checked/);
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

test('the old brief dims while a new one loads', async () => {
  // UX review 2026-12-13: the old verdict stayed fully visible under "Fetching live data...".
  const { readFileSync } = await import('node:fs');
  const page = readFileSync(new URL('./page.js', import.meta.url), 'utf8');
  assert.match(page, /result\.setAttribute\('aria-busy', 'true'\)/);
  assert.match(page, /result\.removeAttribute\('aria-busy'\)/);
  const css = readFileSync(new URL('./briefing.css', import.meta.url), 'utf8');
  assert.match(css, /#result\[aria-busy='true'\] \{[^}]*opacity: 0\.4;/);
});
