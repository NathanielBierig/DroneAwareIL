import assert from 'node:assert/strict';
import test from 'node:test';
import { BRIEF_AT_EVENT, GO_TO_EVENT } from './briefAt.js';
import { bindPlaceSearch, goToPlace } from './placeSearch.js';
import { fakeElement } from './placeSearch.fake.mjs';

function setup() {
  const win = new EventTarget();
  const seen = [];
  win.addEventListener(GO_TO_EVENT, (e) => seen.push(['go', e.detail]));
  win.addEventListener(BRIEF_AT_EVENT, (e) => seen.push(['brief', e.detail]));
  const input = fakeElement();
  const list = fakeElement();
  const note = fakeElement();
  const doc = { createElement: fakeElement };
  bindPlaceSearch({ win, doc, input, list, note });
  return { win, seen, input, list, note };
}
const key = (input, k) => {
  const event = Object.assign(new Event('keydown'), { key: k, preventDefault() { this.prevented = true; } });
  input.dispatchEvent(event);
  return event;
};

const type = (input, text) => {
  input.value = text;
  input.dispatchEvent(new Event('input'));
};
const rows = (list) => list.children.map((row) => row.textContent);

test('typing opens suggestions; a tap on one goes there and closes them', () => {
  const { seen, input, list } = setup();
  assert.equal(list.hidden, true);
  type(input, 'ramat');
  assert.equal(list.hidden, false);
  assert.equal(input.getAttribute('aria-expanded'), 'true');
  assert.ok(rows(list).includes('Ramat Gan'));
  assert.deepEqual(seen, [], 'typing alone moves nothing');
  const press = new Event('mousedown', { cancelable: true });
  const row = list.children[rows(list).indexOf('Ramat Gan')];
  row.dispatchEvent(press);
  assert.equal(press.defaultPrevented, true, 'the box keeps the focus');
  row.dispatchEvent(new Event('click'));
  assert.deepEqual(seen.map(([name]) => name), ['go', 'brief']);
  assert.equal(input.value, 'Ramat Gan');
  assert.equal(list.hidden, true);
  input.dispatchEvent(new Event('change'));
  assert.equal(seen.length, 2, 'leaving the box does not brief again');
});

test('arrows and Enter pick a row, Escape closes the list', () => {
  const { seen, input, list } = setup();
  type(input, 'ramat');
  const [, second] = rows(list);
  key(input, 'ArrowDown');
  key(input, 'ArrowDown');
  assert.equal(input.getAttribute('aria-activedescendant'), 'place-option-1');
  key(input, 'Enter');
  assert.equal(seen[0][1].name, second);
  type(input, 'ramat');
  key(input, 'Escape');
  assert.equal(list.hidden, true);
  assert.equal(seen.length, 2);
});

test('places that share a name say what they are near, and Enter asks to pick', () => {
  const { seen, input, list, note } = setup();
  type(input, 'Arraba');
  assert.equal(rows(list).filter((text) => /^Arraba, near /.test(text)).length, 2);
  key(input, 'Enter');
  assert.deepEqual(seen, []);
  assert.match(note.textContent, /Several places match/);
  assert.equal(list.hidden, false);
  list.children[1].dispatchEvent(new Event('click'));
  input.dispatchEvent(new Event('change'));
  assert.equal(seen.length, 2, 'a picked shared name is not asked again');
  assert.equal(note.hidden, true);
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
