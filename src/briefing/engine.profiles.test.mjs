import assert from 'node:assert/strict';
import test from 'node:test';
import { assessBriefing } from './engine.js';

const NOW = Date.parse('2026-11-22T12:00:00Z');
const HOUR = 3_600_000;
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
  distanceKm: 12,
  observedAt: NOW - 20 * 60_000,
  windKt: 6,
  gustKt: null,
  visibilityM: 10 * SM,
  visibilityAtLeast: true,
  ceilingFt: null,
  flightCategory: 'VFR',
  raw: 'METAR LLBG 221140Z 24006KT CAVOK 20/10 Q1015',
  ...over,
});
const run = (over = {}) =>
  assessBriefing({
    now: NOW,
    altitudeM: 100,
    gnss: gnss(),
    weather: metar(),
    aircraft: 'small-quad',
    ...over,
  });
const ids = (b) => b.reasons.map((r) => r.id);

test('small quad: 15 kt is CAUTION, 20 kt is NO-GO', () => {
  assert.equal(run({ weather: metar({ windKt: 13 }) }).verdict, 'GO');
  assert.equal(run({ weather: metar({ windKt: 15 }) }).verdict, 'CAUTION');
  assert.equal(run({ weather: metar({ windKt: 20 }) }).verdict, 'NO-GO');
});

test('FPV is stricter on sustained wind: 18 kt is NO-GO where a large multirotor is CAUTION', () => {
  assert.equal(run({ aircraft: 'fpv', weather: metar({ windKt: 18 }) }).verdict, 'NO-GO');
  assert.equal(run({ aircraft: 'large-multirotor', weather: metar({ windKt: 18 }) }).verdict, 'CAUTION');
});

test('gust limits follow the class', () => {
  const w = (g) => metar({ windKt: 8, gustKt: g });
  assert.equal(run({ aircraft: 'small-fixed-wing', weather: w(17) }).verdict, 'GO');
  assert.equal(run({ aircraft: 'small-fixed-wing', weather: w(18) }).verdict, 'CAUTION');
  assert.equal(run({ aircraft: 'small-fixed-wing', weather: w(24) }).verdict, 'NO-GO');
  assert.equal(run({ aircraft: 'fpv', weather: w(20) }).verdict, 'NO-GO');
});

test('high GNSS interference is only CAUTION for FPV and NO-GO for the others', () => {
  const high = gnss({ level: 'high', percent: 14, degraded: 6 });
  const fpv = run({ aircraft: 'fpv', gnss: high });
  assert.equal(fpv.verdict, 'CAUTION');
  const reason = fpv.reasons.find((r) => r.id === 'gnss-high');
  assert.equal(reason.severity, 'caution');
  assert.match(reason.text, /without GNSS/);
  for (const id of ['small-quad', 'large-multirotor', 'small-fixed-wing', 'large-uav'])
    assert.equal(run({ aircraft: id, gnss: high }).verdict, 'NO-GO', id);
});

test('medium GNSS interference stays CAUTION for every class', () => {
  const medium = gnss({ level: 'medium', percent: 5, degraded: 2 });
  for (const id of ['fpv', 'small-quad', 'large-uav'])
    assert.equal(run({ aircraft: id, gnss: medium }).verdict, 'CAUTION', id);
});

test('no class, or an unknown class, keeps the legacy small-drone rules', () => {
  const legacy = assessBriefing({ now: NOW, altitudeM: 100, gnss: gnss(), weather: metar({ windKt: 13 }) });
  assert.equal(legacy.verdict, 'CAUTION', 'legacy caution is 12 kt');
  assert.equal(legacy.aircraft, null);
  const unknown = run({ aircraft: 'mystery', weather: metar({ windKt: 13 }) });
  assert.equal(unknown.verdict, 'CAUTION');
  assert.equal(unknown.aircraft, null);
});

test('a class briefing names the class in its reasons and says the limits are illustrative', () => {
  const b = run({ weather: metar({ windKt: 21 }) });
  const r = b.reasons.find((x) => x.id === 'wind-no-go');
  assert.match(r.text, /Small quad/);
  assert.match(b.notices.join(' '), /illustrative/i);
  assert.match(b.notices.join(' '), /not manufacturer or regulatory/i);
  assert.equal(b.aircraft.id, 'small-quad');
  assert.equal(b.aircraft.name, 'Small quad');
  assert.deepEqual(b.aircraft.limits.wind, { cautionKt: 14, noGoKt: 20 });
  assert.deepEqual(b.aircraft.limits.gust, { cautionKt: 17, noGoKt: 23 });
});

test('the gauge reports the observed wind and gust against the class limits', () => {
  const b = run({ weather: metar({ windKt: 9, gustKt: 14 }) });
  assert.deepEqual(b.gauge.wind, { nowKt: 9, forecastMaxKt: null, cautionKt: 14, noGoKt: 20 });
  assert.deepEqual(b.gauge.gust, { nowKt: 14, forecastMaxKt: null, cautionKt: 17, noGoKt: 23 });
});

test('the gauge carries the forecast maximum from the outlook', () => {
  const hours = [4, 9, 6].map((s, i) => ({
    time: NOW + i * HOUR,
    heights: [10, 80, 120, 180].map((heightM) => ({ heightM, speedKt: s, dirDeg: 200 })),
    gust10Kt: i === 1 ? 12 : 5,
  }));
  const b = run({ outlook: { wind: { icao: 'LLBG', distanceKm: 10, hours }, taf: null } });
  assert.equal(b.gauge.wind.forecastMaxKt, 9);
  assert.equal(b.gauge.gust.forecastMaxKt, 12);
});

test('missing wind is null on the gauge, never zero', () => {
  const b = run({ weather: metar({ windKt: null, gustKt: null }) });
  assert.equal(b.gauge.wind.nowKt, null);
  assert.equal(b.gauge.gust.nowKt, null);
});

test('no usable weather gives a null gauge reading, not a stale one', () => {
  const far = run({ weather: metar({ distanceKm: 200, windKt: 30 }) });
  assert.equal(far.gauge.wind.nowKt, null);
  const old = run({ weather: metar({ observedAt: NOW - 5 * HOUR, windKt: 30 }) });
  assert.equal(old.gauge.wind.nowKt, null);
  assert.equal(run({ weather: null }).gauge.wind.nowKt, null);
});

test('forecast reasons use the class limits and stay capped at CAUTION', () => {
  const hours = Array.from({ length: 7 }, (_, i) => ({
    time: NOW + i * HOUR,
    heights: [10, 80, 120, 180].map((heightM) => ({ heightM, speedKt: 16, dirDeg: 200 })),
    gust10Kt: 0,
  }));
  const wind = { icao: 'LLBG', distanceKm: 10, hours };
  const fpv = run({ aircraft: 'fpv', outlook: { wind, taf: null } });
  assert.ok(ids(fpv).includes('forecast-wind-caution'));
  assert.ok(fpv.reasons.filter((r) => r.component === 'forecast').every((r) => r.severity !== 'no-go'));
  const lg = run({ aircraft: 'large-multirotor', outlook: { wind, taf: null } });
  assert.ok(ids(lg).includes('forecast-wind-caution'));
  const quiet = run({ aircraft: 'small-fixed-wing', outlook: { wind: { ...wind, hours: hours.map((h) => ({ ...h, heights: h.heights.map((x) => ({ ...x, speedKt: 13 })) })) }, taf: null } });
  assert.ok(ids(quiet).includes('forecast-wind-ok'));
});
