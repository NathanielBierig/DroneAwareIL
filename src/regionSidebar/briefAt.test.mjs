import assert from 'node:assert/strict';
import test from 'node:test';
import {
  BRIEF_AT_EVENT,
  BRIEF_RENDERED_EVENT,
  GO_TO_EVENT,
  applyBriefAt,
  goToAskedSpot,
  hideHintOnFirstClick,
  scrollResultAfterMapClick,
} from './briefAt.js';

test('the click hint hides on the first map click, and not before', () => {
  const win = new EventTarget();
  const hint = { hidden: false };
  hideHintOnFirstClick(win, hint);
  assert.equal(hint.hidden, false, 'visible until someone clicks');
  win.dispatchEvent(new CustomEvent(BRIEF_AT_EVENT, { detail: { lat: 1, lon: 2 } }));
  assert.equal(hint.hidden, true);
});

test('the click hint also hides from its close button', () => {
  const win = new EventTarget();
  const hint = { hidden: false };
  const close = new EventTarget();
  hideHintOnFirstClick(win, hint, close);
  close.dispatchEvent(new Event('click'));
  assert.equal(hint.hidden, true);
});

test('a missing hint element is harmless', () => {
  assert.doesNotThrow(() => hideHintOnFirstClick(new EventTarget(), null));
});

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

test('the result scrolls into view after a map click, but not after other briefings', () => {
  const win = new EventTarget();
  const calls = [];
  scrollResultAfterMapClick(win, () => ({
    scrollIntoView: (options) => calls.push(options),
  }));
  win.dispatchEvent(new Event(BRIEF_RENDERED_EVENT));
  assert.equal(calls.length, 0, 'the first briefing does not scroll');
  win.dispatchEvent(new Event(BRIEF_AT_EVENT));
  win.dispatchEvent(new Event(BRIEF_RENDERED_EVENT));
  assert.equal(calls.length, 1);
  assert.equal(calls[0].block, 'start');
  win.dispatchEvent(new Event(BRIEF_RENDERED_EVENT));
  assert.equal(calls.length, 1, 'only once per click');
});

test('only a person pressing Brief moves the map; a submit from code does not', () => {
  const win = new EventTarget();
  const gone = [];
  win.addEventListener(GO_TO_EVENT, (e) => gone.push(e.detail));
  const target = { lat: 33, lon: 35.5, place: 'x' };
  goToAskedSpot(win, null, target);
  goToAskedSpot(win, undefined, target);
  assert.equal(gone.length, 0, 'first load, language switch, map click');
  goToAskedSpot(win, { id: 'go' }, target);
  assert.deepEqual(gone, [{ lat: 33, lon: 35.5 }]);
});

test('the result also scrolls into view after Brief or a place search', () => {
  const win = new EventTarget();
  const calls = [];
  scrollResultAfterMapClick(win, () => ({
    scrollIntoView: () => calls.push(1),
  }));
  win.dispatchEvent(new Event(GO_TO_EVENT));
  win.dispatchEvent(new Event(BRIEF_RENDERED_EVENT));
  assert.equal(calls.length, 1);
});
