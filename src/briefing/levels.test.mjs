import assert from 'node:assert/strict';
import test from 'node:test';
import { assessBriefing } from './engine.js';
import { conditionTiles } from './levels.js';

const NOW = Date.parse('2026-11-22T12:00:00Z');
const SM = 1609.344;
const gnss = (over = {}) => ({
  coverage: 'observed',
  aircraft: 20,
  degraded: 1,
  percent: 0,
  level: 'low',
  ageMs: 30_000,
  ...over,
});
const metar = (over = {}) => ({
  icao: 'LLBG',
  name: 'Tel Aviv/Ben Gurion',
  distanceKm: 12,
  observedAt: NOW - 20 * 60_000,
  windKt: 6,
  gustKt: null,
  visibilityM: 10 * SM,
  visibilityAtLeast: true,
  ceilingFt: null,
  flightCategory: 'VFR',
  ...over,
});
const tiles = (over = {}) => {
  const brief = assessBriefing({
    now: NOW,
    altitudeM: 120,
    aircraft: 'small-quad', // wind caution 14 kt, no-go 20 kt; gust 17 / 23
    gnss: gnss(),
    weather: metar(),
    ...over,
  });
  return Object.fromEntries(conditionTiles(brief).map((t) => [t.id, t]));
};

test('wind is LOW, MEDIUM or HIGH for the chosen class, with the number small', () => {
  assert.equal(tiles({ weather: metar({ windKt: 3 }) }).wind.word, 'LOW');
  assert.equal(tiles({ weather: metar({ windKt: 8 }) }).wind.word, 'MEDIUM');
  assert.equal(tiles({ weather: metar({ windKt: 15 }) }).wind.word, 'HIGH');
  const w = tiles({ weather: metar({ windKt: 8 }) }).wind;
  assert.equal(w.detail, '8 kt');
  assert.match(w.limit, /caution 14 kt/);
});

test('the same wind reads differently for a class with a lower limit', () => {
  assert.equal(
    tiles({ aircraft: 'fpv', weather: metar({ windKt: 12 }) }).wind.word,
    'HIGH',
  );
  assert.equal(
    tiles({ aircraft: 'large-multirotor', weather: metar({ windKt: 12 }) }).wind
      .word,
    'MEDIUM',
  );
});

test('wind over the no-go limit is HIGH and marked over the limit', () => {
  const w = tiles({ weather: metar({ windKt: 24 }) }).wind;
  assert.equal(w.word, 'HIGH');
  assert.equal(w.severity, 'no-go');
});

test('missing wind is NO DATA, never LOW', () => {
  const w = tiles({ weather: null }).wind;
  assert.equal(w.word, 'NO DATA');
  assert.equal(w.severity, 'no-data');
  assert.equal(
    tiles({ weather: metar({ windKt: null }) }).wind.word,
    'NO DATA',
  );
});

test('a reported 0 kt is real calm: LOW', () => {
  assert.equal(tiles({ weather: metar({ windKt: 0 }) }).wind.word, 'LOW');
});

test('gusts follow the gust limits; none reported is said so', () => {
  assert.equal(tiles({ weather: metar({ gustKt: 20 }) }).gust.word, 'HIGH');
  assert.equal(tiles({ weather: metar({ gustKt: 6 }) }).gust.word, 'LOW');
  assert.equal(
    tiles({ weather: metar({ gustKt: null }) }).gust.detail,
    'none reported',
  );
});

test('visibility reads GOOD, REDUCED or POOR, with miles', () => {
  assert.equal(tiles().visibility.word, 'GOOD');
  assert.equal(
    tiles({ weather: metar({ visibilityM: 4 * SM, visibilityAtLeast: false }) })
      .visibility.word,
    'REDUCED',
  );
  assert.equal(
    tiles({ weather: metar({ visibilityM: 2 * SM, visibilityAtLeast: false }) })
      .visibility.word,
    'POOR',
  );
  assert.match(tiles().visibility.detail, /^10\+? mi$|^at least 10\.0 mi$|10/);
});

test('cloud ceiling reads CLEAR, CLOSE or TOO LOW against the planned altitude', () => {
  assert.equal(tiles().ceiling.word, 'CLEAR');
  // plan 120 m = 394 ft
  assert.equal(
    tiles({ weather: metar({ ceilingFt: 1200 }) }).ceiling.word,
    'CLOSE',
  );
  assert.equal(
    tiles({ weather: metar({ ceilingFt: 600 }) }).ceiling.word,
    'TOO LOW',
  );
  assert.equal(
    tiles({ weather: metar({ ceilingFt: 8000 }) }).ceiling.word,
    'CLEAR',
  );
});

test('GNSS interference is LOW, MEDIUM, HIGH, or NO DATA', () => {
  assert.equal(tiles().gnss.word, 'LOW');
  assert.equal(
    tiles({ gnss: gnss({ level: 'medium', percent: 5 }) }).gnss.word,
    'MEDIUM',
  );
  assert.equal(
    tiles({ gnss: gnss({ level: 'high', percent: 30 }) }).gnss.word,
    'HIGH',
  );
  assert.equal(tiles({ gnss: null }).gnss.word, 'NO DATA');
  assert.match(
    tiles({ gnss: gnss({ level: 'high', percent: 30 }) }).gnss.detail,
    /30%/,
  );
});

test('every tile has a label, a word, a detail and a severity', () => {
  for (const t of Object.values(tiles())) {
    for (const k of ['label', 'word', 'detail', 'severity'])
      assert.ok(typeof t[k] === 'string' && t[k].length > 0, `${t.id} ${k}`);
  }
});

test('stale weather is NO DATA for the weather tiles, not the old numbers', () => {
  const t = tiles({
    weather: metar({ observedAt: NOW - 3 * 3_600_000, windKt: 3 }),
  });
  assert.equal(t.wind.word, 'NO DATA');
  assert.equal(t.visibility.word, 'NO DATA');
});

test('above 180 m the wind tile says it is the ground reading', () => {
  assert.equal(tiles({ altitudeM: 120 }).wind.label, 'WIND');
  assert.equal(tiles({ altitudeM: 1000 }).wind.label, 'WIND AT GROUND');
});

const HOUR = 3_600_000;
const outlookWith = (byHeight) => ({
  wind: {
    icao: 'LLBG',
    distanceKm: 12,
    hours: [0, 1].map((i) => ({
      time: NOW + i * HOUR,
      heights: Object.entries(byHeight).map(([h, s]) => ({
        heightM: Number(h),
        speedKt: s,
        dirDeg: 200,
      })),
      gust10Kt: null,
    })),
  },
});

test('a forecast tile gives the wind at the planned altitude, from the nearest level', () => {
  const t = tiles({
    altitudeM: 1000,
    outlook: outlookWith({ 10: 4, 799: 16, 1519: 30 }),
  }).windAloft;
  assert.equal(t.word, 'HIGH');
  assert.match(t.label, /799 M/);
  assert.match(t.label, /FORECAST/);
  assert.equal(t.detail, '16 kt');
});

test('with no forecast at that altitude the forecast tile is NO DATA', () => {
  const t = tiles({
    altitudeM: 6000,
    outlook: outlookWith({ 10: 4, 799: 4 }),
  }).windAloft;
  assert.equal(t.word, 'NO DATA');
  assert.equal(tiles().windAloft.word, 'NO DATA');
});
