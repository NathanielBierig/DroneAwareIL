import { createRendering as civilRendering } from '../layers/flights/rendering.js';
import { aircraftEmergency } from './aircraftEmergency.js';
// Source-to-voice provenance, status retention/clearing, contact-time contracts,
// and billboard, Cockpit and model tint regressions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openSkySnapshot } from '../sources/live/index.js';
import { FlightRecords } from '../layers/flights/records.js';
import { mapAnalystRecord as mapFlight } from './flights.js';
import { normalizeAdsbLolPointResponse } from './adsbLolFallback.js';

const NOW_MS = 1800000000000;

test('fallback status belongs to the first valid admitted aircraft row', () => {
  const valid = { hex: 'a1b2c3', lat: 30, lon: -97, squawk: '1200' };
  for (const status of [undefined, 'general', 'none']) {
    const payload = normalizeAdsbLolPointResponse({
      now: NOW_MS,
      ac: [
        { ...valid, lat: 100, emergency: 'general' },
        { ...valid, emergency: status },
        { ...valid, lat: null, emergency: 'general' },
        { ...valid, emergency: status === 'general' ? 'none' : 'general' },
      ],
    });
    const snapshot = openSkySnapshot(payload, { now: NOW_MS });
    assert.equal(snapshot.records.length, 1);
    assert.equal(snapshot.records[0].emergency, status);
    assert.equal(snapshot.records[0].latitude, 30);
  }
});

function civilStore() {
  return new FlightRecords({
    geoidHeight: () => 0,
    cachedGroundFloor: () => null,
    floorAltitudeM: (value) => value,
    approxDistanceKm: () => 0,
  });
}
const receiveContext = {
  viewerLatDeg: null,
  viewerLonDeg: null,
  trackedId: null,
  floorWarmPoints: [],
};

test('real civil fallback preserves ADS-B emergency and priority, then clears', () => {
  const store = civilStore();
  const aircraft = {
    hex: 'a1b2c3',
    flight: 'TEST1',
    lat: 30,
    lon: -97,
    alt_baro: 10000,
    gs: 150,
    track: 90,
    squawk: '1200',
    seen: 3,
    seen_pos: 1,
  };
  for (const [status, expectedKind, flagged] of [
    ['general', 'general', true],
    ['minfuel', 'minfuel', false],
    ['none', null, false],
  ]) {
    const payload = normalizeAdsbLolPointResponse({
      now: NOW_MS,
      ac: [{ ...aircraft, emergency: status }],
    });
    assert.equal(
      payload.states[0].length,
      18,
      'fallback vectors retain the OpenSky shape',
    );
    const [observation] = openSkySnapshot(payload, { now: NOW_MS }).records;
    const result = mapFlight(
      aircraft.hex,
      store.receive(observation, receiveContext).meta,
    );
    assert.equal(result.emergency, flagged);
    assert.equal(result.emergencyKind, expectedKind);
    assert.equal(result.emergencySource, expectedKind ? 'ads-b' : null);
    assert.equal(result.lastContactAtMs, NOW_MS - 3000);
  }
});

// OpenSky /states/all: [icao24, callsign, origin_country, time_position,
// last_contact, lon, lat, baro_alt, on_ground, velocity, true_track,
// vertical_rate, sensors, geo_alt, squawk, spi, position_source, category].
const OPENSKY = {
  time: NOW_MS / 1000,
  states: [
    [
      'a1b2c3',
      'SWA696  ',
      'United States',
      NOW_MS / 1000 - 6,
      NOW_MS / 1000 - 3,
      -97.67,
      30.19,
      3000,
      false,
      150,
      180,
      -5,
      null,
      3040,
      '7700',
      false,
      0,
      4,
    ],
  ],
};

function civilAnalystRecord() {
  const [row] = openSkySnapshot(OPENSKY, { now: NOW_MS }).records;
  const store = new FlightRecords({
    geoidHeight: () => 0,
    cachedGroundFloor: () => null,
    floorAltitudeM: (altitude) => altitude,
    approxDistanceKm: () => 0,
  });
  const { meta } = store.receive(row, {
    viewerLatDeg: null,
    viewerLonDeg: null,
    trackedId: null,
    floorWarmPoints: [],
  });
  return mapFlight(row.id, meta);
}

test('OpenSky 7700 names its squawk and contact time', () => {
  const civil = civilAnalystRecord();

  assert.equal(civil.emergency, true);
  assert.equal(civil.emergencyKind, 'general');
  assert.equal(civil.squawk, '7700');
  assert.equal(civil.emergencySource, 'squawk');
  assert.equal(
    civil.emergencyBroadcast,
    'broadcasting squawk 7700 (general emergency)',
  );
  assert.equal(civil.lastContactAtMs, NOW_MS - 3000, 'OpenSky last_contact');
});

test('fallback missing contact age retains known contact through the real converter', () => {
  const store = civilStore();
  const row = {
    hex: 'a1b2c3',
    lat: 30,
    lon: -97,
    squawk: '1200',
    emergency: 'general',
    seen: 3,
    seen_pos: 1,
  };
  const receive = (row) =>
    store.receive(
      openSkySnapshot(
        normalizeAdsbLolPointResponse({ now: NOW_MS, ac: [row] }),
        { now: NOW_MS },
      ).records[0],
      receiveContext,
    ).meta;
  const first = receive(row);
  const second = receive({ ...row, seen: undefined, seen_pos: undefined });
  assert.equal(second.lastContactEpochMs, first.lastContactEpochMs);
});

test('one omitted ADS-B status poll is retained; explicit none and changed squawk clear immediately', () => {
  const store = civilStore();
  const row = {
    hex: 'a1b2c3',
    lat: 30,
    lon: -97,
    squawk: '1200',
    emergency: 'general',
    seen: 3,
  };
  const receive = (row) =>
    store.receive(
      openSkySnapshot(
        normalizeAdsbLolPointResponse({ now: NOW_MS, ac: [row] }),
        { now: NOW_MS },
      ).records[0],
      receiveContext,
    ).meta;
  assert.equal(receive(row).emergency.kind, 'general');
  assert.equal(
    receive({ ...row, emergency: undefined }).emergency?.kind,
    'general',
  );
  assert.equal(receive({ ...row, emergency: undefined }).emergency, null);
  receive(row);
  assert.equal(receive({ ...row, emergency: 'none' }).emergency, null);
  receive(row);
  assert.equal(
    receive({ ...row, emergency: undefined, squawk: '2000' }).emergency,
    null,
  );
});

function renderHarness(factory) {
  const flightState = { records: { data: new Map() }, _trackedIcao: null };
  const rendering = factory({
    flightState,
    services: {
      militaryRegistry: { isMilitaryIcao: (id) => id === 'mil' },
      aircraftPresentation: {},
      camera: {},
      focus: {},
      recession: {},
    },
    parts: {},
  });
  return { flightState, rendering };
}

test('tint priorities cover normal, priority, emergency, tracking and Cockpit dots', () => {
  for (const factory of [civilRendering]) {
    const { flightState, rendering } = renderHarness(factory);
    const normal = rendering._fleetBillboardColor('civil', {});
    assert.equal(
      rendering._fleetBillboardColor('civil', {
        emergency: aircraftEmergency({ emergency: 'minfuel' }),
      }),
      normal,
    );
    const red = rendering._fleetBillboardColor('civil', {
      emergency: aircraftEmergency({ squawk: '7700' }),
    });
    assert.ok(red[0] > 0.9 && red[1] < 0.5);
    flightState.records.data.set('civil', {
      emergency: aircraftEmergency({ squawk: '7700' }),
    });
    assert.equal(rendering._modelColor('civil'), red);
    if (rendering._cockpitContactColor)
      assert.equal(rendering._cockpitContactColor('civil'), red);
    // Tracking never recolours: a tracked emergency stays red.
    flightState._trackedIcao = 'civil';
    assert.equal(rendering._modelColor('civil'), red);
    flightState._trackedIcao = null;
    flightState.records.data.set('civil', { emergency: null });
    // An ordinary model draws its mesh's own colours, whatever the billboard's.
    assert.deepEqual([...rendering._modelColor('civil')], [1, 1, 1, 1]);
    flightState._trackedIcao = 'civil';
    assert.deepEqual([...rendering._modelColor('civil')], [1, 1, 1, 1]);
    flightState._trackedIcao = null;
  }
});
