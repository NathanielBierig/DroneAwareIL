// Issue 118: while the GNSS window fills, no text claims the hours it does not
// hold. Issue 119: a feed that never answers counts as missing.
import assert from 'node:assert/strict';
import test from 'node:test';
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
