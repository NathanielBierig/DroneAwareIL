import assert from 'node:assert/strict';
import test from 'node:test';
import { gnssIndicatorLine, gnssIndicatorHtml } from './gnssLine.js';
import { renderBriefing } from './render.js';
import { assessBriefing } from './engine.js';

const around = (aircraft, degraded, coverage = 'observed') => ({
  coverage,
  aircraft,
  degraded,
  percent: aircraft ? (100 * Math.max(0, degraded - 1)) / aircraft : 0,
  level: 'low',
  ageMs: 1000,
});

test('many aircraft with low accuracy: jamming-like indicators, with the disclaimer and the live caveat', () => {
  const line = gnssIndicatorLine(around(30, 12));
  assert.equal(line.label, 'jamming-like');
  assert.equal(line.tone, 'jamming');
  assert.match(line.text, /^Jamming-like indicators/);
  assert.match(line.note, /Position clusters cannot be checked on live data/);
  assert.equal(line.disclaimer, 'Awareness only, not for flight decisions.');
});

test('enough aircraft and nothing flagged is "no indicators in held data", never clear', () => {
  const line = gnssIndicatorLine(around(30, 1));
  assert.equal(line.label, 'none-in-held-data');
  assert.match(line.text, /not a clearance/);
});

test('few aircraft, none seen or a failed feed is not enough data, never clear', () => {
  for (const g of [around(4, 4), around(0, 0, 'no-data'), null])
    assert.equal(gnssIndicatorLine(g).label, 'not-enough-data');
});

test('a failed feed says the feed is unavailable, not that there are too few aircraft', () => {
  const line = gnssIndicatorLine(null);
  assert.equal(line.text, 'The GNSS feed is unavailable. Not the same as clear.');
  assert.match(gnssIndicatorHtml(null), /The GNSS feed is unavailable/);
  assert.match(gnssIndicatorLine(around(0, 0, 'no-data')).text, /^Not enough aircraft/);
});

test('the html names the tone as text, escapes, and says awareness only', () => {
  const html = gnssIndicatorHtml(around(30, 12));
  assert.match(html, /GNSS interference indicators/);
  assert.match(html, /class="gnss-indicators tone-jamming"/);
  assert.match(html, /Awareness only, not for flight decisions\./);
  assert.equal(/jamming detected|is jamming|confirmed/i.test(html), false);
});

test('the briefing page carries the line when given', () => {
  const brief = assessBriefing({ now: 0, altitudeM: 120, gnss: around(30, 12), weather: null, outlook: null });
  const html = renderBriefing(brief, { lat: 32, lon: 35, gnssLineHtml: gnssIndicatorHtml(around(30, 12)) });
  assert.match(html, /gnss-indicators/);
  assert.equal(renderBriefing(brief, { lat: 32, lon: 35 }).includes('gnss-indicators'), false);
});

// Issue 17: the line follows the map's recency look when the answer has it.
test('a hex the map draws purple is never "no indicators", even at a low 24 h share', () => {
  for (const look of ['recent', 'earlier-unseen', 'earlier-cleared'])
    assert.equal(gnssIndicatorLine({ ...around(200, 3), look }).label, 'jamming-like');
});

test('a hex never flagged is "no indicators in held data", even at a high 24 h share', () => {
  assert.equal(gnssIndicatorLine({ ...around(30, 12), look: 'normal' }).label, 'none-in-held-data');
});

test('a thin hex never flagged is not enough data', () => {
  assert.equal(gnssIndicatorLine({ ...around(3, 0, 'sparse'), look: 'sparse' }).label, 'not-enough-data');
});
