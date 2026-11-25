import assert from 'node:assert/strict';
import test from 'node:test';
import { isValidCell, getResolution } from 'h3-js';
import { REGION_BBOX, regionCenter } from '../../config/region.js';
import { gnssCellKey } from './records.js';
import {
  COVERAGE_MIN_AIRCRAFT,
  coverageCells,
  regionCells,
} from './coverage.js';

const cell = (id, aircraft) => ({ id, aircraft });

test('the minimum for an observed cell is five aircraft', () => {
  assert.equal(COVERAGE_MIN_AIRCRAFT, 5);
});

test('regionCells are valid, unique res-4 cells covering the region', () => {
  const ids = regionCells();
  // 83 cells for the 2026-11-24 box (29.3 to 33.5 N, 33 to 36.8 E); a range, not an exact pin.
  assert.ok(ids.length > 60 && ids.length < 120, `got ${ids.length}`);
  assert.equal(new Set(ids).size, ids.length);
  for (const id of ids) {
    assert.equal(isValidCell(id), true);
    assert.equal(getResolution(id), 4);
  }
  const { lat, lon } = regionCenter();
  assert.ok(ids.includes(gnssCellKey(lat, lon)));
});

test('with no observations every region cell is no-data', () => {
  const out = coverageCells([]);
  assert.equal(out.length, regionCells().length);
  assert.ok(out.every((c) => c.state === 'no-data' && c.aircraft === 0));
});

test('five aircraft is observed, one to four is sparse, none is no-data', () => {
  const [a, b, c, d] = regionCells();
  const out = Object.fromEntries(
    coverageCells([cell(a, 5), cell(b, 4), cell(c, 1), cell(d, 0)]).map((x) => [
      x.id,
      x.state,
    ]),
  );
  assert.equal(out[a], 'observed');
  assert.equal(out[b], 'sparse');
  assert.equal(out[c], 'sparse');
  assert.equal(out[d], 'no-data');
});

test('the aircraft count is carried through', () => {
  const [a] = regionCells();
  const found = coverageCells([cell(a, 7)]).find((x) => x.id === a);
  assert.equal(found.aircraft, 7);
});

test('an observed cell outside the region is kept, once', () => {
  const outside = gnssCellKey(48, 11);
  assert.equal(regionCells().includes(outside), false);
  const out = coverageCells([cell(outside, 9)]);
  assert.equal(out.filter((x) => x.id === outside).length, 1);
  assert.equal(out.find((x) => x.id === outside).state, 'observed');
});

test('the output has no duplicate cells even when input repeats a region cell', () => {
  const [a] = regionCells();
  const out = coverageCells([cell(a, 5), cell(a, 5)]);
  assert.equal(new Set(out.map((x) => x.id)).size, out.length);
});

test('a custom minimum changes the observed threshold', () => {
  const [a] = regionCells();
  const out = coverageCells([cell(a, 5)], { minAircraft: 10 });
  assert.equal(out.find((x) => x.id === a).state, 'sparse');
});

test('a smaller bbox covers fewer cells', () => {
  const small = { south: 31, north: 32, west: 34, east: 35 };
  assert.ok(regionCells(small).length < regionCells(REGION_BBOX).length);
});

test('coverageSummary counts observed hexes against the region total', async () => {
  const { coverageSummary } = await import('./coverage.js');
  assert.deepEqual(
    coverageSummary([
      { id: 'a', state: 'observed', aircraft: 6 },
      { id: 'b', state: 'sparse', aircraft: 2 },
      { id: 'c', state: 'no-data', aircraft: 0 },
    ]),
    { observed: 1, total: 3 },
  );
  assert.deepEqual(coverageSummary([]), { observed: 0, total: 0 });
});
