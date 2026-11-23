import assert from 'node:assert/strict';
import test from 'node:test';
import { BRIEF_AT_EVENT, applyBriefAt } from './briefAt.js';

const fakeForm = () => {
  const log = [];
  const el = (name) => ({ value: '', name });
  const place = Object.assign(el('place'), {
    dispatchEvent(e) {
      log.push(`change:${e.type}`);
    },
  });
  const lat = el('lat');
  const lon = el('lon');
  const form = { requestSubmit: () => log.push('submit') };
  return { place, lat, lon, form, log };
};

test('the event name is namespaced', () => {
  assert.equal(BRIEF_AT_EVENT, 'region:brief-at');
});

test('a spot fills the custom coordinates, switches the place list, and submits', () => {
  const f = fakeForm();
  applyBriefAt(f, { lat: 32.0123456, lon: 34.8987654 });
  assert.equal(f.place.value, 'custom');
  assert.equal(f.lat.value, '32.0123');
  assert.equal(f.lon.value, '34.8988');
  assert.deepEqual(f.log, ['change:change', 'submit']);
});

test('coordinates that are not finite numbers are ignored', () => {
  const f = fakeForm();
  applyBriefAt(f, { lat: NaN, lon: 34 });
  applyBriefAt(f, { lat: 32 });
  applyBriefAt(f, null);
  assert.deepEqual(f.log, []);
  assert.equal(f.place.value, '');
});

test('a spot outside the coverage region still briefs, and the page says no data where it has none', () => {
  const f = fakeForm();
  applyBriefAt(f, { lat: 48.1, lon: 11.5 });
  assert.equal(f.lat.value, '48.1000');
  assert.deepEqual(f.log, ['change:change', 'submit']);
});
