import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { assessBriefing } from './engine.js';
import { setLocale } from '../i18n/index.js';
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
    raw: 'METAR LLBG 221140Z 24006KT CAVOK 20/10 Q1015',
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
        raw: 'METAR LLBG 221140Z 24006KT CAVOK 20/10 Q1015',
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
  assert.match(html, /class="tile sev-ok/);
});

// Issue 17: the published rules say how the live recency reads.
test('the rules table describes the live recency rule and the older fallback', () => {
  const brief = assessBriefing({ now: 0, altitudeM: 120, gnss: null, weather: null });
  const html = renderBriefing(brief, { lat: 32, lon: 35 });
  assert.match(html, /high and flagged in the last 3 hours: NO-GO/);
  assert.match(html, /medium or low and flagged in the last 3 hours: CAUTION/);
  // The map's tiers (issue 56).
  assert.match(html, /low up to 10%, medium up to 20%, high above 20%/);
  assert.match(html, /at least 2% of aircraft \(one discounted\) reported low accuracy/);
  assert.match(html, /flagged earlier with no aircraft since: CAUTION/);
  assert.match(html, /Without recency data/);
});

// Issue 18: Why lists problems first; passed checks fold into one line.
test('Why lists the problems first and folds the passed checks into "N checks fine"', () => {
  const out = html({ weather: { ...goInput().weather, windKt: 25 } });
  const why = out.slice(out.indexOf('id="why"'), out.indexOf('</section>', out.indexOf('id="why"')));
  const problem = why.indexOf('Wind or gusts are too strong');
  const fold = why.indexOf('<details class="fine fold">');
  assert.ok(problem > -1 && fold > problem, 'the problem comes before the folded checks');
  const fine = assessBriefing({ ...goInput(), weather: { ...goInput().weather, windKt: 25 } }).reasons.filter(
    (r) => r.severity === 'ok',
  ).length;
  assert.ok(fine > 0);
  assert.match(why, new RegExp(`<span class="fold-title">${fine} checks? fine</span>`));
  assert.doesNotMatch(why, /<details[^>]* open/);
});

test('the worst problem comes first in Why', () => {
  const out = html({ weather: { ...goInput().weather, windKt: 25 }, gnss: null });
  const why = out.slice(out.indexOf('id="why"'));
  const noGo = why.indexOf('sev-no-go');
  const other = why.search(/sev-(caution|no-data)/);
  assert.ok(noGo > -1 && other > noGo);
});

test('the awareness line appears exactly once', () => {
  assert.equal(html().match(/Awareness only, not for flight decisions/g).length, 1);
});

test('the conditions are one compact row that opens to the full tiles', () => {
  const out = html();
  const row = out.match(/<details class="conditions fold"><summary[^>]*><span class="mini-row">(.*?)<\/span><\/summary>/);
  assert.ok(row, 'a compact row');
  assert.match(row[1], /Gusts/);
  assert.match(out, /<details class="conditions fold">.*<section class="tiles"/s);
});

test('the "Data as of" line is shown under the verdict when given', () => {
  const out = renderBriefing(assessBriefing(goInput()), {
    place: 'Tel Aviv',
    lat: 32,
    lon: 34.8,
    freshness: 'Data as of: weather 20m ago (LLBG), GNSS <1m ago, advisories checked 2026-12-01.',
  });
  assert.match(out, /class="meta freshness">Data as of: weather 20m ago \(LLBG\), GNSS &lt;1m ago/);
});

// Issue 31: a model forecast value never reads like an observation.
const forecastOutlook = () => ({
  wind: {
    icao: 'LLBG',
    distanceKm: 12,
    hours: [1, 2].map((h) => ({
      time: NOW + h * 3_600_000,
      heights: [
        { heightM: 10, speedKt: 8, dirDeg: 200 },
        { heightM: 120, speedKt: 25, dirDeg: 200 },
      ],
      gust10Kt: null,
    })),
  },
});

const miniRow = (out) => out.match(/<span class="mini-row">(.*?)<\/span><\/summary>/)[1];
const tileList = (out) => out.match(/<section class="tiles"[^>]*>(.*?)<\/section>/s)[1];

test('the forecast value is marked in the compact row and its tile; observed ones are not', () => {
  const out = html({ outlook: forecastOutlook() });
  for (const part of [miniRow(out), tileList(out)]) {
    assert.match(part, /Wind at 120 m <span class="forecast-mark">FORECAST<\/span><\/span>/);
    assert.equal(part.match(/forecast-mark/g).length, 1);
    assert.doesNotMatch(part, /· forecast/);
  }
});

test('with no forecast value nothing in the row is marked as a forecast', () => {
  assert.doesNotMatch(miniRow(html()), /forecast-mark/);
});

test('the forecast mark is in Hebrew too', () => {
  setLocale('he');
  try {
    const out = html({ outlook: forecastOutlook() });
    for (const part of [miniRow(out), tileList(out)])
      assert.match(part, /<span class="forecast-mark">תחזית<\/span>/);
  } finally {
    setLocale('en');
  }
});

test('a partial-data verdict says so right under the verdict', () => {
  const brief = { ...assessBriefing(goInput()), verdict: 'CAUTION', partialData: true };
  const out = renderBriefing(brief, { place: 'Sea', lat: 32.3, lon: 34.05 });
  const verdict = out.slice(out.indexOf('class="verdict"'), out.indexOf('class="where"'));
  assert.match(verdict, /class="partial"/);
  assert.match(verdict, /Partial data: no GNSS reading and no weather station nearby/);
  assert.doesNotMatch(html(), /class="partial"/);
});

// Issue 37: the order of the brief.
test('the brief runs: verdict, zones, conditions, Why, latest advisory, limits, how, advisories', () => {
  const out = renderBriefing(assessBriefing(goInput()), {
    place: 'Tel Aviv',
    lat: 32,
    lon: 34.8,
    zoneHtml: '<i id="z"></i>',
    latestAdvisoryHtml: '<i id="latest"></i>',
    advisoryHtml: '<i id="all"></i>',
  });
  const at = [
    'class="verdict"',
    'id="z"',
    'class="conditions fold"',
    'id="why"',
    'id="latest"',
    'class="limits fold"',
    'class="how fold"',
    'id="all"',
  ].map((mark) => out.indexOf(mark));
  assert.ok(at.every((i) => i > -1));
  assert.deepEqual(at, [...at].sort((a, b) => a - b));
});

// Issue 37: wind words are coloured by strength, in both languages.
test('medium and high wind carry their level in the row and the tiles', () => {
  for (const locale of ['en', 'he']) {
    setLocale(locale);
    try {
      for (const [windKt, level] of [
        [3, 'low'],
        [8, 'medium'],
        [15, 'high'],
      ]) {
        const out = html({ weather: { ...goInput().weather, windKt } });
        assert.match(miniRow(out), new RegExp(`class="mini sev-[a-z-]+ level-${level}"`));
        assert.match(tileList(out), new RegExp(`class="tile sev-[a-z-]+ level-${level}"`));
      }
    } finally {
      setLocale('en');
    }
  }
});

test('the level colours are green, amber and red, and come after the severity colours', () => {
  const css = readFileSync(new URL('./briefing.css', import.meta.url), 'utf8');
  for (const [level, token] of [
    ['low', '--go'],
    ['medium', '--caution'],
    ['high', '--no-go'],
  ]) {
    const rule = new RegExp(`\\.tile\\.level-${level} \\.tile-word \\{ color: var\\(${token}\\); \\}`);
    assert.match(css, rule);
    assert.ok(css.search(rule) > css.indexOf('.mini.sev-no-data .mini-word'));
  }
});

test('in right to left the word dot sits on the padded right side', () => {
  const css = readFileSync(new URL('./briefing.css', import.meta.url), 'utf8');
  for (const word of ['tile-word', 'mini-word'])
    assert.match(css, new RegExp(`:dir\\(rtl\\) \\.${word} \\{[^}]*circle at calc\\(100% - `));
});

test('the class limits table fits a phone: names wrap, speeds stay whole (issue 95)', () => {
  const css = readFileSync(new URL('./briefing.css', import.meta.url), 'utf8');
  const table = css.match(/\n\.classes \{[^}]*\}/)[0];
  assert.doesNotMatch(table, /display: block|overflow-x/);
  assert.doesNotMatch(css.match(/\n\.classes th,\n\.classes td \{[^}]*\}/)[0], /nowrap/);
  assert.match(css, /\.classes td\[dir='ltr'\] \{\s*white-space: nowrap;/);
  assert.match(css, /:dir\(rtl\) :is\([^)]*\.classes th[,)]/);
});
