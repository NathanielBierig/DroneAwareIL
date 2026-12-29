import assert from 'node:assert/strict';
import test from 'node:test';
import { homeEdgeOf, trackHomeEdge } from './homeEdge.js';

test('the bar edge follows which way the phone was turned', () => {
  assert.equal(homeEdgeOf({ orientation: 90 }), 'right');
  assert.equal(homeEdgeOf({ orientation: -90 }), 'left');
  assert.equal(homeEdgeOf({ screen: { orientation: { angle: 90 } } }), 'right');
  assert.equal(homeEdgeOf({ screen: { orientation: { angle: 270 } } }), 'left');
  assert.equal(homeEdgeOf({ orientation: 0 }), 'right');
  assert.equal(homeEdgeOf({}), 'right');
});

test('turning from one side to the other moves it, though the size stays', () => {
  const win = Object.assign(new EventTarget(), { orientation: 90 });
  const seen = [];
  const doc = { documentElement: { setAttribute: (name, v) => seen.push([name, v]) } };
  trackHomeEdge(win, doc);
  win.orientation = -90;
  win.dispatchEvent(new Event('orientationchange'));
  assert.deepEqual(seen, [['data-home-edge', 'right'], ['data-home-edge', 'left']]);
});
