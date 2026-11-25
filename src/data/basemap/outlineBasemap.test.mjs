import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
import test from 'node:test';

const url = new URL('./outlineBasemap.json', import.meta.url);
const data = JSON.parse(readFileSync(url, 'utf8'));

/** Even-odd point-in-rings test over every ring of the land layer. */
function onLand(lon, lat) {
  let inside = false;
  for (const ring of data.land) {
    let ringInside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi)
        ringInside = !ringInside;
    }
    if (ringInside) inside = !inside;
  }
  return inside;
}

test('the data says where it comes from, with a licence and a credit', () => {
  assert.match(data.meta.source, /Natural Earth/);
  assert.equal(data.meta.license, 'public domain');
  assert.match(data.meta.credit, /Natural Earth/);
  assert.match(data.meta.asOf, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(data.meta.commit, /^[0-9a-f]{40}$/);
});

test('the extent is the region box plus a margin, so zooming out never shows a hard edge near Israel', () => {
  const e = data.meta.extent;
  assert.deepEqual(e, { south: 25.8, north: 37, west: 29.5, east: 40.3 });
});

test('land rings are real polygons inside the padded extent', () => {
  const pad = data.meta.pad;
  const e = data.meta.extent;
  assert.ok(data.land.length > 0);
  for (const ring of data.land) {
    assert.ok(ring.length >= 3);
    for (const [lon, lat] of ring) {
      assert.ok(lon >= e.west - pad - 1e-6 && lon <= e.east + pad + 1e-6, `lon ${lon}`);
      assert.ok(lat >= e.south - pad - 1e-6 && lat <= e.north + pad + 1e-6, `lat ${lat}`);
    }
  }
});

test('Israeli places are on land, the sea is not', () => {
  const land = {
    'Tel Aviv': [34.7818, 32.0853],
    'Jerusalem': [35.2137, 31.7683],
    'Beer Sheva': [34.7915, 31.253],
    'Haifa': [34.9896, 32.794],
    'Cairo': [31.2357, 30.0444],
    'Amman': [35.9106, 31.9539],
  };
  for (const [name, [lon, lat]] of Object.entries(land))
    assert.equal(onLand(lon, lat), true, name);
  const sea = {
    'Mediterranean off Tel Aviv': [33.9, 32.1],
    'Mediterranean off Haifa': [34.2, 33.2],
    'Red Sea': [35.8, 27.0],
  };
  for (const [name, [lon, lat]] of Object.entries(sea))
    assert.equal(onLand(lon, lat), false, name);
});

test('borders are polylines', () => {
  assert.ok(data.borders.length > 0);
  for (const line of data.borders) assert.ok(line.length >= 2);
});

test('the labelled places include the six cities, each with a coordinate and a zoom level', () => {
  const names = data.places.filter((p) => p.kind === 'city').map((p) => p.name);
  for (const n of ['Tel Aviv', 'Jerusalem', 'Haifa', 'Gaza', 'Beer Sheva', 'Eilat'])
    assert.ok(names.includes(n), n);
  for (const p of data.places) {
    assert.ok(Number.isFinite(p.lat) && Number.isFinite(p.lon), p.name);
    assert.ok(Number.isInteger(p.minZoom), p.name);
    assert.ok(['city', 'country'].includes(p.kind), p.name);
  }
});

test('highways are polylines inside the padded extent, with some near Tel Aviv and Jerusalem', () => {
  assert.ok(data.highways.length > 100, `lines ${data.highways.length}`);
  // Segments that touch the window are kept whole, so an end can lie a little past the padding.
  const pad = data.meta.pad + 1;
  const e = data.meta.extent;
  for (const line of data.highways) {
    assert.ok(line.length >= 2);
    for (const [lon, lat] of line) {
      assert.ok(lon >= e.west - pad - 1e-6 && lon <= e.east + pad + 1e-6, `lon ${lon}`);
      assert.ok(lat >= e.south - pad - 1e-6 && lat <= e.north + pad + 1e-6, `lat ${lat}`);
    }
  }
  const near = ([lon, lat]) =>
    data.highways.some((l) => l.some(([x, y]) => Math.hypot(x - lon, y - lat) < 0.15));
  assert.ok(near([34.78, 32.08]), 'a highway near Tel Aviv');
  assert.ok(near([35.21, 31.77]), 'a highway near Jerusalem');
});

test('the main neighbouring capitals and Palestinian towns are labelled, with plain names', () => {
  const names = data.places.filter((p) => p.kind === 'city').map((p) => p.name);
  for (const n of ['Cairo', 'Amman', 'Beirut', 'Damascus', 'Nablus', 'Hebron'])
    assert.ok(names.includes(n), n);
  for (const n of names) assert.match(n, /^[A-Za-z .'-]+$/, `plain letters only: ${n}`);
  assert.equal(new Set(names).size, names.length, 'no duplicate labels');
});

test('no military sites or unit names among the labels', () => {
  const text = data.places.map((p) => p.name).join(' ').toLowerCase();
  for (const word of ['base', 'kirya', 'brigade', 'unit', 'battalion', 'idf'])
    assert.ok(!text.includes(word), word);
});

test('the file stays small enough to ship in the repo', () => {
  assert.ok(statSync(url).size < 150_000, `size ${statSync(url).size}`);
});
