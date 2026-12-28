// Issue 118: while the GNSS window fills, no text claims the hours it does not
// hold. Issue 119: a feed that never answers counts as missing.
import assert from 'node:assert/strict';
import test from 'node:test';
import { readFileSync } from 'node:fs';
import { explainGnssHex } from '../layers/gnss/explain.js';
import { zoneAnswer } from './feedShapes.js';
import { normalizeDroneAirspaceSnapshot } from '../layers/droneAirspace/records.js';
import { latLngToCell } from 'h3-js';
import { assessBriefing } from './engine.js';
import { gnssIndicatorLine } from './gnssLine.js';
import { conditionTiles } from './levels.js';
import { briefPlace, FEED_TIMEOUT_MS } from './page.js';
import { setLocale } from '../i18n/index.js';

const HOUR = 3_600_000;
const gnss = (over = {}) => ({
  coverage: 'observed',
  aircraft: 20,
  degraded: 0,
  percent: 0,
  level: 'low',
  ageMs: 1000,
  look: 'normal',
  flaggedAgoMs: null,
  filling: true,
  filledMs: HOUR / 2,
  ...over,
});
/** Everything the briefing says about GNSS. */
function said(g) {
  const brief = assessBriefing({
    now: Date.now(),
    altitudeM: 120,
    gnss: g,
    weather: null,
  });
  const reason = brief.reasons.find((r) => r.component === 'gnss');
  const tile = conditionTiles(brief)[0];
  return [
    reason.text,
    reason.evidence,
    tile.detail,
    ...tile.lines,
    gnssIndicatorLine(g).text,
  ].join(' | ');
}
const DAY = /24[ -]?h|24 שעות|24 השעות/;

test('a window 30 minutes old names 30 minutes, never 24 or 3 hours', () => {
  try {
    for (const locale of ['en', 'he']) {
      setLocale(locale);
      for (const over of [
        {},
        { look: 'recent', level: 'high', percent: 40, flaggedAgoMs: 60_000 },
        { look: 'recent', level: 'medium', percent: 15, flaggedAgoMs: 60_000 },
        { look: 'recent', level: 'low', percent: 5, flaggedAgoMs: 60_000 },
      ]) {
        const text = said(gnss(over));
        assert.match(text, /30[^ ]? (min|דק׳)/u, text);
        assert.doesNotMatch(text, DAY, text);
        assert.doesNotMatch(text, /Last 3 h|3 השעות/, text);
      }
    }
  } finally {
    setLocale('en');
  }
});

test('a window 5 hours old names 5 hours, and a full one still says 24', () => {
  const text = said(gnss({ filledMs: 5 * HOUR }));
  assert.match(text, /Earlier in 5 h: not flagged/);
  assert.doesNotMatch(text, DAY);
  assert.match(
    said(gnss({ filling: false, filledMs: 24 * HOUR })),
    /last 24 hours/,
  );
});

test('the Hebrew for a filling window reads with minutes or hours', () => {
  try {
    setLocale('he');
    const minutes = said(gnss());
    const hours = said(gnss({ filledMs: 5 * HOUR }));
    assert.match(hours, /5[^ ]? שע׳/u);
    for (const text of [minutes, hours])
      assert.doesNotMatch(text, /(דק׳|[^ ]ש׳)[^ ]? האחרונות| ש׳/u, text);
  } finally {
    setLocale('en');
  }
});

test('the page says old GNSS data is old, and a future report has no age', async () => {
  const real = globalThis.fetch;
  globalThis.fetch = async (url) => {
    const body = String(url).includes('gnss')
      ? {
          ageMs: 4 * HOUR,
          window: {
            resolution: 5,
            cells: [{ id: latLngToCell(32.0853, 34.7818, 5), aircraft: 20 }],
          },
        }
      : String(url).includes('metar')
        ? {
            rows: [
              {
                icao: 'LLBG',
                lat: 32,
                lon: 34.9,
                observedAt: Date.now() + 86_400_000,
              },
            ],
          }
        : {};
    return { ok: true, json: async () => body };
  };
  try {
    const html = await briefPlace({
      lat: 32.0853,
      lon: 34.7818,
      altitudeM: 120,
    });
    assert.match(html, /more than 3 hours old or undated/);
    assert.doesNotMatch(html, /GNSS feed is unavailable/);
    assert.match(html, /weather unavailable/);
  } finally {
    globalThis.fetch = real;
  }
});

test('a feed that never answers counts as missing after the time limit', async () => {
  assert.equal(FEED_TIMEOUT_MS, 10_000);
  const real = globalThis.fetch;
  // AbortSignal.timeout does not hold the process open by itself.
  const alive = setInterval(() => {}, 1000);
  globalThis.fetch = (url, { signal } = {}) =>
    new Promise((_, reject) => {
      signal?.addEventListener('abort', () => reject(signal.reason));
    });
  try {
    const html = await briefPlace({
      lat: 32.0853,
      lon: 34.7818,
      altitudeM: 120,
      timeoutMs: 20,
    });
    assert.doesNotMatch(html, /data-verdict="GO"/);
    assert.match(html, /No weather report from a station/);
    assert.match(html, /The GNSS feed is unavailable/);
    assert.match(html, /Zone data is unavailable/);
  } finally {
    clearInterval(alive);
    globalThis.fetch = real;
  }
});

test('3 h 20 min of data never reads "Earlier in 3 h" (issue 129)', () => {
  const soon = said(gnss({ filledMs: 3 * HOUR + 60_000 }));
  assert.match(soon, /Last 3 h: not flagged/);
  assert.doesNotMatch(soon, /Earlier in/);
  assert.match(
    said(gnss({ filledMs: 3 * HOUR + 20 * 60_000 })),
    /Last 3 h: not flagged\. Earlier in 3\.3 h: not flagged/,
  );
  for (const look of ['earlier-unseen', 'earlier-cleared']) {
    const text = said(
      gnss({ look, flaggedAgoMs: 4 * HOUR, filledMs: 5 * HOUR }),
    );
    assert.match(text, /Earlier in 5 h: flagged/);
    assert.doesNotMatch(text, /in 24 h/);
  }
});

test('a broken feed answer is a missing feed, never a crash or "no zone"', async () => {
  const real = globalThis.fetch;
  const broken = [
    null,
    { rows: null },
    { rows: [null] },
    { rows: [{ lat: 32, lon: 34.9, hours: [null], periods: [null] }] },
    { rows: [{ polygons: [[null]] }] },
    { rows: [{ polygons: [] }] },
    { rows: [{ polygons: [[[]]] }] },
    { rows: [{ polygons: null }], window: { cells: [null], resolution: 'x' } },
  ];
  try {
    for (const body of broken) {
      globalThis.fetch = async () => ({ ok: true, json: async () => body });
      const html = await briefPlace({
        lat: 32.0853,
        lon: 34.7818,
        altitudeM: 120,
      });
      const name = JSON.stringify(body);
      assert.match(html, /Zone data is unavailable/, name);
      assert.doesNotMatch(html, /No zone drawn|data-verdict="GO"/, name);
      assert.match(html, /No weather report from a station/, name);
    }
  } finally {
    globalThis.fetch = real;
  }
});

test('the shipped zone file passes the zone check', () => {
  const rows = normalizeDroneAirspaceSnapshot(
    JSON.parse(
      readFileSync(
        new URL('../data/zones/regional-zones.geojson', import.meta.url),
        'utf8',
      ),
    ),
  );
  assert.ok(zoneAnswer({ rows }));
});

test('just past 3 h an earlier flag never reads "Earlier in 3 h" (issue 129)', () => {
  for (const look of ['earlier-unseen', 'earlier-cleared']) {
    const text = said(
      gnss({
        look,
        flaggedAgoMs: 3 * HOUR + 60_000,
        filledMs: 3 * HOUR + 3 * 60_000,
      }),
    );
    assert.match(text, /Last 3 h: not flagged/);
    assert.doesNotMatch(text, /Earlier in|24 h/);
  }
});

test('the hex card title names the hours held while the window fills (issue 129)', () => {
  for (const kind of ['earlier-unseen', 'earlier-cleared']) {
    const hex = { kind, flaggedAgoMs: 4 * HOUR };
    assert.match(
      explainGnssHex({ ...hex, heldHours: '5' }).title,
      /earlier in 5 h/,
    );
    assert.match(explainGnssHex(hex).title, /earlier in 24 h/);
  }
});
