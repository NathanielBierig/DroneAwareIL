import assert from 'node:assert/strict';
import test from 'node:test';
import { assessBriefing } from './engine.js';
import { renderBriefing } from './render.js';
import { AIRCRAFT_PROFILES } from './profiles.js';
import { setLocale } from '../i18n/index.js';

const NOW = Date.parse('2026-11-22T12:00:00Z');
const HOUR = 3_600_000;
const SM = 1609.344;

const gnss = { coverage: 'observed', aircraft: 20, degraded: 1, percent: 0, level: 'low', ageMs: 30_000 };
const metar = (over = {}) => ({
  icao: 'LLBG',
  distanceKm: 12,
  observedAt: NOW - 20 * 60_000,
  windKt: 9,
  gustKt: 14,
  visibilityM: 10 * SM,
  visibilityAtLeast: true,
  ceilingFt: null,
  flightCategory: 'VFR',
  raw: 'METAR LLBG 221140Z 24006KT CAVOK 20/10 Q1015',
  ...over,
});
const outlookMax = (speed, gust) => ({
  wind: {
    icao: 'LLBG',
    distanceKm: 10,
    hours: [0, 1].map((i) => ({
      time: NOW + i * HOUR,
      heights: [10, 80, 120, 180].map((heightM) => ({ heightM, speedKt: speed, dirDeg: 200 })),
      gust10Kt: gust,
    })),
  },
  taf: null,
});
const html = (over = {}) =>
  renderBriefing(
    assessBriefing({ now: NOW, altitudeM: 100, gnss, weather: metar(), aircraft: 'small-quad', ...over }),
    { place: 'Tel Aviv', lat: 32.0853, lon: 34.7818 },
  );

test('a class briefing prints the class, its limits and its GNSS rule as text', () => {
  const out = html();
  assert.match(out, /Limits for Small quad/);
  assert.match(out, /Wind[^<]*caution 14 kt, no-go 20 kt/);
  assert.match(out, /Gust limits: caution 17 kt, no-go 23 kt/);
  assert.match(out, /high interference is NO-GO/);
  assert.match(out, /Aircraft: Small quad/);
});

test('the gauge draws zones from the limits and a marker for the observed wind', () => {
  const out = html();
  assert.match(out, /class="zone caution" style="left:46\.7%/);
  assert.match(out, /class="zone nogo" style="left:66\.7%/);
  assert.match(out, /class="mark now" style="left:30\.0%/);
  assert.match(out, /Now 9 kt/);
});

test('a forecast marker is labelled as a forecast, in text', () => {
  const out = html({ outlook: outlookMax(11, 17) });
  assert.match(out, /class="mark forecast"/);
  assert.match(out, /Forecast, next 6 h: up to 11 kt/);
  assert.match(out, /Forecast, next 6 h: up to 17 kt/);
});

test('a value above the scale clamps the marker but prints the real number', () => {
  const out = html({ weather: metar({ windKt: 40, gustKt: null }) });
  assert.match(out, /class="mark now" style="left:100\.0%/);
  assert.match(out, /40 kt \(off the scale\)/);
});

test('missing wind says no data and draws no observed marker', () => {
  const out = html({ weather: metar({ windKt: null, gustKt: null }) });
  assert.match(out, /Now: no data/);
  assert.doesNotMatch(out, /class="mark now"/);
});

test('with no gust reported the gust gauge says none reported, not zero', () => {
  const out = html({ weather: metar({ gustKt: null }) });
  assert.match(out, /Now: none reported/);
});

test('the matrix lists all five classes and marks the selected one', () => {
  const out = html();
  for (const name of ['FPV', 'Small quad', 'Large multirotor', 'Small fixed-wing', 'Large UAV'])
    assert.ok(out.includes(`>${name}<`), name);
  assert.equal((out.match(/aria-current="true"/g) ?? []).length, 1);
  assert.match(out, /<tr[^>]*aria-current="true"[^>]*><th scope="row">Small quad</);
});

test('a briefing with no class renders without the class section, gauge or matrix', () => {
  const out = renderBriefing(
    assessBriefing({ now: NOW, altitudeM: 100, gnss, weather: metar() }),
    { place: 'Tel Aviv', lat: 32.0853, lon: 34.7818 },
  );
  assert.doesNotMatch(out, /class="aircraft"/);
  assert.doesNotMatch(out, /class="gauge"/);
  assert.doesNotMatch(out, /aria-current/);
});

test('the class caveat is shown', () => {
  assert.match(html(), /not manufacturer or regulatory advice/);
});

test('a class name is escaped', () => {
  const brief = assessBriefing({ now: NOW, altitudeM: 100, gnss, weather: metar(), aircraft: 'small-quad' });
  brief.aircraft = { ...brief.aircraft, name: '<img src=x onerror=alert(1)>' };
  const out = renderBriefing(brief, { place: 'Tel Aviv', lat: 32, lon: 34 });
  assert.doesNotMatch(out, /<img src=x/);
  assert.match(out, /&lt;img src=x/);
});

test('severity is still text on every reason', () => {
  const out = html({ weather: metar({ windKt: 21 }) });
  assert.match(out, /class="badge">NO-GO</);
});

test('the gauge has a text legend for its two marker styles', () => {
  assert.match(html(), /Solid marker: observed now\. Dashed marker: forecast\./);
});

test('a value just under a limit is not rounded up to it', () => {
  const out = html({ outlook: outlookMax(11, 16.6) });
  assert.match(out, /Forecast, next 6 h: up to 16.6 kt/);
});

test('whole numbers stay whole', () => {
  assert.match(html({ weather: metar({ windKt: 9 }) }), /Now 9 kt./);
});

test('"How this is decided" shows the wind limits each class is judged on, in both languages (issue 112)', () => {
  const windRow = (out) =>
    out.split('<table class="rules">')[1].split('</table>')[0].split('<tr>')[4];
  const numbers = (text) => text.match(/\d+/g).map(Number);
  try {
    for (const locale of ['en', 'he']) {
      setLocale(locale);
      for (const c of AIRCRAFT_PROFILES)
        assert.deepEqual(
          numbers(windRow(html({ aircraft: c.id }))),
          [c.windCautionKt, c.gustCautionKt, c.windNoGoKt, c.gustNoGoKt],
          `${locale} ${c.id}`,
        );
    }
  } finally {
    setLocale('en');
  }
});
