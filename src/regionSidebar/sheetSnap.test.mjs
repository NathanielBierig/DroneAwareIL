import assert from 'node:assert/strict';
import test from 'node:test';
import {
  PEEK_PX,
  clampHeight,
  snapAfterDrag,
  snapAfterTap,
  snapHeights,
} from './sheetSnap.js';

const heights = snapHeights(812, 68, 24);

test('heights: down is the slim bar, half is about half the screen, full leaves the map strip on top', () => {
  assert.equal(heights.peek, PEEK_PX);
  assert.equal(heights.half, Math.round(812 * 0.52));
  assert.equal(heights.full, 812 - 68 - 24 - 96);
  assert.ok(heights.peek < heights.half && heights.half < heights.full);
});

test('heights: on a very short screen full is never lower than half', () => {
  const short = snapHeights(400, 68, 24);
  assert.ok(short.full >= short.half);
});

test('a tap on the grab bar goes down, half, full, then back down', () => {
  assert.equal(snapAfterTap('peek'), 'half');
  assert.equal(snapAfterTap('half'), 'full');
  assert.equal(snapAfterTap('full'), 'peek');
});

test('a slow drag lands on the nearest height', () => {
  assert.equal(snapAfterDrag({ from: 'peek', height: 120, velocity: 0, heights }), 'peek');
  assert.equal(snapAfterDrag({ from: 'peek', height: 380, velocity: 0, heights }), 'half');
  assert.equal(snapAfterDrag({ from: 'half', height: 600, velocity: 0.1, heights }), 'full');
  assert.equal(snapAfterDrag({ from: 'full', height: 100, velocity: -0.1, heights }), 'peek');
});

test('a quick flick goes one step its way, even after a short move', () => {
  assert.equal(snapAfterDrag({ from: 'peek', height: 70, velocity: 1, heights }), 'half');
  assert.equal(snapAfterDrag({ from: 'half', height: heights.half + 20, velocity: 1, heights }), 'full');
  assert.equal(snapAfterDrag({ from: 'full', height: heights.full - 20, velocity: -1, heights }), 'half');
  assert.equal(snapAfterDrag({ from: 'half', height: heights.half - 20, velocity: -1, heights }), 'peek');
  // Already at the top or bottom: stays there.
  assert.equal(snapAfterDrag({ from: 'full', height: heights.full, velocity: 1, heights }), 'full');
  assert.equal(snapAfterDrag({ from: 'peek', height: heights.peek, velocity: -1, heights }), 'peek');
});

test('a dragged height stays between a little under down and full', () => {
  assert.equal(clampHeight(9999, heights), heights.full);
  assert.equal(clampHeight(0, heights), heights.peek * 0.6);
  assert.equal(clampHeight(300, heights), 300);
});
