import assert from 'node:assert/strict';
import test from 'node:test';
import { assessBriefing } from './engine.js';
import { conditionTiles } from './levels.js';
import { AIRCRAFT_PROFILES } from './profiles.js';
import { rainFromMetar, rainIn, spotRain } from './rain.js';

const NOW = Date.parse('2026-12-28T15:00:00Z');
const HOUR = 3_600_000;
const report = (weather = '', tail = '') =>
  `METAR LLBG 281450Z 23011KT 9999 ${weather} SCT030 17/11 Q1016 ${tail}`;

const brief = (raw, { aircraft = 'small-quad', periods, observedAt, rain } = {}) =>
  assessBriefing({
    now: NOW,
    altitudeM: 120,
    aircraft,
    gnss: { coverage: 'observed', aircraft: 20, degraded: 1, percent: 0, level: 'low', ageMs: 30_000 },
    weather: {
      icao: 'LLBG', distanceKm: 12, observedAt: observedAt ?? NOW - 10 * 60_000,
      windKt: 5, gustKt: null, visibilityM: 16_000, visibilityAtLeast: true,
      ceilingFt: null, skyKnown: true, flightCategory: 'VFR', raw,
    },
    outlook: (periods || rain) && {
      wind: null,
      rain,
      taf: periods && { icao: 'LLBG', distanceKm: 12, validFrom: NOW - HOUR, validTo: NOW + 24 * HOUR, periods },
    },
  });
const period = (weather, from = 0, to = 6) => ({
  from: NOW + from * HOUR, to: NOW + to * HOUR, change: 'TEMPO', weather, ceilingFt: null, flightCategory: null,
});
const tile = (b) => conditionTiles(b).find((t) => t.id === 'rain');
const ids = (b) => b.reasons.map((r) => r.id);

test('weather codes are read for what falls, not for mist, dust or blown snow', () => {
  for (const [codes, kind] of [
    ['RA', 'rain'], ['-RA', 'rain'], ['+SHRA BR', 'rain'], ['DZ', 'rain'], ['UP', 'rain'], ['-RADZ', 'rain'],
    ['TS', 'storm'], ['TSRA', 'storm'], ['+TSRAGR', 'storm'], ['VCTS', 'storm'], ['RA VCTS', 'storm'],
    ['SN', 'ice'], ['RASN', 'ice'], ['FZRA', 'ice'], ['SHGR', 'ice'],
    ['VCSH', 'nearby'],
    ['BR', null], ['HZ', null], ['BLDU', null], ['BLSN', null], ['FZFG', null], ['VCFG', null], ['', null], [null, null],
  ])
    assert.equal(rainIn(codes), kind, String(codes));
});

// Real reports of 2026-12-28.
test('real reports: now, just ended, and the trend are kept apart', () => {
  assert.deepEqual(rainFromMetar('METAR OSDI 281400Z 21012KT 6000 RA SCT026 BKN030 10/08 Q1015'),
    { known: true, kind: 'rain', recent: false, trend: null });
  assert.deepEqual(rainFromMetar('METAR LLHA 281350Z AUTO 28009KT 9999 FEW022 17/11 Q1014 RERA RMK SCT065'),
    { known: true, kind: null, recent: true, trend: null });
  assert.deepEqual(rainFromMetar('METAR LLBG 281450Z 23011KT 9000 SCT030 BKN050 17/11 Q1016 TEMPO 7000 RA FEW025TCU BKN030'),
    { known: true, kind: null, recent: false, trend: 'rain' });
  assert.deepEqual(rainFromMetar('METAR LLER 281350Z AUTO 30008KT 270V330 CAVOK 21/01 Q1017 RMK FEW060'),
    { known: true, kind: null, recent: false, trend: null });
});

test('rain now: NO-GO for small classes, CAUTION for large; nothing worse stays GO', () => {
  const verdicts = Object.fromEntries(
    AIRCRAFT_PROFILES.map(({ id }) => [id, brief(report('-RA'), { aircraft: id }).verdict]),
  );
  assert.deepEqual(verdicts, {
    fpv: 'NO-GO', 'small-quad': 'NO-GO', 'large-multirotor': 'CAUTION',
    'small-fixed-wing': 'NO-GO', 'large-uav': 'CAUTION',
  });
  assert.equal(brief(report('RA'), { aircraft: null }).verdict, 'NO-GO');
  assert.equal(brief(report()).verdict, 'GO');
});

test('thunderstorm, snow, hail or freezing rain now is NO-GO for every class', () => {
  for (const { id } of AIRCRAFT_PROFILES)
    for (const code of ['TSRA', 'VCTS', 'SN', 'GR', 'FZRA'])
      assert.equal(brief(report(code), { aircraft: id }).verdict, 'NO-GO', `${id} ${code}`);
});

test('forecast rain and storms within 6 hours are CAUTION, never NO-GO', () => {
  for (const [weather, text] of [['TSRA BR', /thunderstorms/], ['-RA', /rain is possible/], ['SN', /snow/]]) {
    const b = brief(report(), { periods: [period(weather)] });
    assert.equal(b.verdict, 'CAUTION');
    const reason = b.reasons.find((r) => r.id === 'forecast-rain-caution');
    assert.equal(reason.component, 'forecast');
    assert.match(reason.text, text);
    assert.match(reason.evidence, /^TAF LLBG/);
    assert.equal(tile(b).word, 'NONE REPORTED');
    assert.deepEqual(tile(b).lines, [reason.text]);
  }
  for (const p of [period('RA', 7, 9), period('RA', -3, -1), period('HZ'), period(null)])
    assert.ok(!ids(brief(report(), { periods: [p] })).includes('forecast-rain-caution'));
});

test('the trend at the end of a report is a forecast, and an old report has none', () => {
  const trend = report('', 'TEMPO 7000 RA');
  const b = brief(trend);
  assert.equal(b.verdict, 'CAUTION');
  assert.match(b.reasons.find((r) => r.id === 'forecast-rain-caution').evidence, /LLBG/);
  assert.ok(!b.notices.some((n) => /No forecast is included/.test(n)));
  assert.ok(!ids(brief(trend, { observedAt: NOW - 3 * HOUR })).includes('forecast-rain-caution'));
});

test('a report that cannot tell is no data, never dry and never GO', () => {
  for (const raw of [null, undefined, '', report('//'), report('', 'RMK PWINO')]) {
    const b = brief(raw);
    assert.equal(b.verdict, 'CAUTION', String(raw));
    assert.ok(ids(b).includes('rain-no-data'));
    assert.equal(tile(b).word, 'NO DATA');
    assert.equal(tile(b).severity, 'no-data');
  }
  // Rain that was seen counts, whatever else is missing.
  assert.equal(brief(report('RA //')).verdict, 'NO-GO');
  assert.equal(tile(brief(report('RA'), { observedAt: NOW - 3 * HOUR })).word, 'NO DATA');
});

test('the tile names what falls, and rain that just ended', () => {
  for (const [code, word, severity] of [
    ['RA', 'RAIN', 'no-go'], ['TSRA', 'THUNDERSTORM', 'no-go'], ['SN', 'SNOW OR HAIL', 'no-go'],
    ['VCSH', 'SHOWERS NEAR', 'caution'], ['', 'NONE REPORTED', 'ok'],
  ]) {
    const got = tile(brief(report(code)));
    assert.deepEqual([got.word, got.severity], [word, severity]);
  }
  assert.equal(tile(brief(report('', 'RERA'))).detail, 'ended within the last hour');
});

// Hours of the model, one per item from the hour now is in.
const model = (...rows) =>
  rows.map(([mm, chance, code], i) => ({
    from: NOW + i * HOUR, to: NOW + (i + 1) * HOUR, mm, chance, code,
  }));
const DRY = [0, 5, 2];
const dry = (n) => Array(n).fill(DRY);
const aheadTile = (b) => conditionTiles(b).find((t) => t.id === 'rainAhead');

test('rain ahead at the spot is a CAUTION for every class, never a NO-GO', () => {
  for (const { id } of AIRCRAFT_PROFILES)
    for (const row of [[2, 90, 63], [5, 90, 95], [1, 90, 73], [0, 30, 3], [0.1, 10, 3]]) {
      const b = brief(report(), { aircraft: id, rain: model(DRY, DRY, row, ...dry(5)) });
      assert.equal(b.verdict, 'CAUTION', `${id} ${row}`);
      const reason = b.reasons.find((r) => r.id === 'forecast-spot-rain-caution');
      assert.equal(reason.component, 'forecast');
      assert.match(reason.text, /in about .?2.? h, for about .?1.? h/);
      assert.equal(aheadTile(b).severity, 'caution');
      assert.equal(aheadTile(b).forecast, true);
    }
});

test('a dry forecast for the spot says so, with its chance, and keeps GO', () => {
  const b = brief(report(), { rain: model(...dry(4), [0, 29, 3], ...dry(3)) });
  assert.equal(b.verdict, 'GO');
  assert.ok(ids(b).includes('forecast-spot-rain-ok'));
  assert.equal(aheadTile(b).word, 'NONE EXPECTED');
  assert.match(aheadTile(b).detail, /29/);
});

test('rain after the window, or already over, does not count', () => {
  const wet = [3, 95, 63];
  assert.equal(spotRain(model(...dry(6), wet), NOW, 6).kind, null);
  const past = [{ from: NOW - HOUR, to: NOW, mm: 3, chance: 95, code: 63 }, ...model(...dry(7))];
  assert.equal(spotRain(past, NOW, 6).kind, null);
  // An hour that has started is still in it.
  assert.equal(spotRain(model(wet, ...dry(6)), NOW + HOUR / 2, 6).when.startsIn, 0);
});

test('missing hours are never read as dry, but rain seen in the rest still warns', () => {
  const gap = brief(report(), { rain: model(DRY, DRY, [null, null, null], ...dry(5)) });
  assert.equal(aheadTile(gap).word, 'NO DATA');
  assert.ok(!ids(gap).includes('forecast-spot-rain-ok'));
  assert.ok(gap.unchecked.some((line) => /Rain at this spot/.test(line)));
  const wet = brief(report(), { rain: model([2, 90, 63], [null, null, null], ...dry(5)) });
  assert.ok(ids(wet).includes('forecast-spot-rain-caution'));
  const none = brief(report());
  assert.equal(aheadTile(none).word, 'NO DATA');
  assert.ok(none.unchecked.some((line) => /Rain at this spot/.test(line)));
});

test('it says when the rain starts and how long it lasts', () => {
  const WET = [2, 90, 63];
  const STORM = [5, 90, 95];
  const GAP = [null, null, null];
  const plain = (text) => text.replace(/[\u2066-\u2069]/g, '');
  for (const [rows, words] of [
    [[WET, WET, ...dry(6)], 'rain is possible at this spot, now, for about 2 h.'],
    [[...dry(3), WET, WET, ...dry(3)], 'rain is possible at this spot, in about 3 h, for about 2 h.'],
    [[...dry(3), ...Array(5).fill(WET)], 'rain is possible at this spot, starting in about 3 h.'],
    [Array(8).fill(WET), 'rain is possible at this spot, for all of the next 6 hours.'],
    [[WET, DRY, WET, ...dry(5)], 'rain is possible at this spot, on and off, starting now.'],
    [[DRY, WET, DRY, WET, ...dry(4)], 'rain is possible at this spot, on and off, starting in about 1 h.'],
    // The end is not known, so none is given.
    [[WET, GAP, ...dry(6)], 'rain is possible at this spot, starting now.'],
    [[WET, WET, WET, STORM, ...dry(4)], 'thunderstorms are possible at this spot, in about 3 h, for about 1 h.'],
  ]) {
    const b = brief(report(), { rain: model(...rows) });
    const reason = b.reasons.find((r) => r.id === 'forecast-spot-rain-caution');
    assert.equal(plain(reason.text), `Forecast: ${words}`);
    assert.deepEqual(aheadTile(b).lines, [reason.text]);
    assert.equal(/rain before that/.test(reason.evidence), rows.includes(STORM));
  }
});
