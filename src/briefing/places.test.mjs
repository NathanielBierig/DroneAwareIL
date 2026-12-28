import assert from 'node:assert/strict';
import test from 'node:test';
import { inRegion } from '../config/region.js';
import { PLACES, describeSpot, parseCoordinates } from './places.js';
import { SEARCH_PLACES } from './searchPlaces.js';

test('every preset place is inside the coverage region', () => {
  assert.ok(PLACES.length >= 5);
  for (const p of PLACES) assert.equal(inRegion(p.lat, p.lon), true, p.name);
});

test('preset ids are unique and names are plain civil places', () => {
  assert.equal(new Set(PLACES.map((p) => p.id)).size, PLACES.length);
  for (const p of PLACES) assert.match(p.name, /^[A-Za-z' -]+$/);
});

test('valid coordinates parse', () => {
  assert.deepEqual(parseCoordinates('32.0853', '34.7818'), {
    lat: 32.0853,
    lon: 34.7818,
  });
});

test('surrounding spaces are ignored', () => {
  assert.deepEqual(parseCoordinates(' 32.1 ', ' 34.8 '), {
    lat: 32.1,
    lon: 34.8,
  });
});

test('empty or non-numeric input is an error with a plain message', () => {
  for (const [a, b] of [
    ['', '34'],
    ['32', ''],
    ['abc', '34'],
    ['32', 'x'],
    ['32,5', '34'],
  ]) {
    const r = parseCoordinates(a, b);
    assert.ok(r.error, `${a} ${b}`);
    assert.equal(r.lat, undefined);
  }
});

test('coordinates outside the region are refused, naming the region', () => {
  const r = parseCoordinates('48', '11');
  assert.match(r.error, /outside the coverage region/i);
  assert.match(r.error, /29\.3 to 33\.5 N/);
});

test('out-of-range numbers are refused', () => {
  assert.ok(parseCoordinates('95', '35').error);
  assert.ok(parseCoordinates('32', '200').error);
});

test('the region edge is accepted', () => {
  assert.deepEqual(parseCoordinates('29.3', '33'), { lat: 29.3, lon: 33 });
});

test('describeSpot names the nearest preset place within 15 km, else says coordinates', async () => {
  const { describeSpot } = await import('./places.js');
  assert.equal(describeSpot(32.0853, 34.7818), 'At Tel Aviv');
  assert.match(describeSpot(32.1, 34.85), /^Near Tel Aviv \(\d+ km\)$/);
  assert.equal(describeSpot(31.5, 35.0), 'Selected coordinates');
  assert.equal(describeSpot(33.8938, 35.5018), 'Selected coordinates');
});

test('every town in both lists is briefed by its own name', () => {
  for (const p of [...SEARCH_PLACES, ...PLACES])
    // What the form holds: 4 decimals.
    assert.equal(
      describeSpot(Number(p.lat.toFixed(4)), Number(p.lon.toFixed(4))),
      `At ${p.name}`,
    );
});

test('a tap beside a searched point still says Near the preset place', () => {
  assert.equal(describeSpot(32.8191, 34.999), 'Near Haifa (3 km)');
});

test('only plain decimal numbers make a typed spot, inside the region or not', async () => {
  const { decimalSpot } = await import('./places.js');
  assert.deepEqual(decimalSpot(' 48.85 ', '2.29'), { lat: 48.85, lon: 2.29 });
  for (const [a, b] of [
    ['32.', '35.'],
    ['3.2e1', '35'],
    ['', '35'],
    ['95', '35'],
  ])
    assert.equal(decimalSpot(a, b), null, `${a} ${b}`);
});
