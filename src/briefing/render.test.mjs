import assert from 'node:assert/strict';
import test from 'node:test';
import { assessBriefing } from './engine.js';
import { escapeHtml, renderBriefing } from './render.js';

const NOW = Date.parse('2026-11-22T12:00:00Z');
const SM = 1609.344;

const goInput = () => ({
  now: NOW,
  altitudeM: 120,
  gnss: {
    coverage: 'observed',
    aircraft: 20,
    degraded: 1,
    percent: 0,
    level: 'low',
    ageMs: 30_000,
  },
  weather: {
    icao: 'LLBG',
    distanceKm: 12,
    observedAt: NOW - 20 * 60_000,
    windKt: 6,
    gustKt: null,
    visibilityM: 10 * SM,
    visibilityAtLeast: true,
    ceilingFt: null,
    flightCategory: 'VFR',
  },
});

const html = (over = {}) =>
  renderBriefing(assessBriefing({ ...goInput(), ...over }), {
    place: 'Tel Aviv',
    lat: 32.0853,
    lon: 34.7818,
  });

test('escapeHtml escapes the five special characters', () => {
  assert.equal(
    escapeHtml(`<a href="x">&'</a>`),
    '&lt;a href=&quot;x&quot;&gt;&amp;&#39;&lt;/a&gt;',
  );
});

test('the verdict is in the markup as text, not colour alone', () => {
  const out = html();
  assert.match(out, /data-verdict="GO"/);
  assert.match(out, />GO</);
});

test('a NO-GO briefing says NO-GO in text and lists the reason', () => {
  const out = html({ weather: { ...goInput().weather, windKt: 25 } });
  assert.match(out, /data-verdict="NO-GO"/);
  assert.match(out, /Wind or gusts are too strong/);
});

test('the awareness notice is always on the page, near the top', () => {
  const out = html();
  const notice = out.indexOf('Awareness only, not for flight decisions.');
  assert.ok(notice > -1);
  assert.ok(notice < out.indexOf('Why'), 'the notice comes before the reasons');
});

test('it shows the place, coordinates, altitude and when it was made', () => {
  const out = html();
  assert.match(out, /Tel Aviv/);
  assert.match(out, /32\.09 N, 34\.78 E/);
  assert.match(out, /120 m/);
  assert.match(out, /2026-11-22 12:00 UTC/);
});

test('every reason appears with its severity as text and its evidence', () => {
  const out = html();
  assert.match(out, /class="reason sev-ok"/);
  assert.match(out, /aircraft, 1 with low accuracy/);
  assert.match(out, /LLBG/);
});

test('the rules are listed so a reader can see how the verdict is decided', () => {
  const out = html();
  assert.match(out, /How this is decided/);
  assert.match(out, /22 kt/);
  assert.match(out, /60 km/);
});

test('every notice is shown', () => {
  const out = html();
  assert.match(out, /not forecasts/i);
  assert.match(out, /interference indicators/i);
});

test('place text from a caller is escaped', () => {
  const out = renderBriefing(assessBriefing(goInput()), {
    place: '<img src=x onerror=alert(1)>',
    lat: 32,
    lon: 35,
  });
  assert.doesNotMatch(out, /<img/);
  assert.match(out, /&lt;img/);
});

test('NO DATA is shown as text, with the no-data reasons', () => {
  const out = html({ gnss: null, weather: null });
  assert.match(out, /data-verdict="NO DATA"/);
  assert.match(out, /not the same as clear/i);
});

test('it never calls an interference indicator jamming as fact', () => {
  const out = html({
    gnss: { ...goInput().gnss, level: 'high', percent: 40, degraded: 9 },
  });
  assert.doesNotMatch(
    out,
    /confirmed jamming|detected jamming|jamming detected/i,
  );
});

test('it contains no em dashes', () => {
  assert.doesNotMatch(html(), /—/);
});

test('a missing feed age reads unknown, not zero minutes', () => {
  const out = html({ gnss: { ...goInput().gnss, ageMs: NaN } });
  assert.match(out, /feed age unknown|age unknown/i);
});

test('a forecast reason carries a visible FORECAST tag, not only wording', () => {
  const out = html({
    outlook: {
      wind: {
        icao: 'LLBG',
        distanceKm: 12,
        hours: [
          {
            time: NOW,
            heights: [{ heightM: 120, speedKt: 16, dirDeg: 200 }],
            gust10Kt: null,
          },
        ],
      },
      taf: null,
    },
  });
  assert.match(out, /class="tag">FORECAST</);
  assert.match(out, /sev-caution/);
});

test('observations carry no FORECAST tag, and the rules table lists the forecast rule', () => {
  const out = html();
  assert.doesNotMatch(out, /class="tag">FORECAST</);
  assert.match(out, /Forecast/);
  assert.match(out, /never NO-GO/i);
});

test('the page shows one tile per condition: big word, small number', () => {
  const html = renderBriefing(
    assessBriefing({
      now: NOW,
      altitudeM: 120,
      aircraft: 'small-quad',
      gnss: {
        coverage: 'observed',
        aircraft: 20,
        degraded: 1,
        percent: 0,
        level: 'low',
        ageMs: 1000,
      },
      weather: {
        icao: 'LLBG',
        name: 'x',
        distanceKm: 5,
        observedAt: NOW - 60_000,
        windKt: 8,
        gustKt: null,
        visibilityM: 16000,
        visibilityAtLeast: true,
        ceilingFt: null,
        flightCategory: 'VFR',
      },
    }),
    { place: 'Tel Aviv', lat: 32.08, lon: 34.78 },
  );
  assert.match(html, /<section class="tiles"/);
  assert.match(html, /<span class="tile-word">MEDIUM<\/span>/);
  assert.match(html, /<span class="tile-detail">8 kt<\/span>/);
  for (const label of [
    'Wind',
    'Gusts',
    'Visibility',
    'Cloud ceiling',
    'GNSS interference',
  ])
    assert.ok(html.includes(label), label);
  // The word carries the severity as a class AND as text, never colour alone.
  assert.match(html, /class="tile sev-ok"/);
});

// Issue 17: the published rules say how the live recency reads.
test('the rules table describes the live recency rule and the older fallback', () => {
  const brief = assessBriefing({ now: 0, altitudeM: 120, gnss: null, weather: null });
  const html = renderBriefing(brief, { lat: 32, lon: 35 });
  assert.match(html, /flagged in the last 3 hours: CAUTION/);
  assert.match(html, /flagged earlier with no aircraft since: CAUTION/);
  assert.match(html, /Without recency data/);
});
