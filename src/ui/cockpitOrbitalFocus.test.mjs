// src/ui/cockpitOrbitalFocus.test.mjs — the orbital view's Live Signals
// rows and its ground focus: the rows list the Mapped Installations layer's
// sites around the satellite (getNearby) and the nearest satellites; a site
// row, or a click on the site's marker (the layer's pick ids), turns the
// camera onto it and holds it as the satellite moves; a click elsewhere, the
// row again, NADIR or the site leaving the reach eases the view back, never
// in one jump; a satellite row rides that satellite and stays in orbit.
// The layers are stubs with the real methods' shapes. Over happy-dom.
import '../testSupport/registerDom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPinia } from 'pinia';
import { createApp, defineComponent, h, nextTick } from 'vue';
import * as Cesium from 'cesium';
import {
  bindFakeCesiumCamera,
  followEntity,
} from '../testSupport/fakeCameraPort.mjs';
import { followedOf } from '../data/followed.js';
import { fakeScenePorts } from '../testSupport/fakeCesiumScene.mjs';
import {
  FAKE_EVENT_TYPES,
  FakeScreenSpaceEventHandler,
  fakeInput,
} from '../input/testDoubles.mjs';
import { CockpitViewController } from './cockpitController.js';
import { setLocale, t as translate } from '../i18n/index.js';
import { useCockpitStore } from './stores/cockpit.js';
import { useHudStore } from './stores/hud.js';
import CockpitView from './views/CockpitView.vue';
import ContextView from './views/ContextView.vue';
import IntelHudView from './views/IntelHudView.vue';
import { claimPointer, releasePointer } from '../data/inputOwnership.js';
import { setClickCardHitTest } from '../data/pickRegistry.js';
import { ORBITAL_FOCUS_EASE_TAU_MS } from '../cockpitOrbitalFocus.js';
import { ORBITAL_HOP_MS } from '../cockpitOrbitalSatellites.js';

const START_MS = 1_800_000_000_000;
const ASPECT = 16 / 9;
const FRAME_MS = 16;

/** Satellites the layer knows, by NORAD id: the ridden one and its neighbours. */
const SATELLITES = Object.freeze({
  25544: {
    name: 'ISS (ZARYA)',
    lat: 30,
    lon: -97,
    alt: 420_000,
    cls: 'stations',
  },
  49260: {
    name: 'LANDSAT 9',
    lat: 31.5,
    lon: -95,
    alt: 705_000,
    cls: 'imaging',
  },
  40697: {
    name: 'SENTINEL-2A',
    lat: 26,
    lon: -99,
    alt: 786_000,
    cls: 'imaging',
  },
  99001: {
    name: 'DEB FRAGMENT',
    lat: 30.2,
    lon: -97.1,
    alt: 430_000,
    cls: 'debris',
  },
});

/** Mapped sites as the installations layer keeps them. */
const SITES = Object.freeze({
  alpha: {
    id: 'osm:military:way/101',
    osmKey: 'way/101',
    name: 'Camp Alpha',
    class: 'base',
    lat: 31,
    lon: -96.5,
    memberNames: ['North Field'],
    at: { x: 100, y: 100 },
    // Where the overlay paints its label box: nothing picks there.
    labelAt: { x: 140, y: 70 },
  },
  bravo: {
    id: 'osm:military:way/202',
    osmKey: 'way/202',
    name: 'Bravo Field',
    class: 'airfield',
    lat: 29.2,
    lon: -97.8,
    at: { x: 300, y: 300 },
  },
  // Beyond the ±45° reach of the ISS at its start.
  far: {
    id: 'osm:military:way/303',
    osmKey: 'way/303',
    name: 'Far Range',
    class: 'range',
    lat: 33.5,
    lon: -101,
    at: { x: 500, y: 50 },
  },
});

const EMPTY_GROUND = Object.freeze({ x: 640, y: 360 });

/** The Mapped Installations layer: its records, getNearby, getById, findByPick. */
function installationsLayer() {
  const records = Object.values(SITES).map((site) => ({
    id: site.id,
    osmKey: site.osmKey,
    name: site.name,
    class: site.class,
    kind: 'installation',
    latitude: site.lat,
    longitude: site.lon,
    memberNames: site.memberNames || [],
    sources: [{ name: 'OpenStreetMap', id: site.osmKey }],
  }));
  const layer = {
    enabled: true,
    records,
    calls: { getNearby: 0 },
    withPosition(record) {
      return {
        ...record,
        position: Cesium.Cartesian3.fromDegrees(
          record.longitude,
          record.latitude,
          0,
        ),
      };
    },
    // As the layer's own: loaded installations within `rangeM` of
    // `center`, nearest first, each with its drawn position and distance.
    getNearby(center, rangeM, maxCount = 50) {
      layer.calls.getNearby += 1;
      if (!center) return [];
      const from = Cesium.Cartographic.fromCartesian(center);
      const geodesic = new Cesium.EllipsoidGeodesic();
      return layer.records
        .filter((record) => record.kind === 'installation')
        .map((record) => {
          geodesic.setEndPoints(
            from,
            Cesium.Cartographic.fromDegrees(record.longitude, record.latitude),
          );
          return {
            ...layer.withPosition(record),
            distanceM: geodesic.surfaceDistance,
          };
        })
        .filter((record) => record.distanceM <= rangeM)
        .sort((a, b) => a.distanceM - b.distanceM)
        .slice(0, maxCount);
    },
    getById(id) {
      if (!layer.enabled) return null;
      const record = layer.records.find((r) => r.id === String(id));
      return record ? layer.withPosition(record) : null;
    },
    // A query hit on a named marker carries its installation id.
    findByPick(hit) {
      const id = hit?.meta?.installationId ?? null;
      return id ? layer.getById(id) : null;
    },
    // As the layer's: the label box the overlay paints, where no primitive
    // picks (the dot is left to the pick ids here).
    findAt(position) {
      const site = Object.values(SITES).find(
        (s) =>
          s.labelAt &&
          s.labelAt.x === position?.x &&
          s.labelAt.y === position?.y,
      );
      return site ? layer.getById(site.id) : null;
    },
  };
  return layer;
}

/** The satellites layer: tracking, the Cockpit subject and every position. */
function satellitesLayer(viewer) {
  const positions = new Map(
    Object.entries(SATELLITES).map(([id, sat]) => [Number(id), { ...sat }]),
  );
  const layer = {
    tracked: 25544,
    calls: [],
    position(id) {
      const sat = positions.get(id);
      return Cesium.Cartesian3.fromDegrees(sat.lon, sat.lat, sat.alt);
    },
    move(dLat, dLon) {
      const sat = positions.get(layer.tracked);
      sat.lat += dLat;
      sat.lon += dLon;
    },
    getCockpitSubject() {
      if (layer.tracked === null) return null;
      const sat = positions.get(layer.tracked);
      return {
        kind: 'satellite',
        layerId: 'satellites',
        id: String(layer.tracked),
        noradId: layer.tracked,
        name: sat.name,
        classLabel: sat.cls.toUpperCase(),
        latitude: sat.lat,
        longitude: sat.lon,
        altitudeM: sat.alt,
        velocityMps: 7_600,
        groundTrackDeg: 51.6,
        satelliteClass: sat.cls,
        stale: false,
      };
    },
    getCockpitPosition(result) {
      if (layer.tracked === null) return null;
      return Cesium.Cartesian3.clone(layer.position(layer.tracked), result);
    },
    getAllPositions(maxCount = 300) {
      return [...positions.entries()].slice(0, maxCount).map(([id, sat]) => ({
        id,
        label: sat.name,
        position: layer.position(id),
        latitude: sat.lat,
        longitude: sat.lon,
        altitudeM: sat.alt,
        satelliteClass: sat.cls,
      }));
    },
    // As the layer's: the nearest shown satellites, bounded, with the
    // asked-for ids and classes left out.
    getNearestPositions(
      center,
      maxCount = 8,
      { excludeIds = [], excludeClasses = [] } = {},
    ) {
      layer.calls.push(['nearest']);
      const skip = new Set(excludeIds.map(String));
      return layer
        .getAllPositions()
        .filter((entry) => !skip.has(String(entry.id)))
        .filter((entry) => !excludeClasses.includes(entry.satelliteClass))
        .map((entry) => ({
          ...entry,
          distanceM: Cesium.Cartesian3.distance(center, entry.position),
        }))
        .sort((a, b) => a.distanceM - b.distanceM)
        .slice(0, maxCount);
    },
    /** The satellite leaves the catalogue. */
    remove(id) {
      positions.delete(Number(id));
    },
    // As the layer's: tracking hands the camera to Cesium's follow.
    trackById(noradId) {
      const id = Number(noradId);
      if (!positions.has(id)) return false;
      layer.calls.push(['track', id]);
      layer.tracked = id;
      followEntity(viewer, {
        position: { getValue: () => layer.position(id) },
      });
      return true;
    },
    setCockpitSubject(noradId) {
      layer.calls.push(['subject', noradId]);
      return true;
    },
    refocusTrackedById: () => true,
    drop() {
      layer.tracked = null;
    },
  };
  return layer;
}

function fixture(t, { reducedMotion = false } = {}) {
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement('div'));
  const pinia = createPinia();
  const app = createApp(
    defineComponent(() => () => [
      h(ContextView),
      h(IntelHudView),
      h(CockpitView),
    ]),
  ).use(pinia);
  app.mount(host);
  useHudStore(pinia);
  const store = useCockpitStore(pinia);
  const previousMatchMedia = globalThis.matchMedia;
  globalThis.matchMedia = (query) => ({
    matches: query.includes('reduce') && reducedMotion,
  });
  const listeners = () => ({ addEventListener: () => () => {} });
  const shots = [];
  const picks = new Map();
  const viewer = {
    clock: { currentTime: null },
    camera: {
      frustum: { fov: 1, aspectRatio: ASPECT },
      cancelFlight() {},
      setView({ destination, orientation }) {
        shots.push({
          destination: Cesium.Cartesian3.clone(destination),
          direction: Cesium.Cartesian3.clone(orientation.direction),
          up: Cesium.Cartesian3.clone(orientation.up),
        });
      },
    },
    entities: { contains: () => false },
    scene: {
      preUpdate: listeners(),
      screenSpaceCameraController: { enableInputs: true },
    },
    trackedEntityChanged: listeners(),
  };
  // The renderer's own click and double-click: its click picks into its
  // selection; its double-click follows what it picks, which would end the
  // orbital view. Counted when the scene's input lets them run.
  const handler = {
    stockClicks: 0,
    stockDoubleClicks: 0,
  };
  handler.stockDouble = ({ position }) => {
    handler.stockDoubleClicks += 1;
    const picked = picks.get(`${position.x},${position.y}`);
    followEntity(
      viewer,
      picked ? { position: { getValue: () => null } } : null,
    );
  };
  // The viewer's stock handler holds them, so the scene's input has them to
  // hold off.
  const stock = new FakeScreenSpaceEventHandler();
  stock.setInputAction(() => {}, FAKE_EVENT_TYPES.LEFT_CLICK);
  stock.setInputAction(handler.stockDouble, FAKE_EVENT_TYPES.LEFT_DOUBLE_CLICK);
  viewer.screenSpaceEventHandler = stock;

  const sites = installationsLayer();
  const satellites = satellitesLayer(viewer);
  const modeEvents = [];
  const onMode = (event) => modeEvents.push(event.detail);
  window.addEventListener('gev:cockpit-mode-changed', onMode);
  // The Cockpit drives the camera, reads frames and picks through ports: the
  // Cesium camera port over the fake camera, and a pick that answers from
  // the named markers the test draws.
  const ports = fakeScenePorts(viewer);
  bindFakeCesiumCamera(viewer, {
    ...ports,
    query: {
      ...ports.query,
      pick: (x, y) =>
        picks.get(`${x},${y}`) ?? { set: '', id: '', surface: true },
    },
  });
  const input = fakeInput(viewer);
  const cockpit = new CockpitViewController(viewer, {
    services: {
      flightsLayer: { getTrackedInfo: () => null },
      militaryFlightsLayer: { getTrackedInfo: () => null },
      aisLiveVesselsLayer: { getCockpitSubject: () => null },
      satellitesLayer: satellites,
      militaryInstallationsLayer: sites,
      militaryAwarenessLayer: {},
      isLayerEnabled: (layerId) =>
        layerId === 'military-installations' ? sites.enabled : true,
      isTr3b: () => false,
      holdContinuousRender() {},
      releaseContinuousRender() {},
      cachedGroundFloor: () => null,
      GROUND_FLOOR_LIFT_M: 0,
    },
    isEntryAllowed: () => false,
    isBridgeEntryAllowed: () => false,
    isOrbitEntryAllowed: () => true,
    publish: {
      presence: (view) => store.publishPresence(view),
      instruments: (view) => store.publishInstruments(view),
      route: (view) => store.publishRoute(view),
      radar: (view) => store.publishRadar(view),
      orbital: (view) => store.publishOrbital(view),
      signals: (rows) => store.publishSignals(rows),
    },
  });
  let stockHolds = 0;
  cockpit.holdStockFollow = () => {
    stockHolds += 1;
    let held = true;
    return () => {
      if (held) stockHolds -= 1;
      held = false;
    };
  };
  Object.assign(cockpit, {
    setVisionMode() {},
    showBriefPage() {},
    startBriefRotation() {},
    stopBriefRotation() {},
    scheduleContextLayout() {},
    updateLocalPosition() {},
    maybeRefreshRegionalBrief() {},
    updateContext() {},
    updateRoute() {},
  });
  // Named markers pick as items carrying `{ installationId }`, as the layer
  // draws them.
  for (const site of Object.values(SITES))
    picks.set(`${site.at.x},${site.at.y}`, {
      set: 'installations:named',
      id: site.id,
      meta: { installationId: site.id },
    });

  const originalNow = performance.now;
  const originalDateNow = Date.now;
  let nowMs = START_MS;
  performance.now = () => nowMs;
  Date.now = () => nowMs;

  t.after(() => {
    window.removeEventListener('gev:cockpit-mode-changed', onMode);
    cockpit.stop();
    input.destroy();
    app.unmount();
    globalThis.matchMedia = previousMatchMedia;
    performance.now = originalNow;
    Date.now = originalDateNow;
    document.body.classList.remove(
      'cockpit-mode',
      'cockpit-bridge',
      'cockpit-orbit',
    );
  });

  const frame = () => {
    nowMs += FRAME_MS;
    cockpit.update();
    return shots.at(-1);
  };
  /** A click, with the renderer's own click when the input lets it run. */
  const click = (position) => {
    if (input.stockEnabled('select')) handler.stockClicks += 1;
    input.tap(position);
  };
  return {
    $: (selector) => document.querySelector(selector),
    cockpit,
    viewer,
    store,
    shots,
    handler,
    sites,
    satellites,
    modeEvents,
    frame,
    input,
    click,
    /**
     * A double-click as the scene's input sees it: a click, a second press
     * and the double. The renderer's own follow runs unless the second
     * press held it off.
     */
    doubleClick(position) {
      click(position);
      input.down(position);
      input.up(position);
      if (stockHolds === 0 && input.stockEnabled('dblclickFollow'))
        handler.stockDouble({ position });
      input.dblclick(position);
    },
    /** Rebuild the Context card on the next frame, past its clock. */
    refreshCard() {
      nowMs += 1000;
      cockpit.update();
    },
  };
}

async function settle() {
  await nextTick();
  await Promise.resolve();
}

async function inOrbit(t, options) {
  const scene = fixture(t, options);
  assert.equal(scene.cockpit.enter(), true);
  await settle();
  scene.frame();
  scene.refreshCard();
  await settle();
  return scene;
}

const angleDeg = (a, b) =>
  Cesium.Math.toDegrees(Cesium.Cartesian3.angleBetween(a, b));

const sitePosition = (key) =>
  Cesium.Cartesian3.fromDegrees(SITES[key].lon, SITES[key].lat, 0);

/** How far the camera looks from a site, degrees. */
function missDeg(shot, key) {
  const line = Cesium.Cartesian3.subtract(
    sitePosition(key),
    shot.destination,
    new Cesium.Cartesian3(),
  );
  return angleDeg(shot.direction, line);
}

/** The camera's angle from nadir, degrees. */
function offNadir(shot) {
  const toCentre = Cesium.Cartesian3.negate(
    shot.destination,
    new Cesium.Cartesian3(),
  );
  return angleDeg(shot.direction, toCentre);
}

/** The off-nadir angle to a site from the camera's position, degrees. */
function siteOffNadir(shot, key) {
  const line = Cesium.Cartesian3.subtract(
    sitePosition(key),
    shot.destination,
    new Cesium.Cartesian3(),
  );
  const toCentre = Cesium.Cartesian3.negate(
    shot.destination,
    new Cesium.Cartesian3(),
  );
  return angleDeg(line, toCentre);
}

/**
 * Run frames, the satellite drifting a little each one, and return the
 * largest turn of the camera between two frames.
 */
function run(scene, frames, { drift = 0.0005 } = {}) {
  let largest = 0;
  let previous = scene.shots.at(-1);
  for (let i = 0; i < frames; i += 1) {
    scene.satellites.move(drift, drift);
    const shot = scene.frame();
    largest = Math.max(largest, angleDeg(previous.direction, shot.direction));
    previous = shot;
  }
  return largest;
}

/** Frames enough for the focus easing to land (about 12 time constants). */
const LAND_FRAMES = Math.ceil((12 * ORBITAL_FOCUS_EASE_TAU_MS) / FRAME_MS);

/**
 * No frame turns the camera further than this: a smooth turn, no jump. The
 * focus clock moves about 6% of the way in a 16 ms frame, so even a swing
 * back from the 45° reach stays under it.
 */
const MAX_TURN_PER_FRAME_DEG = 3;

/** A Live Signals row's button, by layer and id. */
const rowButton = (scene, layerId, id) =>
  scene.$(
    `#cockpit-signal-list button[data-signal-layer="${layerId}"][data-signal-id="${id}"]`,
  );
const siteRow = (scene, key) =>
  rowButton(scene, 'military-installations', SITES[key].id);
const satelliteRow = (scene, id) => rowButton(scene, 'satellites', String(id));
/** The rows as published: title, detail, tone and target. */
const rows = (scene) => scene.store.signals ?? [];
/** Rebuild the rows and let the view render them. */
async function refreshRows(scene) {
  scene.refreshCard();
  await settle();
}

test('RETURN to a satellite that left the catalogue offers the one before it', async (t) => {
  const scene = await inOrbit(t);
  const { cockpit, satellites } = scene;
  satelliteRow(scene, 49260).click();
  for (let i = 0; i < 80; i += 1) scene.frame();
  await settle();
  satelliteRow(scene, 40697).click();
  for (let i = 0; i < 80; i += 1) scene.frame();
  await settle();
  assert.ok(rows(scene).some((row) => row.title === 'RETURN · LANDSAT 9'));
  satellites.remove(49260);
  satelliteRow(scene, 49260).click();
  assert.equal(cockpit.subjectId, 40697, 'still on the same satellite');
  await settle();
  assert.ok(
    rows(scene).some((row) => row.title === 'RETURN · ISS (ZARYA)'),
    'the one before',
  );
  satelliteRow(scene, 25544).click();
  assert.equal(cockpit.subjectId, 25544);
});

test('leaving orbit leaves no orbital rows to act on', async (t) => {
  const scene = await inOrbit(t);
  scene.click(SITES.alpha.at);
  run(scene, 5);
  scene.satellites.drop();
  scene.frame();
  assert.equal(scene.cockpit.active, false);
  assert.equal(scene.store.presence.context, false);
  scene.click(SITES.bravo.at);
  assert.equal(scene.cockpit.toggleOrbitalFocus(SITES.bravo.id), false);
  assert.equal(scene.cockpit.onOrbitalClick(SITES.bravo.at), false);
  assert.equal(scene.cockpit.rideOrbitalSatellite(49260), false);
  assert.equal(
    scene.cockpit.handleOrbitalSignalClick('satellites', '49260'),
    false,
  );
});

test('stopping the Cockpit leaves both clicks to the renderer', async (t) => {
  const scene = await inOrbit(t);
  scene.cockpit.stop();
  scene.doubleClick(SITES.alpha.at);
  assert.equal(scene.handler.stockClicks, 1, 'its own click runs');
  assert.equal(scene.handler.stockDoubleClicks, 1, 'and its own follow');
  assert.equal(scene.input.stockEnabled('select'), true);
  assert.equal(scene.input.stockEnabled('dblclickFollow'), true);
});

/**
 * A view from the station: its camera 20 m above the satellite, looking 65°
 * below level toward the north, as the satellites layer gives it. Camp Alpha,
 * about 120 km to the north-east of a satellite 420 km up, is some 74°
 * below level from it: within the view's reach.
 */
function stationMount(scene) {
  const position = scene.satellites.position(25544);
  const enu = Cesium.Transforms.eastNorthUpToFixedFrame(position);
  const axis = (x, y, z) =>
    Cesium.Cartesian3.normalize(
      Cesium.Matrix4.multiplyByPointAsVector(
        enu,
        new Cesium.Cartesian3(x, y, z),
        new Cesium.Cartesian3(),
      ),
      new Cesium.Cartesian3(),
    );
  const down = (65 * Math.PI) / 180;
  const direction = axis(0, Math.cos(down), -Math.sin(down));
  const up = axis(0, Math.sin(down), Math.cos(down));
  return {
    position: Cesium.Cartesian3.add(
      position,
      Cesium.Cartesian3.multiplyByScalar(
        axis(0, 0, 1),
        20,
        new Cesium.Cartesian3(),
      ),
      new Cesium.Cartesian3(),
    ),
    direction,
    up,
    right: Cesium.Cartesian3.cross(direction, up, new Cesium.Cartesian3()),
    key: 'zarya',
    label: 'ZARYA',
    noradId: 25544,
    card: null,
    views: [
      { key: 'zarya', label: 'ZARYA', noradId: 25544, card: null },
      { key: 'cupola', label: 'CUPOLA', noradId: 25544, card: null },
    ],
  };
}
