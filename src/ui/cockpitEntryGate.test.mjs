// src/ui/cockpitEntryGate.test.mjs — first person needs only the layer of
// the aircraft it rides: other feeds may be off before or during a session,
// turning the ridden layer off ends it, and the entry gate and state say so.
// Over happy-dom.
import '../testSupport/registerDom.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import { createPinia } from 'pinia';
import { createApp, defineComponent, h, nextTick } from 'vue';
import { withEntityRecord } from '../data/entityRecords.js';
import {
  bindFakeCesiumCamera,
  followEntity,
} from '../testSupport/fakeCameraPort.mjs';
import { fakeScenePorts } from '../testSupport/fakeCesiumScene.mjs';
import { CockpitCoordinator } from './cockpitCoordinator.js';
import { useCockpitStore } from './stores/cockpit.js';
import { useHudStore } from './stores/hud.js';
import ContextView from './views/ContextView.vue';
import IntelHudView from './views/IntelHudView.vue';

const CIVIL = Object.freeze({
  icao24: 'abc123',
  callsign: 'UAL123',
  track: 92,
  latitude: 30,
  longitude: -97,
});
function fixture(
  t,
  {
    enabled = [],
    tracked = null,
    subjects = [],
  } = {},
) {
  document.body.replaceChildren();
  const host = document.body.appendChild(document.createElement('div'));
  const pinia = createPinia();
  const app = createApp(
    defineComponent(() => () => [h(ContextView), h(IntelHudView)]),
  ).use(pinia);
  app.mount(host);
  const store = useCockpitStore(pinia);
  const layers = new Set(enabled);
  const dataManager = {
    isEnabled: (layerId) => layers.has(layerId),
  };
  // A layer that is off has no tracked aircraft, as the flight layers clear
  // tracking on disable.
  const trackedFrom = (layerId) => () =>
    tracked?.layerId === layerId && dataManager.isEnabled(layerId)
      ? tracked.info
      : null;
  const entityFor = (subject) =>
    withEntityRecord(
      { position: { getValue: () => null }, show: true },
      {
        trackedId: subject ? `${subject.layerId}:${subject.info.icao24}` : '',
      },
    );
  const entities = new Set();
  const entity = entityFor(tracked);
  entities.add(entity);
  const listeners = () => ({ addEventListener: () => () => {} });
  const viewer = {
    clock: { currentTime: null },
    camera: { cancelFlight() {}, frustum: { fov: 1, aspectRatio: 1 } },
    entities: { contains: (candidate) => entities.has(candidate) },
    scene: {
      preUpdate: listeners(),
      screenSpaceCameraController: { enableInputs: true },
    },
    trackedEntityChanged: listeners(),
  };
  // The Cockpit reads frames, the camera and what it follows through ports.
  bindFakeCesiumCamera(viewer, fakeScenePorts(viewer));
  if (tracked) followEntity(viewer, entity);
  const coordinator = new CockpitCoordinator({
    viewer,
    services: {
      flightsLayer: { getTrackedInfo: trackedFrom('flights') },
      isTr3b: () => false,
      holdContinuousRender() {},
      releaseContinuousRender() {},
      cockpitSubjects: subjects,
    },
    elements: {},
    operations: {
      publishCockpit: { presence: (view) => store.publishPresence(view) },
      _stampNavigation() {},
      getAircraftTrackingTarget: () =>
        tracked ? { layerId: tracked.layerId, id: tracked.info.icao24 } : null,
    },
    readDataManager: () => dataManager,
    readActiveStyle: () => 'normal',
    readUtilityDisclosureOpen: () => false,
    enterPanels() {},
    exitPanels() {},
  });
  const cockpit = coordinator.cockpitView;
  // The HUD, briefing and signals have their own tests.
  Object.assign(cockpit, {
    updateHud() {},
    setVisionMode() {},
    showBriefPage() {},
    startBriefRotation() {},
    stopBriefRotation() {},
    pushCockpitSignal() {},
    scheduleContextLayout() {},
    clearPredictiveRoute() {},
  });
  t.after(() => {
    coordinator.stop();
    app.unmount();
    document.body.classList.remove(
      'cockpit-mode',
      'cockpit-subject',
    );
  });
  /** Turn a layer off, as the data manager reports it to the shell. */
  const disable = (layerId) => {
    layers.delete(layerId);
    coordinator.endWithoutLayer();
  };
  const $ = (selector) => document.querySelector(selector);
  return {
    $,
    coordinator,
    cockpit,
    store,
    layers,
    disable,
    pinia,
  };
}

test('an aircraft enters with Live Flights alone', (t) => {
  const { coordinator, cockpit } = fixture(t, {
    enabled: ['flights'],
    tracked: { layerId: 'flights', info: CIVIL },
  });
  const state = coordinator.getCockpitState();
  assert.equal(state.entryAllowed, true);
  assert.equal(state.entryBlockedReason, null);
  assert.equal(cockpit.enter(), true);
  assert.equal(cockpit.subjectKind, 'aircraft');
});

test('with no aircraft layer on, entry is refused for that reason', (t) => {
  const { coordinator, cockpit } = fixture(t);
  const state = coordinator.getCockpitState();
  assert.equal(state.entryBlockedReason, 'subject-layer-off');
  const voice = coordinator.controlCockpit('enter');
  assert.equal(voice.ok, false);
  assert.match(voice.error, /No aircraft layer is on/);
  assert.equal(voice.state.entryBlockedReason, 'subject-layer-off');
  assert.equal(cockpit.active, false);
});

test('with an aircraft layer on but nothing tracked, the reason is the missing aircraft', (t) => {
  const { coordinator } = fixture(t, { enabled: ['flights'] });
  assert.equal(
    coordinator.getCockpitState().entryBlockedReason,
    'no-tracked-aircraft',
  );
});

test('control enters when the ridden layer is on', (t) => {
  const { coordinator, cockpit } = fixture(t, {
    enabled: ['flights'],
    tracked: { layerId: 'flights', info: CIVIL },
  });
  const result = coordinator.controlCockpit('enter');
  assert.equal(result.ok, true, result.error);
  assert.equal(cockpit.active, true);
});

test('other layers may be turned off during a session; the ridden layer ends it', (t) => {
  const { cockpit, disable } = fixture(t, {
    enabled: ['flights', 'wind', 'gnss-integrity'],
    tracked: { layerId: 'flights', info: CIVIL },
  });
  assert.equal(cockpit.enter(), true);
  disable('wind');
  disable('gnss-integrity');
  assert.equal(cockpit.active, true, 'other feeds are free to go off');
  disable('flights');
  assert.equal(cockpit.active, false, 'the ridden layer going off ends it');
});

test('the readout offers the same entry, labelled by kind, and enters on click', async (t) => {
  const { $, cockpit, pinia } = fixture(t, {
    enabled: ['flights'],
    tracked: { layerId: 'flights', info: CIVIL },
  });
  useHudStore(pinia);
  const readoutEntry = $('#cockpit-entry-readout');
  assert.equal(readoutEntry.hidden, true, 'hidden until entry is available');
  cockpit.syncEntry();
  await nextTick();
  assert.equal(readoutEntry.hidden, false);
  assert.match(readoutEntry.textContent, /flight/);
  assert.match(readoutEntry.textContent, /COCKPIT/);
  assert.equal(
    $('#cockpit-entry').hidden,
    false,
    'the map entry follows the same presence',
  );
  readoutEntry.click();
  await nextTick();
  assert.equal(cockpit.active, true);
  assert.equal(readoutEntry.hidden, true, 'inside, there is nothing to enter');
});

/** An application provider whose subject sits on `example-layer`. */
function exampleSubject() {
  const released = [];
  return {
    released,
    provider: {
      kind: 'example-kind',
      layerId: 'example-layer',
      entryFace: { icon: 'commute', label: 'RIDE' },
      labels: { view: 'Example view', exit: 'Exit example', exitText: 'EXIT' },
      candidate: () => ({ id: 'a1', name: 'Example 12' }),
      hold: () => true,
      read: () => ({
        id: 'a1',
        name: 'Example 12',
        latitude: 30,
        longitude: -97,
        heightM: 200,
        headingDeg: 90,
        eye: { upM: 2 },
      }),
      hud: () => ({ title: 'Example 12' }),
      release: (id, { restore }) => released.push([id, restore]),
    },
  };
}

test("a provider's subject needs only its own layer", async (t) => {
  const { provider } = exampleSubject();
  const off = fixture(t, { subjects: [provider] });
  off.cockpit.syncEntry();
  await nextTick();
  assert.equal(off.$('#cockpit-entry').hidden, true, 'its layer is off');
  assert.equal(off.cockpit.enter(), false);
  const on = fixture(t, {
    enabled: ['example-layer'],
    subjects: [provider],
  });
  on.cockpit.syncEntry();
  await nextTick();
  assert.equal(on.$('#cockpit-entry').hidden, false);
  assert.match(on.$('#cockpit-entry').textContent, /RIDE/);
  assert.match(on.$('#cockpit-entry-readout').textContent, /commute/);
});

test("a provider's view reports its subject, refuses voice entry and ends with its layer", async (t) => {
  const { provider, released } = exampleSubject();
  const { cockpit, coordinator, disable } = fixture(t, {
    enabled: ['example-layer', 'flights'],
    subjects: [provider],
  });
  cockpit.syncEntry();
  assert.equal(cockpit.enter(), true);
  const state = coordinator.getCockpitState();
  assert.equal(state.active, true);
  assert.deepEqual(state.subject, {
    kind: 'example-kind',
    id: 'a1',
    layerId: 'example-layer',
    callsign: null,
    name: 'Example 12',
  });
  assert.equal(coordinator.controlCockpit('enter').ok, false);
  assert.match(coordinator._cockpitEntryRefusal(), /another first-person view/);
  disable('flights');
  assert.equal(cockpit.active, true, 'another layer is free to go off');
  disable('example-layer');
  assert.equal(cockpit.active, false, 'its own layer going off ends it');
  assert.deepEqual(released, [['a1', false]]);
});

test("a provider's guards: a throwing candidate, gate or release, and a gate that is not true", async (t) => {
  const warned = [];
  t.mock.method(console, 'warn', (message) => warned.push(String(message)));
  const entered = (provider) => {
    const { cockpit } = fixture(t, {
      enabled: ['example-layer'],
      subjects: [provider],
    });
    cockpit.syncEntry();
    return { cockpit, entered: cockpit.enter() };
  };
  const { provider: base } = exampleSubject();
  // A candidate() that throws offers nothing.
  const noCandidate = entered({
    ...base,
    candidate: () => {
      throw new Error('candidate failed');
    },
  });
  assert.equal(noCandidate.entered, false);
  assert.equal(noCandidate.cockpit.resolveEntry(), null);
  // An isEntryAllowed() that throws, or answers anything but true, shuts
  // the gate.
  for (const isEntryAllowed of [
    () => {
      throw new Error('gate failed');
    },
    () => 1,
    () => 'yes',
    () => ({}),
  ]) {
    const gated = entered({ ...base, isEntryAllowed });
    assert.equal(gated.entered, false, String(isEntryAllowed));
    assert.equal(gated.cockpit.active, false);
  }
  // A release() that throws still ends the view.
  const { provider } = exampleSubject();
  const releasing = entered({
    ...provider,
    release: () => {
      throw new Error('release failed');
    },
  });
  assert.equal(releasing.entered, true);
  assert.equal(releasing.cockpit.exit(), true);
  assert.equal(releasing.cockpit.active, false);
  assert.equal(document.body.classList.contains('cockpit-subject'), false);
  for (const method of ['candidate', 'isEntryAllowed', 'release'])
    assert.ok(
      warned.some((line) => line.includes(`${method}() failed`)),
      method,
    );
});

test('a malformed provider is left out and the built-in kinds are unchanged', async (t) => {
  t.mock.method(console, 'warn', () => {});
  const { cockpit } = fixture(t, {
    enabled: ['flights'],
    tracked: { layerId: 'flights', info: CIVIL },
    subjects: [{ kind: 'aircraft', layerId: 'flights' }],
  });
  assert.deepEqual(cockpit.subjectProviders, []);
  cockpit.syncEntry();
  assert.equal(cockpit.enter(), true);
  assert.equal(cockpit.subjectKind, 'aircraft');
});
