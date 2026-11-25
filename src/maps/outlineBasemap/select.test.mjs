import assert from 'node:assert/strict';
import test from 'node:test';
import { pickCities, pickHighways } from './select.js';

const box = { south: 28, north: 36, west: 31, east: 39 };
const line = (type, coords) => ({
  properties: { type },
  geometry: { type: 'LineString', coordinates: coords },
});
const place = (props, lon, lat) => ({
  properties: { NAME: 'X', NAMEASCII: 'X', ADM0NAME: 'Egypt', POP_MAX: 0, ADM0CAP: 0, ...props },
  geometry: { type: 'Point', coordinates: [lon, lat] },
});

test('only major highways are kept, not roads, tracks, ferries or unknown types', () => {
  const out = pickHighways(
    [
      line('Major Highway', [[33, 30], [34, 31]]),
      line('Secondary Highway', [[33, 30], [34, 31]]),
      line('Road', [[33, 30], [34, 31]]),
      line('Track', [[33, 30], [34, 31]]),
      line('Ferry, seasonal', [[33, 30], [34, 31]]),
      line('Unknown', [[33, 30], [34, 31]]),
    ],
    box,
  );
  assert.equal(out.length, 1);
});

test('a highway far outside the window is dropped and one crossing it is cut near the edge', () => {
  const out = pickHighways(
    [
      line('Major Highway', [[-100, 40], [-99, 41]]),
      line('Major Highway', [[30, 30], [32, 30], [34, 30], [38, 30], [50, 30], [60, 30]]),
    ],
    box,
  );
  assert.equal(out.length, 1);
  const lons = out[0].map((p) => p[0]);
  assert.ok(Math.max(...lons) <= 40, 'the far end is not kept');
  assert.ok(out[0].length >= 2);
});

test('a multi-part highway gives one line per part, rounded to 3 decimals', () => {
  const out = pickHighways(
    [
      {
        properties: { type: 'Major Highway' },
        geometry: {
          type: 'MultiLineString',
          coordinates: [
            [[33.123456, 30.123456], [34, 31]],
            [[35, 32], [36, 33]],
          ],
        },
      },
    ],
    box,
  );
  assert.equal(out.length, 2);
  assert.deepEqual(out[0][0], [33.123, 30.123]);
});

test('highways are simplified so the file stays small', () => {
  const wiggle = [];
  for (let i = 0; i <= 200; i++) wiggle.push([33 + i * 0.01, 30 + (i % 2) * 0.0001]);
  const out = pickHighways([line('Major Highway', wiggle)], box);
  assert.ok(out[0].length < 10, `kept ${out[0].length} points`);
});

test('a capital outside the core area becomes a city label at zoom 6, with a plain name', () => {
  const out = pickCities(
    [place({ NAME: 'Dimashq', NAMEASCII: 'Damascus', ADM0NAME: 'Syria', ADM0CAP: 1, POP_MAX: 2466000 }, 36.3, 33.5)],
    box,
    [],
  );
  assert.deepEqual(out, [{ name: 'Damascus', kind: 'city', lat: 33.5, lon: 36.3, minZoom: 6 }]);
});

test('core-area towns (Israel, Palestine) need 100000 people and show from zoom 7', () => {
  const out = pickCities(
    [
      place({ NAMEASCII: 'Nablus', ADM0NAME: 'Palestine', POP_MAX: 215981 }, 35.26, 32.22),
      place({ NAMEASCII: 'Tinyville', ADM0NAME: 'Israel', POP_MAX: 40000 }, 35, 32),
    ],
    box,
    [],
  );
  assert.deepEqual(out.map((p) => [p.name, p.minZoom]), [['Nablus', 7]]);
});

test('ugly or unfamiliar spellings are replaced by the common English name', () => {
  const out = pickCities(
    [
      place({ NAMEASCII: 'Bur Said', POP_MAX: 623864 }, 32.3, 31.26),
      place({ NAMEASCII: 'Al Khalil', ADM0NAME: 'Palestine', POP_MAX: 280321 }, 35.1, 31.53),
    ],
    box,
    [],
  );
  assert.deepEqual(out.map((p) => p.name).sort(), ['Hebron', 'Port Said']);
});

test('places outside the window, duplicates of existing labels and crowded neighbours are skipped', () => {
  const out = pickCities(
    [
      place({ NAMEASCII: 'Faraway', ADM0CAP: 1, POP_MAX: 5e6 }, 10, 10),
      place({ NAMEASCII: 'Tel Aviv', ADM0NAME: 'Israel', ADM0CAP: 1, POP_MAX: 3e6 }, 34.78, 32.08),
      place({ NAMEASCII: 'Big', ADM0NAME: 'Egypt', POP_MAX: 9e6 }, 31.2, 30.0),
      place({ NAMEASCII: 'Giza', ADM0NAME: 'Egypt', POP_MAX: 2.6e6 }, 31.21, 29.99),
    ],
    box,
    [{ name: 'Tel Aviv', lat: 32.0853, lon: 34.7818 }],
  );
  assert.deepEqual(out.map((p) => p.name), ['Big']);
});

test('nothing with a military name is ever labelled', () => {
  const out = pickCities(
    [
      place({ NAMEASCII: 'Rafael Air Base', ADM0NAME: 'Israel', POP_MAX: 500000 }, 34, 31),
      place({ NAMEASCII: 'Fort Brigade', ADM0NAME: 'Israel', POP_MAX: 500000 }, 35, 32),
    ],
    box,
    [],
  );
  assert.deepEqual(out, []);
});

test('a city outside the "near" band is skipped unless it is in Israel or Palestine', () => {
  const near = { south: 29, north: 34, west: 32, east: 38 };
  const out = pickCities(
    [
      place({ NAMEASCII: 'Farsouth', ADM0NAME: 'Egypt', POP_MAX: 900000 }, 33, 27),
      place({ NAMEASCII: 'Closetown', ADM0NAME: 'Egypt', POP_MAX: 900000 }, 33, 30),
      place({ NAMEASCII: 'Edgeville', ADM0NAME: 'Israel', POP_MAX: 300000 }, 34.5, 28.5),
    ],
    box,
    [],
    near,
  );
  assert.deepEqual(out.map((p) => p.name).sort(), ['Closetown', 'Edgeville']);
});

test('a city of 500000 outside the capitals is below the bar, 600000 is above it', () => {
  const out = pickCities(
    [
      place({ NAMEASCII: 'Medium', POP_MAX: 500000 }, 33, 30),
      place({ NAMEASCII: 'Larger', POP_MAX: 600000 }, 36, 30),
    ],
    box,
    [],
  );
  assert.deepEqual(out.map((p) => p.name), ['Larger']);
});
