import assert from 'node:assert/strict';
import test from 'node:test';
import { aircraftChipsHtml, normalizeAircraftId } from './chips.js';
import { AIRCRAFT_PROFILES, DEFAULT_AIRCRAFT_ID } from './profiles.js';

test('the chips are a labelled radio group with one radio per class', () => {
  const html = aircraftChipsHtml(DEFAULT_AIRCRAFT_ID);
  assert.match(html, /role="radiogroup"/);
  assert.match(html, /aria-label="Aircraft class"/);
  assert.equal((html.match(/type="radio"/g) ?? []).length, AIRCRAFT_PROFILES.length);
  for (const p of AIRCRAFT_PROFILES) {
    assert.ok(html.includes(`value="${p.id}"`), p.id);
    assert.ok(html.includes(`<span>${p.name}</span>`), p.name);
  }
});

test('all radios share one name so the arrow keys move between them', () => {
  const names = new Set([...aircraftChipsHtml('fpv').matchAll(/name="([^"]+)"/g)].map((m) => m[1]));
  assert.deepEqual([...names], ['aircraft']);
});

test('exactly the selected class is checked', () => {
  const html = aircraftChipsHtml('large-uav');
  assert.equal((html.match(/ checked/g) ?? []).length, 1);
  assert.match(html, /value="large-uav" checked/);
});

test('an unknown selection falls back to the default class', () => {
  assert.match(aircraftChipsHtml('mystery'), new RegExp(`value="${DEFAULT_AIRCRAFT_ID}" checked`));
  assert.equal(normalizeAircraftId('mystery'), DEFAULT_AIRCRAFT_ID);
  assert.equal(normalizeAircraftId(null), DEFAULT_AIRCRAFT_ID);
  assert.equal(normalizeAircraftId(undefined), DEFAULT_AIRCRAFT_ID);
  assert.equal(normalizeAircraftId('fpv'), 'fpv');
});
