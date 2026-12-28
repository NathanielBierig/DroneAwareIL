// The app's wiring: the failed-load warning (issue 111) and keeping a tapped
// spot in view when the phone turns (issue 116).
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { createApplicationDroneAirspace } from './droneAirspace.js';
import { BRIEF_AT_EVENT, GO_TO_EVENT } from '../../regionSidebar/briefAt.js';
import { fromDegrees } from '../../geo/ellipsoid.js';
import { bindFakeDraw } from '../../testSupport/fakeDrawPort.mjs';

function setup(t, { phone = true } = {}) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const note = { hidden: true };
  const win = new EventTarget();
  win.innerWidth = phone ? 844 : 1280;
  win.innerHeight = 390;
  win.matchMedia = () => ({ matches: phone });
  const before = { window: globalThis.window, document: globalThis.document };
  globalThis.window = win;
  // The sheet is down, so it covers no map.
  globalThis.document = {
    addEventListener() {},
    removeEventListener() {},
    body: {
      classList: { contains: () => true },
      getAttribute: () => null,
      style: { getPropertyValue: () => '' },
    },
    getElementById: (id) => (id === 'zones-note' ? note : null),
  };
  t.after(() => Object.assign(globalThis, before));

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
  const flights = [];
  let rest = () => {};
  const camera = {
    flyTo: (...args) => flights.push(args),
    pose: () => pose,
    on: (event, listener) => {
      rest = listener;
      return () => {};
    },
    followed: null,
  };
  const canvas = { clientWidth: 844, clientHeight: 390 };
  const viewer = { scene: { pick: () => null, canvas }, canvas };
  bindFakeDraw(viewer, { camera });
  let click = null;
  const briefed = [];
  win.addEventListener(BRIEF_AT_EVENT, (e) => briefed.push(e.detail));
  const layer = createApplicationDroneAirspace({
    source: {
      getSnapshot: async () => {
        throw new Error('Drone zones HTTP 503');
      },
    },
    overlayHost: { setEntries() {}, setVisible() {}, clearSource() {} },
    inputFor: () => ({
      onClick(fn) {
        click = fn;
        return () => {};
      },
    }),
    picking: { isOwnedByOtherLayer: () => false, clickCard: () => null },
  });
  layer.attachDataManager({ viewer });
  t.after(() => layer.destroy());
  const tap = (lat, lon) =>
    click({ topHit: null, ground: () => fromDegrees(lon, lat, 0) });
  const turn = (width, height) => {
    win.innerWidth = width;
    Object.assign(canvas, { clientWidth: width, clientHeight: height });
    win.dispatchEvent(new Event('resize'));
    t.mock.timers.tick(500);
  };
  const search = (lat, lon) =>
    win.dispatchEvent(new CustomEvent(GO_TO_EVENT, { detail: { lat, lon } }));
  /** The resize event alone; the layout may follow it. */
  const resize = (width) => {
    win.innerWidth = width;
    win.dispatchEvent(new Event('resize'));
  };
  return {
    search,
    resize,
    canvas,
    tick: (ms) => t.mock.timers.tick(ms),
    layer,
    viewer,
    note,
    flights,
    tap,
    turn,
    pose,
    briefed,
    rest: () => rest(),
  };
}

test('the map warning follows the failed load, and goes with the layer off', async (t) => {
  const h = setup(t);
  h.layer.init(h.viewer);
  h.layer.enable();
  await h.layer.update();
  assert.equal(h.note.hidden, false);
  h.layer.disable();
  assert.equal(h.note.hidden, true);
});

// Past the right edge once the canvas is 390 px wide.
const FAR_EAST = [31.8, 36.8];

test('turning the phone brings a tapped spot back into view', (t) => {
  const h = setup(t);
  h.tap(...FAR_EAST);
  assert.equal(h.briefed.length, 1);
  h.turn(390, 844);
  assert.equal(h.flights.length, 1);
});

test('the map stays put when the visitor moved off the spot', (t) => {
  const h = setup(t);
  h.tap(...FAR_EAST);
  h.pose.lon = 30; // panned far west: the spot no longer shows
  h.rest();
  h.turn(390, 844);
  assert.equal(h.flights.length, 0);
});

test('resizing a desktop window never moves the map', (t) => {
  const h = setup(t, { phone: false });
  h.tap(...FAR_EAST);
  h.turn(1000, 2400); // the spot is now past the edge
  assert.equal(h.flights.length, 0);
});

test('the warning is existing wording, hidden at first, and the first-visit hint cannot hide it', () => {
  const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
  const [element] = /<div id="zones-note"[^>]*>[^<]*<\/div>/.exec(
    read('../../../index.html'),
  );
  assert.match(element, /data-i18n hidden>/);
  const text = />([^<]+)</.exec(element)[1];
  assert.ok(JSON.parse(read('../../i18n/locales/he.json'))[text], 'in Hebrew');
  // Two ids outrank `body:has(#click-hint…) .gnss-note { display: none }`.
  assert.match(
    read('../../ui/styles/calm.css'),
    /body:has\(#zones-note\) #zones-note:not\(\[hidden\]\) \{\s*display: block;/,
  );
});

test('a searched place is brought back into view too', (t) => {
  const h = setup(t);
  h.search(...FAR_EAST);
  const flown = h.flights.length;
  h.turn(390, 844);
  assert.equal(h.flights.length, flown + 1);
});

test('the layout is read after it settles, and a camera rest mid-turn is ignored', (t) => {
  const h = setup(t);
  h.tap(...FAR_EAST);
  h.resize(390);
  // The map takes its new size after the resize event.
  Object.assign(h.canvas, { clientWidth: 390, clientHeight: 844 });
  h.rest(); // the spot does not show now, but nobody moved the map
  h.tick(499);
  assert.equal(h.flights.length, 0);
  h.tick(1);
  assert.equal(h.flights.length, 1);
});

test('a browser bar changing only the height never moves the map', (t) => {
  const h = setup(t);
  h.tap(...FAR_EAST);
  Object.assign(h.canvas, { clientWidth: 390 });
  h.resize(844);
  h.tick(500);
  assert.equal(h.flights.length, 0);
});
