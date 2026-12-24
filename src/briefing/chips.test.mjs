import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { normalizeAircraftId } from './chips.js';
import { AIRCRAFT_PROFILES, DEFAULT_AIRCRAFT_ID } from './profiles.js';

// The chips are static markup in briefing.html: the project's UI-kit scan
// forbids hand-built controls in script, so this test keeps the page and the
// profile data from drifting apart.
const page = readFileSync(
  new URL('../../briefing.html', import.meta.url),
  'utf8',
);
const picker =
  /<fieldset id="aircraft"[\s\S]*?<\/fieldset>/.exec(page)?.[0] ?? '';
const radios = [
  ...picker.matchAll(
    /<input type="radio" name="aircraft" value="([^"]+)"( checked)? \/><span(?: data-i18n| translate="no")>([^<]+)<\/span>/g,
  ),
].map((m) => ({ id: m[1], checked: Boolean(m[2]), name: m[3] }));

test('the page has an Aircraft radio group', () => {
  assert.ok(picker, 'the fieldset exists');
  assert.match(picker, /<legend data-i18n>Aircraft<\/legend>/);
  assert.match(picker, /role="radiogroup"/);
  assert.match(picker, /aria-label="Aircraft class"/);
});

test('the radios are exactly the profiles, in order, with the profile names', () => {
  assert.deepEqual(
    radios.map((r) => [r.id, r.name]),
    AIRCRAFT_PROFILES.map((p) => [p.id, p.name]),
  );
});

test('exactly the default class is checked', () => {
  assert.deepEqual(
    radios.filter((r) => r.checked).map((r) => r.id),
    [DEFAULT_AIRCRAFT_ID],
  );
});

test('all radios share one name so the arrow keys move between them', () => {
  const names = new Set(
    [...picker.matchAll(/name="([^"]+)"/g)].map((m) => m[1]),
  );
  assert.deepEqual([...names], ['aircraft']);
});

test('an unknown selection falls back to the default class', () => {
  assert.equal(normalizeAircraftId('mystery'), DEFAULT_AIRCRAFT_ID);
  assert.equal(normalizeAircraftId(null), DEFAULT_AIRCRAFT_ID);
  assert.equal(normalizeAircraftId(undefined), DEFAULT_AIRCRAFT_ID);
  assert.equal(normalizeAircraftId('fpv'), 'fpv');
});

test('the altitude list follows the aircraft class, with the class default selected', async () => {
  const { altitudeOptionsHtml } = await import('./chips.js');
  const uav = altitudeOptionsHtml('large-uav');
  assert.match(uav, /<option value="3000">3000 m<\/option>/);
  assert.match(uav, /<option value="1000" selected>1000 m<\/option>/);
  assert.doesNotMatch(uav, /value="60"/);
  const fpv = altitudeOptionsHtml('fpv');
  assert.match(fpv, /<option value="60" selected>60 m<\/option>/);
  assert.doesNotMatch(fpv, /value="3000"/);
});

test('an unknown class gets the default class altitudes', async () => {
  const { altitudeOptionsHtml } = await import('./chips.js');
  assert.equal(altitudeOptionsHtml('nope'), altitudeOptionsHtml('small-quad'));
});

test('in Hebrew the altitude list and a fresh age are in Hebrew', async () => {
  const { altitudeOptionsHtml } = await import('./chips.js');
  const { agoText } = await import('../layers/gnss/explain.js');
  const { setLocale, t } = await import('../i18n/index.js');
  setLocale('he');
  try {
    const list = altitudeOptionsHtml('small-quad').replace(
      /[\u2068\u2069]/g,
      '',
    );
    assert.match(list, /<option value="120" selected>120 מ׳<\/option>/);
    assert.equal(agoText(0, t), 'לפני פחות מדקה');
  } finally {
    setLocale('en');
  }
});
