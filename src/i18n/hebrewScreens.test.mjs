// `npm run i18n` checks text on its way into the translation file. It cannot
// see text that reaches the page as data (a server's label, a date made by
// hand), nor Hebrew that is there but wrong. This renders what a visitor reads
// in Hebrew and looks at the result (issue 77).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assessBriefing } from '../briefing/engine.js';
import { renderBriefing } from '../briefing/render.js';
import { t as briefingText } from '../briefing/i18nText.js';
import { zoneSummary } from '../briefing/sidebarText.js';
import { REGION_BBOX } from '../config/region.js';
import { createGnssIntegrityLayer } from '../layers/gnss/index.js';
import { replayPackGrid } from '../layers/gnss/replay.js';
import { bindFakeDraw } from '../testSupport/fakeDrawPort.mjs';
import { LayerPanel } from '../ui/layerPanel.js';
import { coverageText } from '../ui/statusText.js';
import { setLocale } from './index.js';

const he = JSON.parse(
  readFileSync(new URL('./locales/he.json', import.meta.url), 'utf8'),
);
const NOW = Date.parse('2026-12-25T12:00:00Z');
const HOUR = 3_600_000;

/** Latin words that stay as they are in Hebrew: units, codes and names. */
const KEPT = new Set(
  'GNSS METAR TAF NOTAM ADS FPV FORECAST IFR MVFR VFR LIFR BKN OVC UTC kt ft mi FL MSL AGL SFC N E LLBG FIR ODbL adsb lol nm EASA'.split(
    ' ',
  ),
);

const strip = (text) => text.replace(/[\u2066-\u2069]/g, '');
const visible = (html) =>
  strip(
    html
      .replace(/<[^>]*?(?:aria-label|title)="([^"]*)"[^>]*>/g, ' $1 ')
      .replace(/<[^>]*>/g, ' ')
      .replace(/&quot;/g, '"')
      .replace(/&#39;/g, "'"),
  );
const leftovers = (text) =>
  [...new Set(text.match(/[A-Za-z]{2,}/g) ?? [])].filter((w) => !KEPT.has(w));

function inHebrew(run) {
  setLocale('he');
  try {
    return run();
  } finally {
    setLocale('en');
  }
}

const wind = (icao, speedKt) => ({
  icao,
  distanceKm: 19,
  hours: Array.from({ length: 8 }, (_, i) => ({
    time: NOW + i * HOUR,
    gust10Kt: speedKt + 3,
    heights: [
      { heightM: 10, speedKt },
      { heightM: 120, speedKt },
    ],
  })),
});
const rain = (chance) =>
  Array.from({ length: 12 }, (_, i) => ({
    from: NOW + (i - 1) * HOUR, to: NOW + i * HOUR, mm: 0, chance, code: 3,
  }));
const weather = (values) => ({
  icao: 'LLBG',
  distanceKm: 13,
  observedAt: NOW - 20 * 60_000,
  windKt: 4,
  gustKt: null,
  visibilitySm: 6,
  visibilityAtLeast: true,
  ceilingFt: null,
  flightCategory: 'VFR',
  raw: 'METAR LLBG 221140Z 24006KT CAVOK 20/10 Q1015',
  ...values,
});

const STATES = {
  calm: { weather: weather(), outlook: { wind: wind('GRID 32.5N 34.4E', 5), rain: rain(0) } },
  strong: {
    weather: weather({ windKt: 28, gustKt: 40, visibilitySm: 1, ceilingFt: 500, flightCategory: 'IFR' }),
    outlook: { wind: wind('GRID 32.5N 34.4E', 25), rain: rain(95) },
  },
  'old report': {
    weather: weather({ observedAt: NOW - 3 * HOUR }),
    outlook: { wind: wind('GRID 32.5N 34.4E', 5) },
  },
  'no feed answered': { weather: null, outlook: null },
};

for (const [name, state] of Object.entries(STATES))
  test(`Hebrew conditions card, ${name}: no English is left over`, () => {
    const text = inHebrew(() =>
      visible(
        renderBriefing(
          assessBriefing({
            now: NOW,
            altitudeM: 120,
            gnss: null,
            aircraft: 'small-quad',
            zones: [],
            zoneStatus: 'none',
            ...state,
          }),
          { place: 'תל אביב', lat: 32.0853, lon: 34.7818 },
        ),
      ),
    );
    assert.deepEqual(leftovers(text), []);
    // A date that wraps in the middle reads as two numbers in Hebrew.
    assert.doesNotMatch(text, /\d{4}-\d{2}-\d{2}/);
    assert.doesNotMatch(text, /\d [NE]\b/);
  });

test('Hebrew: a check that passed is not called an approval', () => {
  assert.equal(he.OK, 'תקין');
});

test('English dates and coordinates in the briefing are untouched', () => {
  assert.equal(
    briefingText('Made {time}.', { time: '2026-12-25 08:05 UTC' }),
    'Made 2026-12-25 08:05 UTC.',
  );
});

test('Hebrew: one is a word, not "1", in a counted line', () => {
  const summary = inHebrew(() =>
    strip(zoneSummary({ status: 'inside', zones: [{ inside: true }] })),
  );
  assert.match(summary, /אזור אחד/);
  for (const [key, entry] of Object.entries(he))
    if (entry?.one && /zones|areas|hexes|checks|days ago|months ago/.test(key))
      assert.doesNotMatch(entry.one, /\{count\}/, key);
});

test('the flights row says where the feed covers in the page language', () => {
  assert.equal(coverageText('250nm region'), '250nm region');
  assert.equal(coverageText(null), null);
  const row = inHebrew(() =>
    strip(
      LayerPanel.prototype._buildMetaText({
        id: 'flights',
        enabled: true,
        stats: {
          count: 17,
          status: 'fallback',
          fallback: true,
          source: 'adsb.lol',
          coverage: '250nm region',
          lastUpdate: Date.now(),
        },
      }),
    ),
  );
  assert.match(row, /250 מייל ימי/);
  assert.deepEqual(leftovers(row), []);
});

test('Hebrew uses one term for interference indicators, and one for "clear"', () => {
  const texts = Object.entries(he).flatMap(([key, value]) =>
    (typeof value === 'string' ? [value] : Object.values(value)).map((v) => [
      key,
      v,
    ]),
  );
  for (const [key, value] of texts) {
    assert.doesNotMatch(value, /אינדיקצי/, key);
    assert.doesNotMatch(value, /(?:שהיה|שמיים) נקי/, key);
  }
});

test('Hebrew replay: every recorded day is dated in Hebrew', async () => {
  const days = ['2025-06-13', '2023-10-16'].map((day) => ({
    day,
    label: 'English label',
    kind: 'comparison',
  }));
  const viewer = {};
  const { unbind } = bindFakeDraw(viewer);
  const layer = createGnssIntegrityLayer({
    source: { getSnapshot: async () => ({ rows: [], ageMs: 0 }) },
    viewAnchor: () => ({ latitude: 32, longitude: 35 }),
    coverageBbox: REGION_BBOX,
    replay: {
      days,
      loadPack: async (day) => ({
        ...replayPackGrid(),
        day,
        hours: { 7: [[0, 12, 6, 0]] },
      }),
    },
  });
  layer.init(viewer);
  layer.enable();
  setLocale('he');
  try {
    // Both days loaded: the line then compares them.
    for (const { day } of days) await layer.setReplay({ day, hour: 7 });
    const info = strip(layer.getRowControls().info);
    assert.match(info, /16 באוק׳ 2023, 07:00/);
    assert.match(info, /13 ביוני 2025/);
    assert.deepEqual(leftovers(info), []);
  } finally {
    setLocale('en');
    layer.disable();
    unbind();
  }
});
