import assert from 'node:assert/strict';
import test from 'node:test';
import { BRIEF_AT_EVENT, GO_TO_EVENT } from './briefAt.js';
import { bindPlaceSearch, goToPlace } from './placeSearch.js';
import { SEARCH_PLACES } from '../briefing/searchPlaces.js';

function setup() {
  const win = new EventTarget();
  const seen = [];
  win.addEventListener(GO_TO_EVENT, (e) => seen.push(['go', e.detail]));
  win.addEventListener(BRIEF_AT_EVENT, (e) => seen.push(['brief', e.detail]));
  const input = Object.assign(new EventTarget(), { value: '' });
  const list = { options: [], replaceChildren(...o) { this.options = o; } };
  const note = { hidden: true, textContent: '' };
  const doc = { createElement: () => ({ value: '' }) };
  bindPlaceSearch({ win, doc, input, list, note });
  return { win, seen, input, list, note };
}
const key = (input, k) => {
  const event = Object.assign(new Event('keydown'), { key: k, preventDefault() { this.prevented = true; } });
  input.dispatchEvent(event);
  return event;
};

test('the list offers every searchable place', () => {
  const { list } = setup();
  assert.equal(list.options.length, SEARCH_PLACES.length);
  assert.equal(list.options[0].value, SEARCH_PLACES[0].name);
});

test('a place goes to the map first (reticle, fly-over), then the briefing, as a click would', () => {
  const win = new EventTarget();
  const order = [];
  win.addEventListener(GO_TO_EVENT, () => order.push('go'));
  win.addEventListener(BRIEF_AT_EVENT, () => order.push('brief'));
  const result = goToPlace(win, "Be'er Sheva");
  assert.equal(result.place.id, 'be-er-sheva');
  assert.deepEqual(order, ['go', 'brief']);
});

test('Enter on a known place goes there and does not submit the form with old coordinates', () => {
  const { seen, input, note } = setup();
  input.value = 'haifa';
  const event = key(input, 'Enter');
  assert.equal(event.prevented, true);
  assert.deepEqual(seen.map(([name]) => name), ['go', 'brief']);
  assert.equal(seen[0][1].name, 'Haifa');
  assert.equal(input.value, 'Haifa', 'the box shows the place name');
  assert.equal(note.hidden, true);
});

test('an unknown text says so under the box and goes nowhere', () => {
  const { seen, input, note } = setup();
  input.value = 'Atlantis';
  key(input, 'Enter');
  assert.deepEqual(seen, []);
  assert.equal(note.hidden, false);
  assert.match(note.textContent, /No place called "Atlantis"/);
  assert.match(note.textContent, /click the map/);
});

test('the note clears when the person types again', () => {
  const { input, note } = setup();
  input.value = 'Atlantis';
  key(input, 'Enter');
  assert.equal(note.hidden, false);
  input.dispatchEvent(Object.assign(new Event('input'), { inputType: 'insertText' }));
  assert.equal(note.hidden, true);
});

test('choosing from the list (an input event with no typing) goes at once; typing a full name does not jump mid-word', () => {
  const { seen, input } = setup();
  input.value = 'Safed';
  input.dispatchEvent(Object.assign(new Event('input'), { inputType: 'insertText' }));
  assert.deepEqual(seen, [], 'typed text waits for Enter or the end of typing');
  input.dispatchEvent(Object.assign(new Event('input'), { inputType: 'insertReplacementText' }));
  assert.deepEqual(seen.map(([name]) => name), ['go', 'brief']);
});

test('Enter, then the box losing focus with the same value, briefs once (not twice)', () => {
  const { seen, input } = setup();
  input.value = 'Haifa';
  key(input, 'Enter');
  input.dispatchEvent(new Event('change')); // what blur does after a changed value
  assert.deepEqual(seen.map(([name]) => name), ['go', 'brief']);
});

test('the same place again after clicking back into the box, or after editing it, goes again', () => {
  const { seen, input } = setup();
  input.value = 'Haifa';
  key(input, 'Enter');
  input.dispatchEvent(new Event('focus'));
  input.dispatchEvent(new Event('change'));
  assert.equal(seen.length, 4, 'refocused: a new search');
  input.dispatchEvent(Object.assign(new Event('input'), { inputType: 'insertText' }));
  input.dispatchEvent(new Event('change'));
  assert.equal(seen.length, 6, 'edited: a new search');
});

test('leaving the box after typing a place goes there; an empty box does nothing', () => {
  const { seen, input, note } = setup();
  input.value = '';
  input.dispatchEvent(new Event('change'));
  assert.deepEqual(seen, []);
  assert.equal(note.hidden, true);
  input.value = 'Jericho';
  input.dispatchEvent(new Event('change'));
  assert.equal(seen[0][1].name, 'Jericho');
});
