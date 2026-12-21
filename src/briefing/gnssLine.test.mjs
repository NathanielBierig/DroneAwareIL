import { gnssShare } from '../layers/gnss/records.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { gnssIndicatorLine, gnssIndicatorHtml } from './gnssLine.js';
import { renderBriefing } from './render.js';
import { assessBriefing } from './engine.js';
import { recencyKind } from '../layers/gnss/look.js';

const around = (aircraft, degraded, coverage = 'observed') => ({
  coverage,
  aircraft,
  degraded,
  // As `gnssAround` scores it: the map's share and tiers (issue 56).
  ...gnssShare(aircraft, degraded),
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

test('the html names the tone as text and escapes; the awareness line is left to the top of the briefing', () => {
  const html = gnssIndicatorHtml(around(30, 12));
  assert.match(html, /GNSS interference indicators/);
  assert.match(html, /class="gnss-indicators tone-jamming"/);
  assert.doesNotMatch(html, /Awareness only/);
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

// ---- Ticket 11: the briefing says what the map's purple hex says ----

const MIN = 60_000;
const HOUR = 60 * MIN;
// As `gnssAround` gives it: the look comes from the map's recencyKind.
const flagged = (aircraft, degraded, flaggedAgoMs, observedAgoMs = 0) => ({
  ...around(aircraft, degraded),
  flaggedAgoMs,
  observedAgoMs,
  look: recencyKind({ state: 'observed' }, {}, { flaggedAgoMs, observedAgoMs }),
});

test('a hex flagged recently: same look name and last-seen time as the map card', () => {
  const line = gnssIndicatorLine(flagged(30, 12, 45 * MIN));
  assert.match(line.text, /^Jamming-like indicators/);
  assert.match(line.text, /Indicators last seen 45m ago\.$/);
  assert.equal(line.lastSeen, 'Indicators last seen 45m ago');
  assert.equal(line.look, 'Interference indicators in the last 3 h');
});

test('a short episode diluted over 24 h does not read "no indicators": it gives the look and last-seen time', () => {
  // 200 aircraft, 3 degraded: the 24 h level is low, but the map draws it purple.
  const line = gnssIndicatorLine(flagged(200, 3, HOUR));
  assert.doesNotMatch(line.text, /No indicators/);
  assert.equal(line.text, 'Interference indicators in the last 3 h. Indicators last seen 60m ago.');
});

test('an earlier episode names the striped or outlined look, and never a cause', () => {
  const unseen = gnssIndicatorLine(flagged(200, 3, 6 * HOUR, 6 * HOUR));
  const cleared = gnssIndicatorLine(flagged(200, 3, 6 * HOUR, MIN));
  assert.match(unseen.text, /^Indicators earlier in 24 h, no aircraft since\. Indicators last seen 6h ago\.$/);
  assert.match(cleared.text, /^Indicators earlier in 24 h, newer reports looked normal\. Indicators last seen 6h ago\.$/);
  for (const line of [unseen, cleared])
    assert.doesNotMatch(line.text, /jamming detected|is jamming|spoof|transmitter|confirmed/i);
});

test('nothing flagged in 24 h keeps the old wording, with no last-seen time', () => {
  const line = gnssIndicatorLine(flagged(30, 1, null));
  assert.equal(line.label, 'none-in-held-data');
  assert.equal(line.lastSeen, null);
  assert.match(line.text, /not a clearance/);
});

test('the html carries the last-seen sentence', () => {
  assert.match(gnssIndicatorHtml(flagged(200, 3, HOUR)), /Indicators last seen 60m ago\./);
});
