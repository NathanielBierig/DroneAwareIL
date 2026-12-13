// The voice card names a preset city in the interface language in the
// fly-to headline and the nearest-aircraft distance line; what the model
// says stays English.
import assert from 'node:assert/strict';
import test from 'node:test';
import { setLocale } from '../i18n/index.js';
import { SPEECH_BUILDERS } from './speech.js';

function inLocale(locale, run) {
  setLocale(locale);
  try {
    return run();
  } finally {
    setLocale('en');
  }
}

const FLY = { ok: true, arrived: true, label: 'Tokyo' };
const NEAREST = {
  ok: true,
  layerId: 'flights',
  location: { label: 'Tokyo' },
  aircraft: { callsign: 'JAL123', distanceKm: 12, altitudeM: 3000 },
  feed: {},
};

test('the fly-to headline shows the city in the interface language', () => {
  assert.equal(SPEECH_BUILDERS.fly_to_location(FLY).display.title, 'Tokyo');
  const he = inLocale('he', () => SPEECH_BUILDERS.fly_to_location(FLY));
  assert.equal(he.display.title, 'טוקיו');
  assert.match(he.say, /Tokyo/);
});

test('the nearest-aircraft distance line shows the city in the interface language', () => {
  const en = SPEECH_BUILDERS.select_nearest_aircraft(NEAREST);
  assert.match(en.display.lines[0], /from Tokyo$/);
  const he = inLocale('he', () =>
    SPEECH_BUILDERS.select_nearest_aircraft(NEAREST),
  );
  assert.match(he.display.lines[0], /טוקיו/);
  assert.match(he.say, /Tokyo/);
});
