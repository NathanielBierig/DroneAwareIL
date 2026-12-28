// Help against the numbers the map draws with (issue 122).
import '../testSupport/registerDom.mjs';
import assert from 'node:assert/strict';
import test from 'node:test';
import he from '../i18n/locales/he.json' with { type: 'json' };
import { COVERAGE_MIN_AIRCRAFT } from '../layers/gnss/coverage.js';
import {
  GNSS_RECENT_MS,
  SHARE_ALPHA,
  createGnssLook,
  shareKind,
} from '../layers/gnss/look.js';
import {
  GNSS_LIVE_WINDOW_MS,
  GNSS_SHARE_HIGH_PERCENT as HIGH,
  GNSS_SHARE_MEDIUM_PERCENT as MEDIUM,
} from '../layers/gnss/records.js';
import { setLocale } from '../i18n/index.js';
import { renderHelpContent } from './helpPanel.js';

const recent = GNSS_RECENT_MS / 3.6e6;
const window_ = GNSS_LIVE_WINDOW_MS / 3.6e6;

test('the shade steps and hours in Help are the ones the map draws with', () => {
  const text = renderHelpContent(document).textContent;
  for (const line of [
    `Last ${recent} h: high, low-accuracy share over ${HIGH}%`,
    `Last ${recent} h: medium, low-accuracy share ${MEDIUM}–${HIGH}%`,
    `Last ${recent} h: low, low-accuracy share up to ${MEDIUM}%`,
    `Indicators earlier in ${window_} h`,
    `Aircraft seen, no indicators in ${window_} h`,
  ])
    assert.ok(text.includes(line), line);
  // The edges as the map reads them.
  const kind = (percentDegraded) => shareKind({ percentDegraded }, 0);
  assert.equal(kind(HIGH + 0.1), 'share-high');
  assert.equal(kind(HIGH), 'share-mid');
  assert.equal(kind(MEDIUM), 'share-low');
  assert.equal(Object.keys(SHARE_ALPHA).length, 3);
  assert.ok(COVERAGE_MIN_AIRCRAFT > 1, 'thin hexes are not drawn');
});

test('a replayed day is described by the looks it really draws', () => {
  const text = renderHelpContent(document).textContent;
  assert.ok(
    text.includes(
      `A replayed day looks the same, with the same ${MEDIUM}% and ${HIGH}% steps. A shaded hex had indicators in the ${recent} h up to the chosen hour, a striped one earlier that day.`,
    ),
  );
  assert.doesNotMatch(text, /score|dots/);
  // Too few aircraft: nothing is drawn, so the swatch is the empty one.
  const last =
    renderHelpContent(document).querySelectorAll('.help-key')[1]
      .lastElementChild;
  assert.ok(last.querySelector('.help-swatch--empty'));
  // The look module never draws dots for a small hex.
  const look = createGnssLook({ createCanvas: () => null });
  for (const kind of [...Object.keys(SHARE_ALPHA), 'share-normal'])
    assert.equal(look.style(kind).fill?.image, undefined);
});

test('Hebrew: a layer turning on is not called an operator', () => {
  assert.notEqual(he.ENABLING, he.Operator);
});

test('with a recorded day on the map, the key rows speak of that day', () => {
  const banner = document.createElement('div');
  banner.id = 'replay-banner';
  banner.hidden = true;
  document.body.replaceChildren(banner);
  assert.match(renderHelpContent(document).textContent, /in 24 h/);
  banner.hidden = false;
  const [, hexes] = renderHelpContent(document).querySelectorAll('.help-key');
  assert.match(hexes.textContent, /Indicators earlier on this recorded day/);
  assert.match(hexes.textContent, /no indicators so far that day/);
  assert.doesNotMatch(hexes.textContent, /24 h/);
  document.body.replaceChildren();
});

test('Hebrew: the percent sign stays with its number', () => {
  setLocale('he');
  const text = renderHelpContent(document).textContent;
  setLocale('en');
  assert.ok(text.includes(`\u2068${MEDIUM}%\u2069`));
  assert.ok(text.includes(`\u2068${HIGH}%\u2069`));
});
