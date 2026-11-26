import assert from 'node:assert/strict';
import { test } from 'node:test';
import { classifyCellsV2, labelCells, labelRegion, V2_DEFAULTS } from './classifyV2.js';

const cell = (id, percent, aircraft = 30) => ({ cell: id, aircraft, degraded: 0, percent });
const NONE = { maxAircraft: 0, hours: 0, fixedPoints: [], attractors: [] };

test('defaults are +15 points and 3 reference days', () => {
  assert.equal(V2_DEFAULTS.excess, 15);
  assert.equal(V2_DEFAULTS.minRefDays, 3);
});

test('classifyCellsV2: unusual at +15 over the cell median, usual just under', () => {
  const baseline = new Map([['a', [5, 10, 10, 12]], ['b', [5, 10, 10, 12]]]); // median 10
  const out = classifyCellsV2([cell('a', 25), cell('b', 24.9)], baseline);
  assert.equal(out[0].state, 'unusual');
  assert.equal(out[0].unusual, true);
  assert.equal(out[0].baselineMedian, 10);
  assert.equal(out[0].deltaPoints, 15);
  assert.equal(out[0].refDays, 4);
  assert.equal(out[1].state, 'usual');
  assert.equal(out[1].unusual, false);
});

test('classifyCellsV2: fewer than 3 reference days is no-baseline, never usual', () => {
  const out = classifyCellsV2([cell('a', 0), cell('n', 0)], new Map([['a', [1, 2]]]));
  assert.equal(out[0].state, 'no-baseline');
  assert.equal(out[1].state, 'no-baseline'); // cell absent from the baseline
  assert.equal(out[0].unusual, false);
  assert.equal(out[0].baselineMedian, null);
  assert.equal(out[0].deltaPoints, null);
});

test('classifyCellsV2: a thin cell today stays thin, even with a baseline', () => {
  const out = classifyCellsV2([cell('a', null, 4)], new Map([['a', [1, 1, 1]]]));
  assert.equal(out[0].state, 'thin');
  assert.equal(out[0].unusual, false);
});

test('classifyCellsV2: excess and minRefDays are overridable', () => {
  const baseline = new Map([['a', [10, 10]]]);
  const out = classifyCellsV2([cell('a', 20)], baseline, { excess: 10, minRefDays: 2 });
  assert.equal(out[0].state, 'unusual');
});

test('labelCells: a cluster inside a cell labels that cell; others are not touched', () => {
  const cells = classifyCellsV2([cell('a', 1), cell('b', 1)], new Map());
  const out = labelCells(cells, [{ cell: 'a', aircraft: 12, hours: 3 }], {});
  assert.equal(out[0].label.label, 'spoofing-like');
  assert.equal(out[0].label.confidence, 'high');
  assert.equal(out[1].label.label, 'none-in-held-data');
});

test('labelCells: absolute basis (default) flags v1 percent >= 10 as jamming-like', () => {
  const cells = classifyCellsV2([cell('a', 10), cell('b', 9.9)], new Map());
  const out = labelCells(cells, [], {});
  assert.equal(out[0].label.label, 'jamming-like');
  assert.equal(out[1].label.label, 'none-in-held-data');
});

test('labelCells: unusual basis uses v2 only; no-baseline never flags', () => {
  const cells = classifyCellsV2([cell('a', 50), cell('b', 50)], new Map([['a', [5, 5, 5]]]));
  const out = labelCells(cells, [], { basis: 'unusual' });
  assert.equal(out[0].label.label, 'jamming-like');
  assert.equal(out[1].label.label, 'none-in-held-data');
  assert.equal(out[1].state, 'no-baseline'); // the UI still shows "no baseline"
});

test('labelCells: thin cell is not-enough-data, not clear', () => {
  const cells = classifyCellsV2([cell('a', null, 3)], new Map());
  assert.equal(labelCells(cells, [], {})[0].label.label, 'not-enough-data');
});

test('labelCells: accuracy flag plus cluster is mixed', () => {
  const cells = classifyCellsV2([cell('a', 40)], new Map());
  const out = labelCells(cells, [{ cell: 'a', aircraft: 6, hours: 1 }], {});
  assert.equal(out[0].label.label, 'mixed');
});

test('labelCells: a thin cell holding a cluster is spoofing-like (clusters need no accuracy data)', () => {
  const cells = classifyCellsV2([cell('a', null, 3)], new Map());
  const out = labelCells(cells, [{ cell: 'a', aircraft: 8, hours: 1 }], {});
  assert.equal(out[0].label.label, 'spoofing-like');
});

test('labelRegion: any cell flag plus a region cluster', () => {
  const cells = classifyCellsV2([cell('a', 40), cell('b', 1)], new Map());
  const r = labelRegion(cells, { ...NONE, maxAircraft: 7, hours: 1 }, {});
  assert.equal(r.label, 'mixed');
  assert.equal(r.confidence, 'medium');
  assert.equal(labelRegion([], NONE, {}).label, 'not-enough-data');
});

test('labelRegion: cluster only, all cells thin, is still spoofing-like', () => {
  const cells = classifyCellsV2([cell('a', null, 2)], new Map());
  assert.equal(labelRegion(cells, { ...NONE, maxAircraft: 9, hours: 1 }, {}).label, 'spoofing-like');
});
