import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { OUTLINE_STYLE, countryLabelStep, drawOutlineTile } from './draw.js';
import { tilePixel, worldPixel } from './geometry.js';

const data = JSON.parse(
  readFileSync(new URL('../../data/basemap/outlineBasemap.json', import.meta.url), 'utf8'),
);

/** A canvas context that only records what it was asked to do. */
function fakeCtx() {
  const log = [];
  const ctx = { log };
  for (const m of [
    'save', 'restore', 'beginPath', 'rect', 'clip', 'moveTo', 'lineTo', 'closePath',
    'fill', 'stroke', 'setLineDash', 'fillRect', 'fillText', 'strokeText', 'arc',
  ])
    ctx[m] = (...a) => log.push({
      m, a, fillStyle: ctx.fillStyle, font: ctx.font,
      strokeStyle: ctx.strokeStyle, lineWidth: ctx.lineWidth, dash: ctx.dash,
    });
  ctx.setLineDash = (d) => { ctx.dash = d; log.push({ m: "setLineDash", a: [d] }); };
  return ctx;
}
const calls = (ctx, m) => ctx.log.filter((c) => c.m === m);
const tileOf = (lon, lat, level, size = 512) => {
  const w = worldPixel(lon, lat, level, size);
  return { x: Math.floor(w.x / size), y: Math.floor(w.y / size), level, size };
};

const osmDetail = JSON.parse(
  readFileSync(new URL('../../data/basemap/osmDetail.json', import.meta.url), 'utf8'),
);
const withOsm = { ...data, osm: osmDetail };

test('OSM roads: motorways and trunks from level 6, primary roads only from level 9, in their own colours', () => {
  const colours = (level) => {
    const ctx = fakeCtx();
    drawOutlineTile(ctx, tileOf(34.78, 32.08, level), withOsm);
    return calls(ctx, 'stroke').map((c) => c.strokeStyle);
  };
  assert.ok(!colours(5).includes(OUTLINE_STYLE.osmMain), 'nothing from OSM before level 6');
  assert.ok(colours(7).includes(OUTLINE_STYLE.osmMain));
  assert.ok(!colours(7).includes(OUTLINE_STYLE.osmPrimary));
  assert.ok(colours(10).includes(OUTLINE_STYLE.osmPrimary));
});

test('OSM secondary roads only from level 11, in their own colour (owner, 2026-12-11)', () => {
  const detail = {
    ...withOsm,
    osm: { ...withOsm.osm, roads: { ...withOsm.osm.roads, secondary: [[[34.7, 32.0], [34.9, 32.2]]] } },
  };
  const colours = (level) => {
    const ctx = fakeCtx();
    drawOutlineTile(ctx, tileOf(34.78, 32.08, level), detail);
    return calls(ctx, 'stroke').map((c) => c.strokeStyle);
  };
  assert.ok(!colours(10).includes(OUTLINE_STYLE.osmSecondary), 'not at level 10');
  assert.ok(colours(11).includes(OUTLINE_STYLE.osmSecondary), 'from level 11');
  assert.ok(OUTLINE_STYLE.osmSecondary, 'its own colour');
  // A file built before secondary roads existed still draws.
  const ctx = fakeCtx();
  drawOutlineTile(ctx, tileOf(34.78, 32.08, 12), withOsm);
});

test('with OSM detail the coarse Natural Earth highways stop after level 8, so no ghost lines double the OSM ones', () => {
  const at = (level) => {
    const ctx = fakeCtx();
    drawOutlineTile(ctx, tileOf(34.78, 32.08, level), withOsm);
    return calls(ctx, 'stroke').map((c) => c.strokeStyle);
  };
  assert.ok(at(8).includes(OUTLINE_STYLE.road));
  assert.ok(!at(9).includes(OUTLINE_STYLE.road));
  const plain = fakeCtx();
  drawOutlineTile(plain, tileOf(34.78, 32.08, 9), data);
  assert.ok(calls(plain, 'stroke').some((c) => c.strokeStyle === OUTLINE_STYLE.road), 'without OSM they stay');
});

test('OSM lines far from a tile are skipped before they are traced', () => {
  const pathCalls = (ctx) => calls(ctx, 'lineTo').length + calls(ctx, 'moveTo').length;
  const tile = tileOf(34.78, 32.08, 11);
  const without = fakeCtx();
  drawOutlineTile(without, tile, { ...data, highways: [] });
  const withRoads = fakeCtx();
  drawOutlineTile(withRoads, tile, withOsm);
  const all = [...withOsm.osm.roads.main, ...withOsm.osm.roads.primary].reduce((n, l) => n + l.length, 0);
  const traced = pathCalls(withRoads) - pathCalls(without);
  assert.ok(traced > 0, 'the roads that cross this tile are drawn');
  assert.ok(traced < all / 10, `a level-11 tile traced ${traced} of ${all} OSM road points`);
});

test('towns and villages are labelled from their own zoom, cities stay boldest', () => {
  const places = [
    { name: 'Villageton', kind: 'village', lat: 32.08, lon: 34.78, minZoom: 10 },
    { name: 'Townsville', kind: 'town', lat: 32.08, lon: 34.78, minZoom: 8 },
  ];
  const labelled = (level) => {
    const ctx = fakeCtx();
    drawOutlineTile(ctx, tileOf(34.78, 32.08, level), { ...data, places, osm: { roads: { main: [], primary: [] }, places: [] } });
    return calls(ctx, 'fillText').map((c) => c.a[0]);
  };
  assert.deepEqual(labelled(7), []);
  assert.deepEqual(labelled(9), ['Townsville']);
  assert.deepEqual(labelled(10), ['Villageton', 'Townsville']);
});

test('a tile nowhere near the region is the plain "no map here" grey and nothing else', () => {
  const ctx = fakeCtx();
  drawOutlineTile(ctx, tileOf(-150, 20, 5), data);
  assert.equal(calls(ctx, 'fillRect').length, 1);
  assert.equal(calls(ctx, 'fillRect')[0].fillStyle, OUTLINE_STYLE.outside);
  assert.equal(calls(ctx, 'fill').length, 0, 'no land');
  assert.equal(calls(ctx, 'fillText').length, 0, 'no labels');
});

test('a tile over Israel paints sea, then land with the even-odd rule, then lines', () => {
  const ctx = fakeCtx();
  drawOutlineTile(ctx, tileOf(34.78, 32.08, 7), data);
  const fills = calls(ctx, 'fillRect').map((c) => c.fillStyle);
  assert.deepEqual(fills.slice(0, 2), [OUTLINE_STYLE.outside, OUTLINE_STYLE.sea]);
  const land = calls(ctx, 'fill');
  assert.ok(land.length >= 1 && land[0].a[0] === 'evenodd');
  assert.equal(land[0].fillStyle, OUTLINE_STYLE.land);
  assert.ok(calls(ctx, 'stroke').length >= 2, 'borders and coast are both stroked');
  assert.ok(calls(ctx, 'clip').length >= 1, 'drawing is clipped to the data extent');
});

test('highways are thin, pale and solid, drawn under the dashed borders and the coast', () => {
  const ctx = fakeCtx();
  drawOutlineTile(ctx, tileOf(34.78, 32.08, 7), data);
  const strokes = calls(ctx, 'stroke');
  assert.equal(strokes.length, 3, 'highways, borders, coast');
  const [road, border, coast] = strokes;
  assert.equal(road.strokeStyle, OUTLINE_STYLE.road);
  assert.deepEqual(road.dash, []);
  assert.ok(road.lineWidth <= 1, `road width ${road.lineWidth}`);
  assert.ok(road.lineWidth < coast.lineWidth, 'thinner than the coast');
  assert.equal(border.strokeStyle, OUTLINE_STYLE.border);
  assert.equal(coast.strokeStyle, OUTLINE_STYLE.coast);
});

test('the data has highways and they are drawn as lines on the tile', () => {
  assert.ok(data.highways.length > 50);
  const ctx = fakeCtx();
  drawOutlineTile(ctx, tileOf(34.78, 32.08, 7), data);
  assert.ok(calls(ctx, 'lineTo').length > 100);
});

test('older data without a highways list still draws', () => {
  const { highways, ...older } = data;
  const ctx = fakeCtx();
  drawOutlineTile(ctx, tileOf(34.78, 32.08, 7), older);
  assert.equal(calls(ctx, 'stroke').length, 2);
});

test('Tel Aviv is labelled where it really is on the tile, with a dot', () => {
  const t = tileOf(34.7818, 32.0853, 8);
  const ctx = fakeCtx();
  drawOutlineTile(ctx, t, data);
  const label = calls(ctx, 'fillText').find((c) => c.a[0] === 'Tel Aviv');
  assert.ok(label, 'the label is drawn');
  const dot = tilePixel(34.7818, 32.0853, t.x, t.y, t.level, t.size);
  assert.ok(Math.abs(label.a[1] - (dot.x + 7)) < 1e-6, `x ${label.a[1]}`);
  assert.ok(Math.abs(label.a[2] - (dot.y + 4)) < 1e-6, `y ${label.a[2]}`);
  const arc = calls(ctx, 'arc').find((c) => Math.abs(c.a[0] - dot.x) < 1e-6);
  assert.ok(arc, 'a dot is drawn at the city');
});

test('labels have a white halo so they read over land and lines', () => {
  const ctx = fakeCtx();
  drawOutlineTile(ctx, tileOf(34.7818, 32.0853, 8), data);
  const halo = calls(ctx, 'strokeText').find((c) => c.a[0] === 'Tel Aviv');
  assert.ok(halo, 'halo text is drawn first');
});

test('a small town only appears once you zoom in', () => {
  const low = fakeCtx();
  drawOutlineTile(low, tileOf(35.5312, 32.7959, 6), data);
  assert.ok(!calls(low, 'fillText').some((c) => c.a[0] === 'Tiberias'));
  const high = fakeCtx();
  drawOutlineTile(high, tileOf(35.5312, 32.7959, 9), data);
  assert.ok(calls(high, 'fillText').some((c) => c.a[0] === 'Tiberias'));
});

test('country names show when zoomed out and go away when zoomed in', () => {
  const out = fakeCtx();
  drawOutlineTile(out, tileOf(35.85, 33.85, 6), data);
  assert.ok(calls(out, 'fillText').some((c) => c.a[0] === 'LEBANON'));
  const close = fakeCtx();
  drawOutlineTile(close, tileOf(35.85, 33.85, 10), data);
  assert.ok(!calls(close, 'fillText').some((c) => c.a[0] === 'LEBANON'));
});

test('text and lines are the same size on any tile size', () => {
  // Cesium picks the level by texels per screen pixel, so a 512 px tile is shown
  // at about 512 screen pixels. Scaling text by tile size doubled it on screen
  // (seen live, 2026-11-24); a label is 12 px whatever the tile.
  const small = fakeCtx();
  drawOutlineTile(small, tileOf(34.7818, 32.0853, 8, 256), data);
  const big = fakeCtx();
  drawOutlineTile(big, tileOf(34.7818, 32.0853, 8, 512), data);
  const fontOf = (ctx) => calls(ctx, 'fillText').find((c) => c.a[0] === 'Tel Aviv').font;
  assert.match(fontOf(small), /12px/);
  assert.match(fontOf(big), /12px/);
});

test('a label 10 px from a tile edge is drawn by both tiles, so it joins across the edge', () => {
  const level = 8;
  const size = 512;
  const world = size * 2 ** level;
  // A made-up place whose dot sits 10 px inside the right edge of tile (tx, ty).
  const tx = 150;
  const ty = 100;
  const wx = tx * size + size - 10;
  const wy = ty * size + size / 2;
  const lon = (wx / world) * 360 - 180;
  const lat =
    (Math.atan(Math.sinh(Math.PI * (1 - (2 * wy) / world))) * 180) / Math.PI;
  const synthetic = {
    meta: data.meta,
    land: [],
    borders: [],
    places: [{ name: 'EDGE', kind: 'city', lat, lon, minZoom: 0 }],
  };
  const here = fakeCtx();
  drawOutlineTile(here, { x: tx, y: ty, level, size }, synthetic);
  const next = fakeCtx();
  drawOutlineTile(next, { x: tx + 1, y: ty, level, size }, synthetic);
  const dotHere = calls(here, 'arc')[0];
  const dotNext = calls(next, 'arc')[0];
  assert.ok(dotHere && dotNext, 'both tiles draw the dot');
  assert.ok(Math.abs(dotHere.a[0] - (size - 10)) < 1e-6, `x here ${dotHere.a[0]}`);
  assert.ok(Math.abs(dotNext.a[0] - -10) < 1e-6, `x next ${dotNext.a[0]}`);
  assert.ok(calls(here, 'fillText').some((c) => c.a[0] === 'EDGE'));
  assert.ok(calls(next, 'fillText').some((c) => c.a[0] === 'EDGE'));
});

const luminance = (hex) => {
  const n = parseInt(hex.slice(1), 16);
  const [r, g, b] = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => v / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

test('the outline map is dark, with light labels (owner, 2026-12-10, black-and-blue theme)', () => {
  for (const key of ['outside', 'sea', 'land'])
    assert.ok(luminance(OUTLINE_STYLE[key]) < 0.12, `${key} is dark`);
  for (const key of ['city', 'town'])
    assert.ok(luminance(OUTLINE_STYLE[key]) > 0.6, `${key} label is light`);
  assert.ok(luminance(OUTLINE_STYLE.halo) < 0.12, 'labels have a dark halo');
  assert.notEqual(OUTLINE_STYLE.sea, OUTLINE_STYLE.land, 'sea and land stay apart');
  assert.notEqual(OUTLINE_STYLE.road, OUTLINE_STYLE.osmMain, 'the two road sources stay apart');
});

test('on a Hebrew page the map labels are in Hebrew where we have a Hebrew name', () => {
  // UX review 2026-12-13: place names stayed English on the Hebrew page.
  const t = tileOf(34.7818, 32.0853, 8);
  const ctx = fakeCtx();
  drawOutlineTile(ctx, t, data, OUTLINE_STYLE, { hebrew: true });
  const texts = calls(ctx, 'fillText').map((c) => c.a[0]);
  assert.ok(texts.includes('תל אביב'), texts.join(', '));
  assert.ok(!texts.includes('Tel Aviv'));
  const english = fakeCtx();
  drawOutlineTile(english, t, data);
  assert.ok(calls(english, 'fillText').some((c) => c.a[0] === 'Tel Aviv'));
});

test('every base place has a Hebrew name', () => {
  for (const place of data.places) assert.ok(place.nameHe, place.name);
});

test('a country name steps off a city label in its way, the same way on every tile', () => {
  const places = [...withOsm.places, ...withOsm.osm.places];
  const country = (name) => places.find((p) => p.name === name);
  for (const hebrew of [false, true])
    for (const level of [6, 7, 8])
      for (const name of ['LEBANON', 'SYRIA', 'CYPRUS', 'JORDAN', 'EGYPT']) {
        const step = countryLabelStep(country(name), places, level, 512, hebrew);
        assert.notEqual(step, null, `${name} still has room at level ${level}`);
      }
  for (const name of ['LEBANON', 'SYRIA', 'CYPRUS'])
    assert.notEqual(countryLabelStep(country(name), places, 6, 512), 0, `${name} sat on its capital`);
  // Two neighbouring tiles draw the name at the same height.
  const heights = new Set();
  const home = tileOf(35.85, 33.85, 6);
  for (const dx of [-1, 0, 1]) {
    const ctx = fakeCtx();
    drawOutlineTile(ctx, { ...home, x: home.x + dx }, withOsm);
    for (const { a } of calls(ctx, 'fillText')) if (a[0] === 'LEBANON') heights.add(Math.round(a[2]));
  }
  assert.equal(heights.size, 1);
});

test('a country name with a city label at every step is left out', () => {
  const at = { lat: 33, lon: 36 };
  const wall = [-0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6].map((d) => ({ name: 'Somecity', kind: 'city', lat: 33 + d, lon: 35.9, minZoom: 5 }));
  assert.equal(countryLabelStep({ name: 'LAND', ...at }, wall, 6, 512), null);
  assert.equal(countryLabelStep({ name: 'LAND', ...at }, [], 6, 512), 0);
});
