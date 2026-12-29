import assert from 'node:assert/strict';
import test from 'node:test';
import { assessBriefing } from './engine.js';
import { conditionTiles } from './levels.js';

// Far from every METAR station, the wind and gust tiles fall back to the model's
// current hour. It is a model estimate, never an observation, capped at CAUTION.

const NOW = Date.parse('2026-11-22T12:00:00Z');
const HOUR = 3_600_000;
const SM = 1609.344;

const gnss = {
  coverage: 'observed',
  aircraft: 20,
  degraded: 1,
  percent: 0,
  level: 'low',
  ageMs: 30_000,
};
const farMetar = {
  icao: 'LLBG',
  name: 'Tel Aviv/Ben Gurion',
  distanceKm: 200,
  observedAt: NOW - 20 * 60_000,
  windKt: 6,
  gustKt: null,
  visibilityM: 10 * SM,
  visibilityAtLeast: true,
  ceilingFt: null,
  flightCategory: 'VFR',
  raw: 'METAR LLBG 221140Z 24006KT CAVOK 20/10 Q1015',
};
const nearMetar = { ...farMetar, distanceKm: 12 };

const modelWind = ({ speed10 = 15, gust = 18, startHours = 0, distanceKm = 30 } = {}) => ({
  icao: 'GRID 31.3N 35.0E',
  distanceKm,
  hours: [0, 1, 2].map((i) => ({
    time: NOW + (startHours + i) * HOUR,
    heights: [
      { heightM: 10, speedKt: speed10, dirDeg: 200 },
      { heightM: 120, speedKt: speed10 + 6, dirDeg: 200 },
    ],
    gust10Kt: gust,
  })),
});

const brief = (over = {}) =>
  assessBriefing({
    now: NOW,
    altitudeM: 120,
    aircraft: 'small-quad', // wind caution 14 kt, no-go 20 kt; gust 17 / 23
    gnss,
    weather: farMetar,
    outlook: { wind: modelWind(), taf: null },
    ...over,
  });
const ids = (b) => b.reasons.map((r) => r.id);
const tiles = (b) => Object.fromEntries(conditionTiles(b).map((t) => [t.id, t]));

test('no station near: strong model wind is a CAUTION reason labelled as a model estimate', () => {
  const b = brief();
  const r = b.reasons.find((x) => x.id === 'wind-model-caution');
  assert.ok(r);
  assert.equal(r.severity, 'caution');
  assert.match(r.text, /model estimate/i);
  assert.match(r.text, /not an observation/i);
  assert.ok(ids(b).includes('weather-no-data'), 'the missing observation is still reported');
});

test('a model estimate never reaches NO-GO, even for a gale', () => {
  const b = brief({ outlook: { wind: modelWind({ speed10: 40, gust: 55 }), taf: null } });
  assert.equal(b.verdict, 'CAUTION');
  assert.ok(b.reasons.every((r) => r.severity !== 'no-go'));
  assert.equal(tiles(b).wind.severity, 'caution');
  assert.equal(tiles(b).gust.severity, 'caution');
});

test('light model wind is OK, with the same label', () => {
  const b = brief({ outlook: { wind: modelWind({ speed10: 4, gust: 6 }), taf: null } });
  const r = b.reasons.find((x) => x.id === 'wind-model-ok');
  assert.ok(r);
  assert.match(r.text, /model estimate/i);
});

test('an observation near the spot wins: no model reason, no model reading', () => {
  const b = brief({ weather: nearMetar });
  assert.ok(!ids(b).some((id) => id.startsWith('wind-model')));
  assert.equal(b.conditions.modelWind, null);
});

test('no outlook, a far grid point, or only future hours: no model reason', () => {
  for (const outlook of [
    null,
    { wind: modelWind({ distanceKm: 100 }), taf: null },
    { wind: modelWind({ startHours: 1 }), taf: null },
  ]) {
    const b = brief({ outlook });
    assert.ok(!ids(b).some((id) => id.startsWith('wind-model')), JSON.stringify(outlook)?.slice(0, 40));
    assert.equal(b.conditions.modelWind, null);
  }
});

test('missing model values are no data, never calm', () => {
  const wind = modelWind();
  wind.hours[0].heights = [{ heightM: 120, speedKt: 9, dirDeg: 200 }];
  wind.hours[0].gust10Kt = null;
  const b = brief({ outlook: { wind, taf: null } });
  assert.equal(b.conditions.modelWind, null);
  assert.equal(tiles(b).wind.word, 'NO DATA');
});

test('tiles: wind and gusts show the model estimate with a clear label; visibility and ceiling stay NO DATA', () => {
  const t = tiles(brief());
  assert.equal(t.wind.word, 'HIGH');
  assert.match(t.wind.label, /model estimate/);
  assert.match(t.wind.detail, /15 kt/);
  assert.match(t.wind.detail, /model estimate/i);
  assert.equal(t.gust.word, 'HIGH');
  assert.match(t.gust.label, /model estimate/);
  assert.match(t.gust.detail, /18 kt/);
  assert.equal(t.visibility.word, 'NO DATA');
  assert.equal(t.ceiling.word, 'NO DATA');
});

test('the observed wind tile is unchanged when a station is near', () => {
  const t = tiles(brief({ weather: nearMetar }));
  assert.equal(t.wind.label, 'Wind');
  assert.doesNotMatch(t.wind.detail, /model/i);
});

test('no GNSS and no station but a model caution: CAUTION with partial data, never NO DATA', () => {
  // UX review 2026-12-13: over the sea the title said "No data" above two CAUTION reasons.
  const b = brief({ gnss: null });
  assert.equal(b.verdict, 'CAUTION');
  assert.equal(b.partialData, true);
});

test('no GNSS, no station and nothing else raised: still NO DATA', () => {
  const b = brief({ gnss: null, outlook: { wind: modelWind({ speed10: 4, gust: 6 }), taf: null } });
  assert.equal(b.verdict, 'NO DATA');
  assert.equal(b.partialData, false);
});

test('a full brief is not partial', () => {
  assert.equal(brief({ weather: nearMetar }).partialData, false);
});
