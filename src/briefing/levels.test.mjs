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
  raw: 'METAR LLBG 221140Z 24006KT CAVOK 20/10 Q1015',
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

test('cloud ceiling reads NO LOW CLOUD, WELL ABOVE, CLOSE or TOO LOW against the planned altitude', () => {
  // Not "CLEAR": in green next to the other checks it read as "airspace clear"
  // (UX review 2026-12-13).
  assert.equal(tiles().ceiling.word, 'NO LOW CLOUD');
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
    'WELL ABOVE',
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
  assert.equal(tiles({ altitudeM: 120 }).wind.label, 'Wind');
  assert.equal(tiles({ altitudeM: 1000 }).wind.label, 'Wind at ground');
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
  assert.match(t.label, /799 m/);
  assert.match(t.label, /forecast/);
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

// Issue 17: the GNSS tile follows the map's recency look, as the reason does.
const H = 3_600_000;
const live = (look, flaggedAgoMs, over = {}) =>
  gnss({ aircraft: 200, degraded: 3, percent: 1, look, flaggedAgoMs, ...over });

test('GNSS tile: flagged within 3 h shows the 24 h share level, as the map does (issue 56)', () => {
  const t = tiles({ gnss: live('recent', H, { level: 'medium', percent: 15 }) }).gnss;
  assert.equal(t.word, 'MEDIUM');
  assert.equal(t.level, 'medium');
  assert.equal(t.severity, 'caution');
  assert.match(t.detail, /flagged 60m ago/);
});

test('GNSS tile: flagged 6 m ago at a low 24 h share is LOW and a caution, not NO-GO (issue 56)', () => {
  const t = tiles({ aircraft: 'small-quad', gnss: live('recent', 6 * 60_000) }).gnss;
  assert.equal(t.word, 'LOW');
  assert.equal(t.level, 'low');
  assert.equal(t.severity, 'caution');
  assert.match(t.lines.join(' '), /Last 3 h: low indicators/);
});

test('GNSS tile: flagged earlier, no aircraft since, is a caution and never clear', () => {
  const t = tiles({ gnss: live('earlier-unseen', 5 * H) }).gnss;
  assert.equal(t.word, 'NO DATA SINCE');
  assert.equal(t.severity, 'caution');
  assert.match(t.detail, /flagged 5h ago/);
});

test('GNSS tile: flagged earlier, normal since, is EARLIER and ok', () => {
  const t = tiles({ gnss: live('earlier-cleared', 5 * H) }).gnss;
  assert.equal(t.word, 'EARLIER');
  assert.equal(t.severity, 'ok');
  assert.match(t.detail, /flagged 5h ago/);
});

test('GNSS tile: never flagged is LOW even at a medium 24 h level; thin is THIN DATA', () => {
  assert.equal(tiles({ gnss: live('normal', null, { level: 'medium', percent: 4 }) }).gnss.word, 'LOW');
  const thin = tiles({ gnss: live('sparse', null, { coverage: 'sparse', aircraft: 3 }) }).gnss;
  assert.equal(thin.word, 'THIN DATA');
  assert.equal(thin.severity, 'caution');
});

test('GNSS is the first tile', () => {
  assert.equal(Object.keys(tiles())[0], 'gnss');
});

test('GNSS tile: a recent high share is HIGH and red, also for a class that only gets a caution', () => {
  for (const [aircraft, severity] of [['small-quad', 'no-go'], ['fpv', 'caution']]) {
    const t = tiles({ aircraft, gnss: live('recent', H, { level: 'high', percent: 30 }) }).gnss;
    assert.equal(t.word, 'HIGH');
    assert.equal(t.level, 'high');
    assert.equal(t.severity, severity);
  }
});

test('GNSS tile: a recent flag with no level invents none', () => {
  const t = tiles({ gnss: live('recent', H, { level: undefined }) }).gnss;
  assert.equal(t.word, 'FLAGGED');
  assert.equal(t.level, undefined);
});

test('GNSS tile: thin, unseen since and no data are never a LOW or coloured level', () => {
  const cases = [
    live('sparse', null, { coverage: 'sparse', aircraft: 3 }),
    live('earlier-unseen', 5 * H),
    gnss({ aircraft: 3, coverage: 'sparse' }),
    gnss({ aircraft: 0, coverage: 'no-data' }),
    null,
  ];
  for (const g of cases) {
    const t = tiles({ gnss: g }).gnss;
    assert.notEqual(t.word, 'LOW');
    assert.equal(t.level, undefined);
    assert.match(t.lines.join(' '), /Interference indicators, not a diagnosis\./);
  }
  assert.match(tiles({ gnss: null }).gnss.lines.join(' '), /Not the same as clear/);
});

test('GNSS tile: low and the older 24 h levels carry their level', () => {
  assert.equal(tiles({ gnss: live('normal', null) }).gnss.level, 'low');
  assert.equal(tiles().gnss.level, 'low');
  assert.equal(tiles({ gnss: gnss({ level: 'high', percent: 30 }) }).gnss.level, 'high');
});

test('GNSS tile lines: aircraft, low accuracy, share, and last 3 h against earlier', () => {
  const lines = (g) => tiles({ gnss: g }).gnss.lines.join(' | ');
  const recent = lines(live('recent', H, { level: 'high' }));
  assert.match(recent, /200 aircraft in 24 h, 3 with low accuracy/);
  assert.match(recent, /1% \(one aircraft discounted\)/);
  assert.match(recent, /Last 3 h: high indicators/);
  assert.match(lines(live('earlier-cleared', 5 * H)), /Last 3 h: not flagged\. Earlier in 24 h: flagged, normal reports since/);
  assert.match(lines(live('earlier-unseen', 5 * H)), /Earlier in 24 h: flagged, no aircraft since/);
  assert.match(lines(live('normal', null)), /Last 3 h: not flagged\. Earlier in 24 h: not flagged/);
});
