// A safety page must never say Go, or "No problems found", because data is
// missing, partial or old (issue 110).
import assert from 'node:assert/strict';
import test from 'node:test';
import { assessBriefing } from './engine.js';
import { conditionTiles } from './levels.js';
import { renderBriefing } from './render.js';
import { zoneInfoAround } from './zoneInfo.js';

const NOW = Date.parse('2026-11-22T12:00:00Z');
const HOUR = 3_600_000;
const SM = 1609.344;

const gnss = (over = {}) => ({
  coverage: 'observed',
  aircraft: 20,
  degraded: 0,
  percent: 0,
  level: 'low',
  ageMs: 30_000,
  look: 'normal',
  flaggedAgoMs: null,
  ...over,
});
const metar = (over = {}) => ({
  icao: 'LLBG',
  distanceKm: 12,
  observedAt: NOW - 20 * 60_000,
  windKt: 6,
  gustKt: null,
  visibilityM: 10 * SM,
  visibilityAtLeast: true,
  ceilingFt: null,
  skyKnown: true,
  flightCategory: 'VFR',
  raw: 'METAR LLBG 221140Z 24006KT CAVOK 20/10 Q1015',
  ...over,
});
const hour = (i, over = {}) => ({
  time: NOW + i * HOUR,
  heights: [10, 80, 120, 180].map((heightM) => ({ heightM, speedKt: 5 })),
  gust10Kt: 7,
  ...over,
});
const windFc = (hours = Array.from({ length: 7 }, (_, i) => hour(i))) => ({
  icao: 'LLBG',
  distanceKm: 12,
  hours,
});
const period = (over = {}) => ({
  from: NOW - HOUR,
  to: NOW + 20 * HOUR,
  change: null,
  ceilingFt: null,
  flightCategory: 'VFR',
  raw: 'METAR LLBG 221140Z 24006KT CAVOK 20/10 Q1015',
  ...over,
});
const tafFc = (over = {}) => ({
  icao: 'LLBG',
  distanceKm: 12,
  validFrom: NOW - HOUR,
  validTo: NOW + 20 * HOUR,
  periods: [period()],
  ...over,
});

const run = (over = {}) =>
  assessBriefing({
    now: NOW,
    altitudeM: 120,
    gnss: gnss(),
    weather: metar(),
    outlook: { rain: rainFc(), wind: windFc(), taf: tafFc() },
    zones: [],
    zoneStatus: 'none',
    ...over,
  });
const page = (brief) => renderBriefing(brief, { lat: 32, lon: 35 });
const tile = (brief, id) => conditionTiles(brief).find((x) => x.id === id);
// A dry forecast for the spot, so nothing here is missing but what a test leaves out.
const rainFc = () =>
  Array.from({ length: 12 }, (_, i) => ({
    from: NOW + (i - 1) * HOUR,
    to: NOW + i * HOUR,
    mm: 0,
    chance: 5,
    code: 1,
  }));
const ids = (b) => b.reasons.map((r) => r.id);
const ALL_FINE = /No problems found\./;

test('complete data is GO with "No problems found"', () => {
  const b = run();
  assert.equal(b.verdict, 'GO');
  assert.deepEqual(b.unchecked, []);
  assert.match(page(b), ALL_FINE);
});

for (const [name, over, id] of [
  ['no visibility value', { visibilityM: null }, 'visibility-no-data'],
  [
    'no sky information',
    { skyKnown: false, ceilingFt: null },
    'ceiling-no-data',
  ],
  [
    'a high ceiling under a layer of unknown height',
    { skyKnown: false, ceilingFt: 20_000 },
    'ceiling-no-data',
  ],
  ['a gust but no sustained wind', { windKt: null, gustKt: 3 }, 'wind-no-data'],
  ['no wind at all', { windKt: null, gustKt: null }, 'wind-no-data'],
  ['no observation time', { observedAt: undefined }, 'weather-no-data'],
  ['a time a day ahead', { observedAt: NOW + 24 * HOUR }, 'weather-no-data'],
]) {
  test(`a report with ${name} is CAUTION, never GO`, () => {
    const b = run({ weather: metar(over) });
    assert.equal(b.verdict, 'CAUTION');
    assert.ok(ids(b).includes(id), ids(b).join());
    assert.doesNotMatch(page(b), ALL_FINE);
    assert.doesNotMatch(page(b), /NaN/);
  });
}

test('a missing visibility or sky reading says which, and its tile says no data', () => {
  const b = run({ weather: metar({ visibilityM: null, skyKnown: false }) });
  assert.match(page(b), /Visibility: no data\./);
  assert.match(page(b), /Cloud ceiling: no data\./);
  assert.equal(tile(b, 'visibility').word, 'NO DATA');
  assert.equal(tile(b, 'ceiling').word, 'NO DATA');
});

test('a known low ceiling is still NO-GO when another layer has no height', () => {
  const b = run({ weather: metar({ skyKnown: false, ceilingFt: 600 }) });
  assert.equal(b.verdict, 'NO-GO');
});

test('a strong gust with no sustained wind still counts', () => {
  const b = run({ weather: metar({ windKt: null, gustKt: 30 }) });
  assert.equal(b.verdict, 'NO-GO');
});

for (const [name, outlook, said] of [
  ['both forecast feeds failed', null, /No wind forecast[\s\S]*No TAF/],
  ['no wind forecast', { wind: null, taf: tafFc() }, /No wind forecast/],
  ['no TAF', { wind: windFc(), taf: null }, /No TAF is used/],
  [
    'an expired TAF',
    { wind: windFc(), taf: tafFc({ validTo: NOW - 1 }) },
    /No TAF is used/,
  ],
  [
    'a TAF that ends before the six hours do',
    { wind: windFc(), taf: tafFc({ validTo: NOW + 2 * HOUR }) },
    /Forecast \(next 6 hours\): TAF, no data\./,
  ],
  [
    'a TAF that has not started yet',
    { wind: windFc(), taf: tafFc({ validFrom: NOW + HOUR }) },
    /TAF, no data\./,
  ],
  [
    'a TAF with no visibility in its main period',
    {
      wind: windFc(),
      taf: tafFc({ periods: [period({ flightCategory: null })] }),
    },
    /TAF, no data\./,
  ],
  [
    'a wind forecast that stops after two hours',
    { wind: windFc([hour(0), hour(1)]), taf: tafFc() },
    /Wind at plan altitude, no data\.[\s\S]*Gusts, no data\./,
  ],
  [
    'a wind forecast with no speed at the planned height',
    {
      wind: windFc(
        Array.from({ length: 7 }, (_, i) => hour(i, { heights: [] })),
      ),
      taf: tafFc(),
    },
    /Wind at plan altitude, no forecast at this altitude\./,
  ],
  [
    'a wind forecast with no gusts',
    {
      wind: windFc(
        Array.from({ length: 7 }, (_, i) => hour(i, { gust10Kt: null })),
      ),
      taf: tafFc(),
    },
    /Gusts, no data\./,
  ],
]) {
  test(`${name}: the verdict stays, but never "No problems found"`, () => {
    const b = run({ outlook });
    // Owner's open decision (issue 110): a forecast gap alone does not move GO.
    assert.equal(b.verdict, 'GO');
    const html = page(b);
    assert.doesNotMatch(html, ALL_FINE);
    assert.match(html.split('id="why"')[1].split('</section>')[0], said);
  });
}

test('a forecast with holes never claims to stay within limits', () => {
  const b = run({
    outlook: { rain: rainFc(),
      wind: windFc([hour(0)]),
      taf: tafFc({ validTo: NOW + HOUR }),
    },
  });
  assert.ok(!ids(b).includes('forecast-wind-ok'));
  assert.ok(!ids(b).includes('forecast-conditions-ok'));
});

test('a change group without visibility does not make a TAF partial', () => {
  const taf = tafFc({
    periods: [period(), period({ change: 'TEMPO', flightCategory: null })],
  });
  assert.deepEqual(run({ outlook: { rain: rainFc(), wind: windFc(), taf } }).unchecked, []);
});

for (const [name, ageMs] of [
  ['four hours old', 4 * HOUR],
  ['of unknown age', NaN],
]) {
  test(`a clean GNSS answer ${name} is CAUTION, not GO`, () => {
    const b = run({ gnss: gnss({ ageMs }) });
    assert.equal(b.verdict, 'CAUTION');
    assert.ok(ids(b).includes('gnss-no-data'));
    assert.equal(tile(b, 'gnss').word, 'NO DATA');
    assert.doesNotMatch(page(b), ALL_FINE);
  });
}

test('an old GNSS answer that had flagged indicators keeps its warning', () => {
  const b = run({
    gnss: gnss({
      ageMs: 5 * HOUR,
      look: 'earlier-unseen',
      flaggedAgoMs: 6 * HOUR,
    }),
  });
  assert.ok(ids(b).includes('gnss-earlier-unseen'));
});

test('a GNSS window still filling never gives "No problems found"', () => {
  const b = run({ gnss: gnss({ filling: true, filledMs: 2.5 * HOUR }) });
  assert.equal(b.verdict, 'GO');
  assert.match(page(b), /Window still filling: 2\.5 of 24 h\./);
  assert.doesNotMatch(page(b), ALL_FINE);
});

test('an empty zone list is missing data, not "no zone"', () => {
  assert.equal(zoneInfoAround([], 31.6, 34.9).status, 'unavailable');
  assert.equal(zoneInfoAround([], 33.5, 36.3).status, 'no-data');
});

test('a slow device clock does not throw a fresh report away', () => {
  const b = run({ weather: metar({ observedAt: NOW + 10 * 60_000 }) });
  assert.equal(b.verdict, 'GO');
});

test('old GNSS data is called old, never an unavailable feed or no aircraft', () => {
  const b = run({ gnss: gnss({ ageMs: 4 * HOUR }) });
  const html = page(b);
  assert.match(html, /more than 3 hours old or undated/);
  assert.doesNotMatch(html, /feed is unavailable|No aircraft data/);
  assert.equal(tile(b, 'gnss').detail, 'feed 240 min old');
});

test('a spot with no aircraft for hours says so and keeps its verdict (issue 137)', () => {
  const at = (observedAgoMs, over = {}) =>
    run({ gnss: gnss({ observedAgoMs, ...over }) });
  const line = /No aircraft seen here in the last 6 h\./;

  const old = at(6.4 * HOUR);
  assert.equal(old.verdict, 'GO');
  assert.match(page(old), line);
  assert.doesNotMatch(page(old), /No problems found/);
  assert.doesNotMatch(page(old), /no signal/i);
  assert.ok(conditionTiles(old)[0].lines.some((l) => line.test(l)));

  // Seen recently, or an answer without the time: no extra line.
  for (const ago of [0, 3 * HOUR - 1, null, undefined]) {
    const brief = at(ago);
    assert.equal(brief.verdict, 'GO');
    assert.doesNotMatch(page(brief), /No aircraft seen/);
    assert.match(page(brief), /No problems found/);
  }
  assert.match(page(at(3 * HOUR)), /No aircraft seen here in the last 3 h\./);

  // Under another warning the GNSS tile still names it.
  const windy = run({
    gnss: gnss({ observedAgoMs: 6.4 * HOUR }),
    weather: metar({ windKt: 16 }),
  });
  assert.equal(windy.verdict, 'CAUTION');
  assert.match(page(windy), line);
});
