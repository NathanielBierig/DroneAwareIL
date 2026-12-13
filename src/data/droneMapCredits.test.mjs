import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DRONE_MAP_CREDITS } from './droneMapCredits.js';
import { registerDataCredits } from './dataCredits.js';
import { bindFakeCesiumCredits } from '../testSupport/fakeCreditsPort.mjs';

const text = () => DRONE_MAP_CREDITS.map((c) => c.html).join('\n');

test('the attribution lists the sources this map uses', () => {
  for (const name of [
    /AIP Israel/,
    /openaip\.net/,
    /OurAirports/,
    /adsb\.lol/,
    /ODbL/,
    /aviationweather\.gov/,
    /Open-Meteo/,
    /CC BY 4\.0/,
    /nowCOAST/,
    /GFS/,
    /EASA/,
  ]) {
    assert.match(text(), name);
  }
});

test('the attribution drops the upstream app’s unrelated sources', () => {
  // UX review 2026-12-13: the lightbox listed ~100 upstream sources (CCTV,
  // bike share, ISS, ski pistes) and "Military flights", which this map never shows.
  for (const unrelated of [/CCTV/i, /ISS/, /Ski/i, /bike/i, /Military/i, /OpenSky/]) {
    assert.doesNotMatch(text(), unrelated);
  }
});

test('every drone map credit has a unique key and some markup', () => {
  const keys = DRONE_MAP_CREDITS.map((c) => c.key);
  assert.equal(new Set(keys).size, keys.length);
  for (const c of DRONE_MAP_CREDITS) assert.ok(c.html.trim());
});

test('the app registers the drone map list by default', () => {
  const visible = new Set();
  const viewer = bindFakeCesiumCredits({
    creditDisplay: {
      addStaticCredit: (c) => visible.add(c),
      removeStaticCredit: (c) => visible.delete(c),
    },
    scene: { requestRender() {} },
  });
  registerDataCredits(viewer, DRONE_MAP_CREDITS);
  const shown = [...visible].map((c) => c.html).join('\n');
  assert.match(shown, /AIP Israel/);
  assert.doesNotMatch(shown, /CCTV/);
  const scene = readFileSync(new URL('../app/scene.js', import.meta.url), 'utf8');
  assert.match(scene, /registerDataCredits\(viewer, credits \?\? DRONE_MAP_CREDITS\)/);
});
