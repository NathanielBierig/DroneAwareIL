import assert from 'node:assert/strict';
import test from 'node:test';
import { AWARENESS_NOTICE, BRIEFING_RULES, assessBriefing } from './engine.js';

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

const run = (over = {}) =>
  assessBriefing({
    now: NOW,
    altitudeM: 120,
    gnss: gnss(),
    weather: metar(),
    ...over,
  });

const ids = (b) => b.reasons.map((r) => r.id);

test('the awareness notice is the exact required wording', () => {
  assert.equal(AWARENESS_NOTICE, 'Awareness only, not for flight decisions.');
});

test('good indicators and good weather is GO, and still carries the notice', () => {
  const b = run();
  assert.equal(b.verdict, 'GO');
  assert.ok(b.notices.includes(AWARENESS_NOTICE));
});

test('every verdict carries the awareness notice first', () => {
  for (const b of [
    run(),
    run({ gnss: gnss({ level: 'high', percent: 30 }) }),
    run({ gnss: null, weather: null }),
  ])
    assert.equal(b.notices[0], AWARENESS_NOTICE);
});

test('high GNSS indicators are NO-GO', () => {
  const b = run({ gnss: gnss({ level: 'high', percent: 40, degraded: 9 }) });
  assert.equal(b.verdict, 'NO-GO');
  assert.ok(ids(b).includes('gnss-high'));
});

test('medium GNSS indicators are CAUTION', () => {
  const b = run({ gnss: gnss({ level: 'medium', percent: 5 }) });
  assert.equal(b.verdict, 'CAUTION');
  assert.ok(ids(b).includes('gnss-medium'));
});

test('few aircraft is CAUTION, never a clean GO', () => {
  const b = run({
    gnss: gnss({ coverage: 'sparse', aircraft: 2, level: 'low' }),
  });
  assert.equal(b.verdict, 'CAUTION');
  assert.ok(ids(b).includes('gnss-sparse'));
});

test('a sparse sample that already shows high indicators is still NO-GO', () => {
  const b = run({
    gnss: gnss({ coverage: 'sparse', aircraft: 3, level: 'high', percent: 50 }),
  });
  assert.equal(b.verdict, 'NO-GO');
});

test('no aircraft seen is CAUTION and says it is not clear', () => {
  const b = run({
    gnss: gnss({ coverage: 'no-data', aircraft: 0, level: null }),
  });
  assert.equal(b.verdict, 'CAUTION');
  const reason = b.reasons.find((r) => r.id === 'gnss-no-data');
  assert.match(reason.text, /not the same as clear/i);
});

test('no data for both GNSS and weather is NO DATA, not GO', () => {
  const b = run({ gnss: null, weather: null });
  assert.equal(b.verdict, 'NO DATA');
});

test('no GNSS data with good weather is CAUTION', () => {
  assert.equal(run({ gnss: null }).verdict, 'CAUTION');
});

test('no weather data with good indicators is CAUTION', () => {
  const b = run({ weather: null });
  assert.equal(b.verdict, 'CAUTION');
  assert.ok(ids(b).includes('weather-no-data'));
});

test('a gust at or over 22 kt is NO-GO, 15 to 21 kt is CAUTION', () => {
  assert.equal(
    run({ weather: metar({ windKt: 10, gustKt: 22 }) }).verdict,
    'NO-GO',
  );
  assert.equal(
    run({ weather: metar({ windKt: 10, gustKt: 16 }) }).verdict,
    'CAUTION',
  );
  assert.equal(
    run({ weather: metar({ windKt: 10, gustKt: 14 }) }).verdict,
    'GO',
  );
});

test('sustained wind at or over 20 kt is NO-GO, 12 to 19 kt is CAUTION', () => {
  assert.equal(run({ weather: metar({ windKt: 20 }) }).verdict, 'NO-GO');
  assert.equal(run({ weather: metar({ windKt: 12 }) }).verdict, 'CAUTION');
  assert.equal(run({ weather: metar({ windKt: 11 }) }).verdict, 'GO');
});

test('visibility under 3 statute miles is NO-GO, under 5 is CAUTION', () => {
  assert.equal(
    run({ weather: metar({ visibilityM: 2.9 * SM, visibilityAtLeast: false }) })
      .verdict,
    'NO-GO',
  );
  assert.equal(
    run({ weather: metar({ visibilityM: 4 * SM, visibilityAtLeast: false }) })
      .verdict,
    'CAUTION',
  );
  assert.equal(
    run({ weather: metar({ visibilityM: 5 * SM, visibilityAtLeast: false }) })
      .verdict,
    'GO',
  );
});

test('a ceiling near the planned altitude is NO-GO or CAUTION', () => {
  // 120 m is 394 ft. Margins: within 500 ft is NO-GO, within 1000 ft is CAUTION.
  assert.equal(run({ weather: metar({ ceilingFt: 800 }) }).verdict, 'NO-GO');
  assert.equal(run({ weather: metar({ ceilingFt: 1300 }) }).verdict, 'CAUTION');
  assert.equal(run({ weather: metar({ ceilingFt: 5000 }) }).verdict, 'GO');
});

test('a lower planned altitude gives the ceiling more room', () => {
  assert.equal(
    run({ altitudeM: 30, weather: metar({ ceilingFt: 700 }) }).verdict,
    'CAUTION',
  );
});

test('IFR and LIFR flight categories are NO-GO, MVFR is CAUTION', () => {
  assert.equal(
    run({ weather: metar({ flightCategory: 'IFR' }) }).verdict,
    'NO-GO',
  );
  assert.equal(
    run({ weather: metar({ flightCategory: 'LIFR' }) }).verdict,
    'NO-GO',
  );
  assert.equal(
    run({ weather: metar({ flightCategory: 'MVFR' }) }).verdict,
    'CAUTION',
  );
});

test('an observation older than two hours is CAUTION and called old', () => {
  const b = run({ weather: metar({ observedAt: NOW - 3 * 3_600_000 }) });
  assert.equal(b.verdict, 'CAUTION');
  assert.ok(ids(b).includes('weather-stale'));
});

test('a station farther than 60 km is treated as no weather data for this place', () => {
  const b = run({ weather: metar({ distanceKm: 61 }) });
  assert.ok(ids(b).includes('weather-no-data'));
  assert.equal(b.verdict, 'CAUTION');
});

test('the worst component decides the verdict', () => {
  const b = run({
    gnss: gnss({ level: 'high', percent: 40 }),
    weather: metar({ windKt: 12 }),
  });
  assert.equal(b.verdict, 'NO-GO');
  assert.ok(ids(b).includes('gnss-high'));
  assert.ok(ids(b).includes('wind-caution'));
});

test('every reason has a severity, a component, plain text and evidence', () => {
  const b = run({
    gnss: gnss({ level: 'medium', percent: 5 }),
    weather: metar({ windKt: 13 }),
  });
  for (const r of b.reasons) {
    assert.ok(['ok', 'no-data', 'caution', 'no-go'].includes(r.severity));
    assert.ok(['gnss', 'weather'].includes(r.component));
    assert.ok(r.text.length > 10);
    assert.equal(typeof r.evidence, 'string');
  }
});

test('GNSS wording says interference indicators and never states jamming as fact', () => {
  const b = run({ gnss: gnss({ level: 'high', percent: 40 }) });
  const text = b.reasons.map((r) => r.text + r.evidence).join(' ');
  assert.match(text, /interference indicators/i);
  assert.doesNotMatch(
    text,
    /confirmed jamming|detected jamming|is being jammed|jamming detected/i,
  );
});

test('the notices say these are observations, not forecasts, and thresholds are ours', () => {
  const text = run().notices.join(' ');
  assert.match(text, /not forecasts/i);
  assert.match(text, /thresholds/i);
});

test('the rules are published for the page to show', () => {
  assert.equal(BRIEFING_RULES.wind.noGoGustKt, 22);
  assert.equal(BRIEFING_RULES.wind.cautionKt, 12);
  assert.equal(BRIEFING_RULES.weather.maxStationKm, 60);
  assert.equal(BRIEFING_RULES.weather.maxAgeMs, 2 * 3_600_000);
});

test('the briefing records when it was made and the altitude assumed', () => {
  const b = run({ altitudeM: 60 });
  assert.equal(b.asOf, NOW);
  assert.equal(b.altitudeM, 60);
});

test('it has no em dashes in any text', () => {
  const b = run({
    gnss: gnss({ level: 'high', percent: 40 }),
    weather: metar({ windKt: 25 }),
  });
  const text = [
    ...b.notices,
    ...b.reasons.flatMap((r) => [r.text, r.evidence]),
  ].join(' ');
  assert.doesNotMatch(text, /—/);
});

test('a bad altitude is rejected', () => {
  assert.throws(() => run({ altitudeM: -5 }), RangeError);
  assert.throws(() => run({ altitudeM: NaN }), RangeError);
});

test('an unavailable GNSS feed says the feed is unavailable, not that no aircraft flew', () => {
  const b = run({ gnss: null });
  const reason = b.reasons.find((r) => r.id === 'gnss-no-data');
  assert.match(reason.text, /feed is unavailable/i);
  assert.match(reason.text, /not the same as clear/i);
  assert.doesNotMatch(reason.text, /No aircraft reported/);
});

test('a reachable feed with no aircraft still says no aircraft reported', () => {
  const b = run({
    gnss: gnss({ coverage: 'no-data', aircraft: 0, level: null }),
  });
  const reason = b.reasons.find((r) => r.id === 'gnss-no-data');
  assert.match(reason.text, /No aircraft reported/);
});

test('a report with no wind value is no data, never calm air', () => {
  const b = run({ weather: metar({ windKt: null, gustKt: null }) });
  assert.ok(ids(b).includes('wind-no-data'));
  assert.ok(!ids(b).includes('wind-ok'));
  assert.equal(b.verdict, 'CAUTION', 'unknown wind must not read as GO');
});

test('a gust with no sustained wind value is still judged on the gust', () => {
  assert.equal(
    run({ weather: metar({ windKt: null, gustKt: 25 }) }).verdict,
    'NO-GO',
  );
});

test('a reported calm (0 kt) is a real value and stays OK', () => {
  const b = run({ weather: metar({ windKt: 0, gustKt: null }) });
  assert.ok(ids(b).includes('wind-ok'));
  assert.equal(b.verdict, 'GO');
});

// ---- Forecast outlook: labelled, capped at CAUTION, next six hours only ----
const HOUR = 3_600_000;
// Padded to the whole six hour horizon with the last value: a real feed gives
// every hour, and a forecast with holes is reported as not checked.
const windFc = (speeds, { gusts = [], over = {} } = {}) => ({
  icao: 'LLBG',
  distanceKm: 12,
  hours: Array.from({ length: Math.max(speeds.length, 7) }, (_, i) => {
    const s = speeds[Math.min(i, speeds.length - 1)];
    return {
      time: NOW + i * HOUR,
      heights: [10, 80, 120, 180].map((heightM) => ({
        heightM,
        speedKt: s !== null && typeof s === 'object' ? (s[heightM] ?? null) : s,
        dirDeg: 200,
      })),
      gust10Kt: gusts.length ? gusts[Math.min(i, gusts.length - 1)] : 0,
    };
  }),
  ...over,
});
const tafFc = (periods, over = {}) => ({
  icao: 'LLBG',
  distanceKm: 12,
  issuedAt: NOW - HOUR,
  validTo: NOW + 20 * HOUR,
  periods,
  ...over,
});
const period = (fromH, toH, over = {}) => ({
  from: NOW + fromH * HOUR,
  to: NOW + toH * HOUR,
  change: null,
  probability: null,
  visibilityM: 10 * SM,
  ceilingFt: null,
  flightCategory: 'VFR',
  raw: 'METAR LLBG 221140Z 24006KT CAVOK 20/10 Q1015',
  ...over,
});
const withOutlook = (outlook, over = {}) => run({ outlook, ...over });
const forecastIds = (b) => ids(b).filter((id) => id.startsWith('forecast-'));

test('forecast wind in the next six hours can raise GO to CAUTION, and says it is a forecast', () => {
  const b = withOutlook({ wind: windFc([5, 5, 14, 5, 5, 5]) });
  assert.equal(b.verdict, 'CAUTION');
  const r = b.reasons.find((x) => x.id === 'forecast-wind-caution');
  assert.ok(r);
  assert.equal(r.component, 'forecast');
  assert.match(r.text, /^Forecast:/);
  assert.match(r.evidence, /model forecast/i);
});

test('a forecast alone never produces NO-GO, however strong', () => {
  const b = withOutlook({
    wind: windFc([40, 40, 40]),
    taf: tafFc([period(0, 6, { flightCategory: 'LIFR', ceilingFt: 100 })]),
  });
  assert.equal(b.verdict, 'CAUTION');
  assert.ok(
    b.reasons
      .filter((r) => r.component === 'forecast')
      .every((r) => r.severity !== 'no-go'),
  );
});

test('an observed NO-GO is not softened by a calm forecast', () => {
  const b = withOutlook(
    { wind: windFc([3, 3, 3]) },
    { weather: metar({ windKt: 25 }) },
  );
  assert.equal(b.verdict, 'NO-GO');
});

test('wind beyond the six hour horizon is ignored', () => {
  const speeds = [4, 4, 4, 4, 4, 4, 4, 30];
  assert.equal(withOutlook({ wind: windFc(speeds) }).verdict, 'GO');
});

test('the wind height nearest the planned altitude is the one judged', () => {
  const high = { 10: 4, 80: 4, 120: 16, 180: 16 };
  assert.equal(
    withOutlook({ wind: windFc([high, high]) }, { altitudeM: 120 }).verdict,
    'CAUTION',
  );
  assert.equal(
    withOutlook({ wind: windFc([high, high]) }, { altitudeM: 10 }).verdict,
    'GO',
  );
});

test('a calm forecast adds an OK forecast reason and keeps GO', () => {
  const b = withOutlook({ wind: windFc([4, 5, 4]) });
  assert.equal(b.verdict, 'GO');
  assert.ok(ids(b).includes('forecast-wind-ok'));
});

test('forecast gusts at 10 m count', () => {
  assert.equal(
    withOutlook({ wind: windFc([4, 4], { gusts: [4, 17] }) }).verdict,
    'CAUTION',
  );
});

test('a forecast with no usable numbers is no forecast, never calm', () => {
  const b = withOutlook({ wind: windFc([null, null, null], { gusts: [null] }) });
  assert.deepEqual(
    forecastIds(b).filter((id) => id.startsWith('forecast-wind')),
    [],
  );
  assert.match(b.notices.join(' '), /no wind forecast/i);
});

test('a forecast point too far away is not used', () => {
  const b = withOutlook({
    wind: windFc([30, 30], { over: { distanceKm: 300 } }),
  });
  assert.equal(b.verdict, 'GO');
  assert.match(b.notices.join(' '), /no wind forecast/i);
});

test('TAF instrument conditions in the window raise CAUTION, labelled a forecast', () => {
  const b = withOutlook({
    taf: tafFc([
      period(0, 3),
      period(3, 6, { flightCategory: 'IFR', visibilityM: 2 * SM }),
    ]),
  });
  assert.equal(b.verdict, 'CAUTION');
  const r = b.reasons.find((x) => x.id === 'forecast-category-caution');
  assert.ok(r);
  assert.match(r.text, /^Forecast:/);
  assert.match(r.evidence, /TAF LLBG/);
});

test('a low forecast ceiling near the planned altitude raises CAUTION', () => {
  const b = withOutlook(
    { taf: tafFc([period(0, 6, { ceilingFt: 900, flightCategory: 'IFR' })]) },
    { altitudeM: 120 },
  );
  assert.ok(ids(b).includes('forecast-ceiling-caution'));
});

test('TAF periods outside the window, and an expired TAF, are ignored', () => {
  const later = tafFc([
    period(0, 6),
    period(7, 12, { flightCategory: 'LIFR' }),
  ]);
  assert.equal(withOutlook({ taf: later }).verdict, 'GO');
  const expired = tafFc([period(0, 6, { flightCategory: 'LIFR' })], {
    validTo: NOW - 1,
  });
  const b = withOutlook({ taf: expired });
  assert.equal(b.verdict, 'GO');
  assert.match(b.notices.join(' '), /no taf/i);
});

test('with a forecast the notices explain forecasts are predictions that cannot give NO-GO', () => {
  const text = withOutlook({ wind: windFc([4, 4]) }).notices.join(' ');
  assert.match(text, /not forecasts/i);
  assert.match(text, /predictions/i);
  assert.match(text, /never.*NO-GO/i);
});

test('without an outlook the briefing is unchanged', () => {
  const b = run();
  assert.deepEqual(forecastIds(b), []);
  assert.match(b.notices.join(' '), /No forecast is included/i);
});

// ---- Planned altitude above 180 m: wind from the higher levels ----
const tallWind = (byHeight) => ({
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
});

test('a plan at 1,000 m judges the wind from the level near 1,000 m, not the ground', () => {
  const w = tallWind({ 10: 4, 180: 4, 799: 24, 1519: 30 });
  const b = withOutlook({ wind: w }, { altitudeM: 1000 });
  assert.equal(b.verdict, 'CAUTION');
  assert.match(
    b.reasons.find((r) => r.id === 'forecast-wind-caution').evidence,
    /at 799 m/,
  );
});

test('a plan far from any wind level gets no forecast, never the nearest level', () => {
  const w = tallWind({ 10: 4, 180: 4, 799: 4, 1519: 4, 3140: 40 });
  const b = withOutlook({ wind: w }, { altitudeM: 6000 });
  assert.equal(b.verdict, 'GO');
  assert.deepEqual(
    forecastIds(b).filter((id) => id.startsWith('forecast-wind')),
    [],
  );
  assert.match(b.notices.join(' '), /no wind forecast/i);
});

test('a plan above 180 m says the current wind report is a surface report', () => {
  const b = run({ altitudeM: 600 });
  assert.match(b.notices.join(' '), /surface/i);
  assert.doesNotMatch(run({ altitudeM: 120 }).notices.join(' '), /surface/i);
});

test('ticket 11: the GNSS evidence gives when indicators were last seen, without changing the severity', () => {
  const gnss = { coverage: 'observed', aircraft: 200, degraded: 3, percent: 1, level: 'low', ageMs: 1000, flaggedAgoMs: 3_600_000, observedAgoMs: 0 };
  const b = assessBriefing({ now: 0, altitudeM: 120, gnss, weather: null, outlook: null });
  const r = b.reasons.find((x) => x.component === 'gnss');
  assert.equal(r.id, 'gnss-low');
  assert.equal(r.severity, 'ok');
  assert.match(r.evidence, /indicators last seen 60m ago/);
  const quiet = assessBriefing({ now: 0, altitudeM: 120, gnss: { ...gnss, flaggedAgoMs: null }, weather: null, outlook: null });
  assert.doesNotMatch(quiet.reasons.find((x) => x.component === 'gnss').evidence, /last seen/);
});

test('a spot outside the core area with no GNSS cell says we hold no data there, not that the feed is down', () => {
  // UX review 2026-12-13: clicks near Amman and over the sea said "feed unavailable".
  const b = run({
    gnss: gnss({ coverage: 'no-data', aircraft: 0, level: null, outsideCore: true }),
  });
  const reason = b.reasons.find((r) => r.id === 'gnss-no-data');
  assert.match(reason.text, /Outside Israel, Gaza and the West Bank/);
  assert.match(reason.text, /not the same as clear/i);
  assert.doesNotMatch(reason.text, /feed is unavailable/i);
});
