// Layer status texts arrive as English data and show in the UI language by
// their shape; English shows exactly as it came.
import assert from 'node:assert/strict';
import test from 'node:test';
import { setLocale, t } from '../i18n/index.js';
import { translateFeedError, translateStatusLine } from './statusText.js';

function inLocale(locale, run) {
  setLocale(locale);
  try {
    return run();
  } finally {
    setLocale('en');
  }
}

const STATUS_LINES = ['Loading worldwide map · Map unavailable'];

test('en: status lines and errors show as they came', () => {
  setLocale('en');
  for (const text of [
    ...STATUS_LINES,
    'ECCC HTTP 503',
    'Upstream response too large',
  ]) {
    assert.equal(translateFeedError(text), text);
    assert.equal(translateStatusLine(text), text);
  }
});

test('en: adsb.lol hiccups read as plain words, not a server status', () => {
  setLocale('en');
  assert.equal(
    translateFeedError('GNSS feed unavailable (HTTP 502)'),
    'GNSS feed paused, retrying in a few minutes',
  );
  assert.equal(
    translateFeedError('GNSS feed rate limited (HTTP 429)'),
    'GNSS feed busy, retrying in a few minutes',
  );
  assert.equal(
    translateFeedError('Flights HTTP 503'),
    'Flights paused, retrying in a few minutes',
  );
  // Not a hiccup: a 404 still says what happened.
  assert.equal(
    translateFeedError('GNSS feed unavailable (HTTP 404)'),
    'GNSS feed unavailable (HTTP 404)',
  );
});

for (const locale of ['he']) {
  test(`${locale}: a known error shows its catalog entry`, () => {
    inLocale(locale, () => {
      const text = 'Upstream response too large';
      assert.notEqual(t(text), text, 'the catalog has the entry');
      assert.equal(translateFeedError(text), t(text));
    });
  });
}
