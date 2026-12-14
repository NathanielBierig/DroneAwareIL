import assert from 'node:assert/strict';
import test from 'node:test';
import {
  osmLabelName,
  pickCities,
  pickHighways,
  pickOsmPlaces,
  pickOsmRoads,
} from './select.js';

test('OSM label names: English first, Latin script only, military-sounding names dropped', () => {
  assert.equal(osmLabelName({ name: 'חיפה', name_en: 'Haifa' }), 'Haifa');
  assert.equal(osmLabelName({ name: 'חיפה', int_name: 'Hefa' }), 'Hefa');
  assert.equal(osmLabelName({ name: 'Beit Shemesh' }), 'Beit Shemesh');
  assert.equal(osmLabelName({ name: 'חיפה' }), null, 'Hebrew alone gets no label');
  assert.equal(osmLabelName({ name: 'الخليل' }), null, 'Arabic alone gets no label');
  assert.equal(osmLabelName({ name: 'Army Base 7', name_en: 'Army Base 7' }), null);
  assert.equal(osmLabelName({ name: 'Fort Village' }), null);
  assert.equal(osmLabelName({}), null);
});

test('OSM roads come in three tiers, are cut to the window, thinned and rounded', () => {
  const rect = { south: 29, north: 34, west: 33, east: 37 };
  const out = pickOsmRoads(
    [
      { highway: 'motorway', points: [[34.0, 32.0], [34.00001, 32.00001], [34.5, 32.5], [35.0, 33.0]] },
      { highway: 'trunk', points: [[34.0, 31.0], [34.2, 31.2]] },
      { highway: 'primary', points: [[35.0, 31.0], [35.2, 31.4]] },
      { highway: 'secondary', points: [[35.0, 31.0], [35.2, 31.4]] },
      { highway: 'tertiary', points: [[35.0, 31.0], [35.2, 31.4]] },
      { highway: 'primary', points: [[-100, 40], [-99, 41]] },
    ],
    rect,
  );
  assert.equal(out.main.length, 2, 'motorway and trunk are one tier');
  assert.equal(out.primary.length, 1, 'far-away roads are dropped');
  assert.equal(out.secondary.length, 1, 'secondary roads are their own tier (owner, 2026-12-11)');
  assert.deepEqual(Object.keys(out).sort(), ['main', 'primary', 'secondary'], 'tertiary and smaller roads are dropped');
  assert.ok(out.main[0].length <= 3, 'a nearly collinear point is thinned away');
  for (const [lon, lat] of out.main[0]) {
    assert.equal(lon, Math.round(lon * 1000) / 1000);
    assert.equal(lat, Math.round(lat * 1000) / 1000);
  }
});

test('OSM places: tiers start at 6, 8 and 10, and a label that would touch another waits for a higher zoom', () => {
  const rows = [
    { place: 'city', name_en: 'Bigtown', lat: 32.0, lon: 34.8, population: '300000' },
    { place: 'town', name_en: 'Midtown', lat: 31.5, lon: 35.0, population: '20000' },
    { place: 'village', name_en: 'Hamlet', lat: 31.0, lon: 35.1 },
    // 0.02 degrees from Bigtown: about 2 km, so the two labels touch until far in.
    { place: 'village', name_en: 'Neighbour', lat: 32.0, lon: 34.82 },
  ];
  const out = Object.fromEntries(pickOsmPlaces(rows, []).map((p) => [p.name, p]));
  assert.equal(out.Bigtown.minZoom, 6);
  assert.equal(out.Midtown.minZoom, 8);
  assert.equal(out.Hamlet.minZoom, 10);
  assert.ok(out.Neighbour.minZoom > 10, 'pushed to a zoom where it clears Bigtown');
});

test('OSM places: an existing label wins, the same place is not doubled, unlabellable rows are skipped', () => {
  const existing = [{ name: 'Tel Aviv', kind: 'city', lat: 32.0853, lon: 34.7818, minZoom: 5 }];
  const out = pickOsmPlaces(
    [
      { place: 'city', name_en: 'Tel Aviv-Yafo', lat: 32.08, lon: 34.78 },
      { place: 'town', name: 'חיפה', lat: 32.7, lon: 35.0 },
      { place: 'hamlet', name_en: 'Small', lat: 31.2, lon: 35.0 },
      { place: 'village', name_en: 'Army Base Village', lat: 31.3, lon: 35.0 },
    ],
    existing,
  );
  assert.deepEqual(out, []);
});

test('OSM places: a place that never finds room is dropped, and the result is deterministic', () => {
  const rows = [
    { place: 'town', name_en: 'AAAAAAAAAAAAAAAAAAAA', lat: 32, lon: 35, population: '9' },
    { place: 'town', name_en: 'BBBBBBBBBBBBBBBBBBBB', lat: 32.0000001, lon: 35.0000001, population: '5' },
  ];
  const first = pickOsmPlaces(rows, []);
  assert.deepEqual(pickOsmPlaces([...rows].reverse(), []), first);
  assert.equal(first.length, 1, 'a same-spot duplicate cannot clear it even at zoom 13');
  assert.equal(first[0].name, 'AAAAAAAAAAAAAAAAAAAA', 'the larger place is placed first');
});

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

test('an OSM place keeps its Hebrew name when OSM gives one', async () => {
  const { pickOsmPlaces } = await import('./select.js');
  const kept = pickOsmPlaces(
    [
      { place: 'town', name: 'יבנאל', name_en: 'Yavneel', lat: 32.705, lon: 35.505 },
      { place: 'town', name: 'قرية', name_en: 'Qarya', lat: 31.9, lon: 35.2 },
    ],
    [],
  );
  assert.equal(kept.find((p) => p.name === 'Yavneel').nameHe, 'יבנאל');
  assert.equal(kept.find((p) => p.name === 'Qarya').nameHe, undefined);
});

test('a town whose main name is Arabic takes OSM name:he', () => {
  const [town] = pickOsmPlaces(
    [{ place: 'town', name: 'طولكرم', name_en: 'Tulkarm', name_he: 'טולכרם', lat: 32.31, lon: 35.03 }],
    [],
  );
  assert.equal(town.name, 'Tulkarm');
  assert.equal(town.nameHe, 'טולכרם');
});
