import assert from 'node:assert/strict';
import test from 'node:test';
import { setLocale } from '../../i18n/index.js';
import { createDroneAirspaceLayer } from './index.js';
import { spotOnScreen } from './spotView.js';
import { fromDegrees } from '../../geo/ellipsoid.js';
import { bindFakeDraw } from '../../testSupport/fakeDrawPort.mjs';

function setup({ owned = false, onGroundClick } = {}) {
  const viewer = { scene: { pick: () => null } };
  bindFakeDraw(viewer);
  let handler = null;
  const layer = createDroneAirspaceLayer({
    source: { getSnapshot: async () => [] },
    overlayHost: {
      setEntries() {},
      setVisible() {},
      clearSource() {},
      hitTest: () => null,
    },
    inputFor: () => ({
      onClick(fn) {
        handler = fn;
        return () => {
          handler = null;
        };
      },
    }),
    picking: {
      resolvePickId: () => 'x',
      isOwnedByOtherLayer: () => owned,
      clickCard: () => null,
    },
    onGroundClick,
  });
  layer.init(viewer);
  layer.enable(viewer);
  return { click: (event) => handler(event), layer };
}

const event = (over = {}) => ({
  topHit: null,
  drawHit: null,
  ground: () => fromDegrees(34.8, 32.1, 0),
  ...over,
});

test('a click on empty ground reports where it landed, in degrees', () => {
  const seen = [];
  const { click } = setup({ onGroundClick: (p) => seen.push(p) });
  click(event());
  assert.equal(seen.length, 1);
  assert.ok(Math.abs(seen[0].lat - 32.1) < 0.001);
  assert.ok(Math.abs(seen[0].lon - 34.8) < 0.001);
});

test("a click on another layer's object is not a ground click", () => {
  const seen = [];
  const { click } = setup({ owned: true, onGroundClick: (p) => seen.push(p) });
  click(event({ topHit: { id: 'other-layer:1' } }));
  assert.equal(seen.length, 0);
});

test('a click over the sky (no ground position) reports nothing', () => {
  const seen = [];
  const { click } = setup({ onGroundClick: (p) => seen.push(p) });
  click(event({ ground: () => null }));
  assert.equal(seen.length, 0);
});

test('a ground click draws the ring-and-dot reticle at that spot, one fixed screen size', () => {
  const viewer = { scene: { pick: () => null } };
  const { draw } = bindFakeDraw(viewer);
  let handler = null;
  const layer = createDroneAirspaceLayer({
    source: { getSnapshot: async () => [] },
    overlayHost: {
      setEntries() {},
      setVisible() {},
      clearSource() {},
      hitTest: () => null,
    },
    inputFor: () => ({
      onClick(fn) {
        handler = fn;
        return () => {};
      },
    }),
    picking: {
      resolvePickId: () => 'x',
      isOwnedByOtherLayer: () => false,
      clickCard: () => null,
    },
    onGroundClick: () => {},
  });
  layer.init(viewer);
  layer.enable(viewer);
  handler(event());
  const set = [...draw.sets.values()].find((s) =>
    [...s.items.keys()].includes('drone-airspace-click-mark'),
  );
  const mark = new Map(set.items).get('drone-airspace-click-mark');
  assert.ok(Math.abs(mark.pos.lat - 32.1) < 0.001);
  assert.deepEqual(mark.size, [56, 56]);
  assert.match(mark.image.svg, /<circle/);
  assert.equal(mark.pickable, false);
});

test('place search: markSpot draws the reticle without a click, and bad input is refused', () => {
  const viewer = { scene: { pick: () => null } };
  const { draw } = bindFakeDraw(viewer);
  const layer = createDroneAirspaceLayer({
    source: { getSnapshot: async () => [] },
    overlayHost: {
      setEntries() {},
      setVisible() {},
      clearSource() {},
      hitTest: () => null,
    },
    inputFor: () => ({ onClick: () => () => {} }),
    picking: {
      resolvePickId: () => 'x',
      isOwnedByOtherLayer: () => false,
      clickCard: () => null,
    },
  });
  layer.init(viewer);
  layer.enable(viewer);
  assert.equal(layer.markSpot({ lat: 31.78, lon: 35.22 }), true);
  const set = [...draw.sets.values()].find((s) =>
    [...s.items.keys()].includes('drone-airspace-click-mark'),
  );
  assert.ok(
    Math.abs(
      new Map(set.items).get('drone-airspace-click-mark').pos.lat - 31.78,
    ) < 0.001,
  );
  assert.equal(layer.markSpot({ lat: NaN, lon: 1 }), false);
  assert.equal(layer.markSpot(null), false);
});

test('place search: flyToSpot asks the camera for a straight-down flight over the spot, and refuses bad input', () => {
  const flights = [];
  const camera = {
    flyTo: (...args) => flights.push(args),
    // The layer also reads the camera height and listens for moves.
    pose: () => ({
      height: 100_000,
      lat: 31.4,
      lon: 34.9,
      frameIsIdentity: true,
    }),
    on: () => () => {},
  };
  const viewer = { scene: { pick: () => null } };
  bindFakeDraw(viewer, { camera });
  const layer = createDroneAirspaceLayer({
    source: { getSnapshot: async () => [] },
    overlayHost: {
      setEntries() {},
      setVisible() {},
      clearSource() {},
      hitTest: () => null,
    },
    inputFor: () => ({ onClick: () => () => {} }),
    picking: {
      resolvePickId: () => 'x',
      isOwnedByOtherLayer: () => false,
      clickCard: () => null,
    },
  });
  layer.init(viewer);
  assert.equal(layer.flyToSpot({ lat: 31.78, lon: 35.22 }), true);
  assert.equal(flights.length, 1, 'the camera was asked to fly');
  assert.deepEqual(flights[0][0], { lon: 35.22, lat: 31.78, height: 40000 });
  assert.equal(
    flights[0][1].orientation,
    undefined,
    'default orientation: straight down',
  );
  assert.equal(layer.flyToSpot({ lat: 'x', lon: 1 }), false);
  assert.equal(flights.length, 1, 'bad input flies nowhere');
});

function phoneView() {
  const flights = [];
  const pose = {
    height: 330_000,
    lat: 31.8,
    lon: 34.9,
    fovy: Math.PI / 3,
    heading: 0,
    pitch: -Math.PI / 2,
    roll: 0,
    frameIsIdentity: true,
  };
  const camera = {
    flyTo: (...args) => flights.push(args),
    pose: () => pose,
    on: () => () => {},
    followed: null,
  };
  const viewer = {
    scene: {
      pick: () => null,
      canvas: { clientHeight: 844, clientWidth: 390 },
    },
  };
  viewer.canvas = viewer.scene.canvas;
  bindFakeDraw(viewer, { camera });
  const layer = createDroneAirspaceLayer({
    source: { getSnapshot: async () => [] },
  });
  layer.init(viewer);
  return { layer, flights, camera, pose };
}
const screenY = (spot, at) =>
  spotOnScreen(spot, { ...at, fovy: Math.PI / 3, canvasHeight: 844 }).y;

test('phone: a spot under the sheet slides above it, at the same height (issue 87)', () => {
  const { layer, flights, pose } = phoneView();
  const spot = { lat: 30.9, lon: 34.9 };
  assert.ok(screenY(spot, pose) > 310, 'it starts hidden');
  assert.equal(layer.keepSpotAbove(spot, 310), true);
  const [to, options] = flights[0];
  assert.equal(to.height, 330_000);
  assert.equal(options.maxHeight, 330_000, 'no zoom arc on the way');
  assert.ok(screenY(spot, to) < 310 - 28, 'the whole reticle is above');
});

test('phone: a spot already clear, or no sheet, or a followed aircraft, stays put', () => {
  const { layer, flights, camera } = phoneView();
  assert.equal(layer.keepSpotAbove({ lat: 32.6, lon: 35 }, 310), false);
  assert.equal(layer.keepSpotAbove({ lat: 30.9, lon: 35 }, null), false);
  camera.followed = {};
  assert.equal(layer.keepSpotAbove({ lat: 30.9, lon: 35 }, 310), false);
  assert.equal(flights.length, 0);
});

test('phone: a searched or briefed place is flown to above the sheet', () => {
  const { layer, flights } = phoneView();
  const spot = { lat: 29.5577, lon: 34.9519 };
  layer.flyToSpot(spot, undefined, { coveredTop: 310 });
  const y = screenY(spot, flights[0][0]);
  assert.ok(Math.abs(y - 310 * 0.72) < 0.5, `y ${y}`);
});

test('without the option, clicks behave as before', () => {
  const { click } = setup();
  assert.doesNotThrow(() => click(event()));
});

test('a zone card is anchored where the zone was clicked, so a big zone whose centre is off screen still shows it (issue 6)', async () => {
  const viewer = { scene: { pick: () => null } };
  const { draw } = bindFakeDraw(viewer);
  let handler = null;
  const published = [];
  // A big zone: its centre (31.5, 35.0) is far from the click (31.1, 34.6).
  const big = [
    [34.5, 31.0],
    [35.5, 31.0],
    [35.5, 32.0],
    [34.5, 32.0],
    [34.5, 31.0],
  ];
  const layer = createDroneAirspaceLayer({
    source: {
      getSnapshot: async () => [
        {
          stableId: 'aip:LLR90',
          name: 'Restricted area LLR90 (AIP Israel)',
          typeCode: 'C',
          type: 'Official restriction',
          category: 'restricted',
          agency: 'Source: AIP Israel ENR 5.1',
          polygons: [[big]],
        },
      ],
    },
    overlayHost: {
      setEntries: (_source, entries) => published.push(entries),
      setVisible() {},
      clearSource() {},
      hitTest: () => null,
    },
    inputFor: () => ({
      onClick(fn) {
        handler = fn;
        return () => {};
      },
    }),
    picking: {
      resolvePickId: () => 'x',
      isOwnedByOtherLayer: () => false,
      clickCard: () => null,
    },
  });
  layer.init(viewer);
  layer.enable(viewer);
  await layer.update(viewer);
  const fills = [...draw.sets.values()].find((s) =>
    s.spec.id.endsWith(':fills'),
  );
  const hit = {
    set: fills.spec.id,
    id: 'drone-airspace:aip:LLR90:0',
    surface: false,
  };
  handler(
    event({
      topHit: hit,
      drawHit: hit,
      ground: () => fromDegrees(34.6, 31.1, 0),
    }),
  );
  const card = published.at(-1)[0];
  assert.equal(card.id, 'drone-airspace-card:aip:LLR90');
  const at = fromDegrees(34.6, 31.1, 0);
  assert.ok(
    Math.hypot(
      card.position.x - at.x,
      card.position.y - at.y,
      card.position.z - at.z,
    ) < 1,
    'the card sits at the click, not at the zone centre',
  );
  // A later refresh keeps the card where it was clicked.
  await layer.update(viewer);
  const again = published.at(-1)[0];
  assert.ok(
    Math.hypot(
      again.position.x - at.x,
      again.position.y - at.y,
      again.position.z - at.z,
    ) < 1,
  );
  // Closed by the visitor, no redraw or refresh brings it back.
  again.onDismiss();
  const count = published.length;
  layer.getRowControls().chips[0].onClick();
  await layer.update(viewer);
  assert.ok(
    published.slice(count).every((entries) => entries.length === 0),
    'the closed card stays closed',
  );
});

test('phone held sideways: only a spot under the side sheet moves, and sideways', () => {
  const { layer, flights } = phoneView();
  // The fake canvas is 390 px wide; the sheet stands from x 200, its top at 90.
  const clear = { lat: 31.0, lon: 33.9 };
  assert.equal(layer.keepSpotAbove(clear, 90, { from: 0, to: 200 }), false);
  const under = { lat: 31.0, lon: 35.6 };
  assert.equal(layer.keepSpotAbove(under, 90, { from: 0, to: 200 }), true);
  const [to] = flights[0];
  assert.ok(to.lon > 34.9, 'the view slides east');
  assert.ok(Math.abs(to.lat - 31.8) < 0.01, 'not up or down');
  // The panel at the left (issue 140): the spot it covers slides the other way.
  const left = phoneView();
  const strip = { from: 190, to: 330 };
  assert.equal(left.layer.keepSpotAbove(clear, 90, strip), true);
  assert.ok(left.flights[0][0].lon < 34.9, 'the view slides west');
  assert.equal(left.layer.keepSpotAbove({ lat: 31.0, lon: 35.2 }, 90, strip), false);
});

// Issue 114: Brief (and the place search) never throws away a closer view of
// the spot. The phone view above, zoomed in to about 2.5 km on a spot.
const CLOSE_SPOT = { lat: 31.8, lon: 34.9 };

test('a spot clearly visible from closer than the fly height: the camera stays put', () => {
  const { layer, flights, pose } = phoneView();
  pose.height = 2500;
  assert.equal(layer.flyToSpot(CLOSE_SPOT), true);
  assert.equal(
    layer.flyToSpot(CLOSE_SPOT, undefined, { coveredTop: 800 }),
    true,
  );
  assert.equal(flights.length, 0);
});

test('a close view with the spot under the sheet slides at the same zoom', () => {
  const { layer, flights, pose } = phoneView();
  pose.height = 2500;
  layer.flyToSpot(CLOSE_SPOT, undefined, { coveredTop: 310 });
  assert.equal(flights.length, 1);
  assert.equal(flights[0][0].height, 2500);
});

test('a close view of somewhere else still flies to the spot', () => {
  const { layer, flights, pose } = phoneView();
  pose.height = 2500;
  layer.flyToSpot({ lat: 29.56, lon: 34.95 });
  assert.equal(flights[0][0].height, 40000);
});

test('from farther than the fly height a visible spot is still zoomed to (issue 86)', () => {
  const { layer, flights } = phoneView();
  layer.flyToSpot(CLOSE_SPOT);
  assert.equal(flights[0][0].height, 40000);
});

test('an open zone card changes language, and a closed one stays closed (issue 120)', async () => {
  const viewer = { scene: { pick: () => null } };
  const { draw } = bindFakeDraw(viewer);
  let handler = null;
  const published = [];
  const ring = [
    [34.5, 31.0],
    [35.5, 31.0],
    [35.5, 32.0],
    [34.5, 31.0],
  ];
  const layer = createDroneAirspaceLayer({
    source: {
      getSnapshot: async () => [
        {
          stableId: 'x:1',
          name: 'Unnamed airspace',
          typeCode: 'U',
          type: 'Unofficial zone',
          category: 'other',
          polygons: [[ring]],
        },
      ],
    },
    overlayHost: {
      setEntries: (_source, entries) => published.push(entries),
      setVisible() {},
      clearSource() {},
    },
    inputFor: () => ({
      onClick(fn) {
        handler = fn;
        return () => {};
      },
    }),
    picking: { clickCard: () => null, resolvePickId: () => null },
  });
  layer.init(viewer);
  layer.enable(viewer);
  await layer.update(viewer);
  const fills = [...draw.sets.values()].find((s) =>
    s.spec.id.endsWith(':fills'),
  );
  const hit = {
    set: fills.spec.id,
    id: 'drone-airspace:x:1:0',
    surface: false,
  };
  handler(event({ topHit: hit, drawHit: hit }));
  const title = () => published.at(-1)?.[0]?.title;
  assert.match(title(), /Unnamed airspace/);
  setLocale('he');
  assert.doesNotMatch(title(), /Unnamed airspace/);
  setLocale('en');
  assert.match(title(), /Unnamed airspace/);
  published.at(-1)[0].onDismiss();
  const count = published.length;
  setLocale('he');
  setLocale('en');
  assert.equal(published.length, count, 'closed stays closed');
  layer.destroy();
});
