import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LOW_ALTITUDE_CEILING_M,
  acceptRegionAircraft,
} from './regionFilter.js';

const civil = () => false;
const ready = () => true;
const mil = () => true;
const at = (over = {}) => ({
  id: 'abc123',
  latitude: 32,
  longitude: 35,
  baroAltitudeM: 1000,
  onGround: false,
  ...over,
});

test('the ceiling is 10,000 ft in metres', () => {
  assert.equal(LOW_ALTITUDE_CEILING_M, 3048);
});

test('a low civil aircraft inside the region is accepted', () => {
  assert.equal(acceptRegionAircraft(at(), { isMilitary: civil, isMilitaryReady: ready }), true);
});

test('an aircraft exactly on the region edge is accepted', () => {
  assert.equal(
    acceptRegionAircraft(at({ latitude: 29.3, longitude: 33 }), { isMilitary: civil, isMilitaryReady: ready }),
    true,
  );
});

test('an aircraft outside the region is rejected', () => {
  assert.equal(
    acceptRegionAircraft(at({ latitude: 40 }), { isMilitary: civil, isMilitaryReady: ready }),
    false,
  );
});

test('missing or non-finite coordinates are rejected, never a crash', () => {
  for (const bad of [{ latitude: undefined }, { longitude: NaN }, { latitude: null }])
    assert.equal(acceptRegionAircraft(at(bad), { isMilitary: civil, isMilitaryReady: ready }), false);
});

test('above the ceiling is rejected, at the ceiling is accepted', () => {
  assert.equal(
    acceptRegionAircraft(at({ baroAltitudeM: 3048.1 }), { isMilitary: civil, isMilitaryReady: ready }),
    false,
  );
  assert.equal(
    acceptRegionAircraft(at({ baroAltitudeM: 3048 }), { isMilitary: civil, isMilitaryReady: ready }),
    true,
  );
});

test('unknown altitude is rejected, not treated as ground level', () => {
  assert.equal(
    acceptRegionAircraft(at({ baroAltitudeM: null }), { isMilitary: civil, isMilitaryReady: ready }),
    false,
  );
  assert.equal(
    acceptRegionAircraft(at({ baroAltitudeM: undefined }), { isMilitary: civil, isMilitaryReady: ready }),
    false,
  );
});

test('ellipsoid altitude is used when baro altitude is absent', () => {
  assert.equal(
    acceptRegionAircraft(
      at({ baroAltitudeM: null, ellipsoidAltitudeM: 500 }),
      { isMilitary: civil, isMilitaryReady: ready },
    ),
    true,
  );
});

test('an aircraft on the ground is accepted even without an altitude', () => {
  assert.equal(
    acceptRegionAircraft(at({ onGround: true, baroAltitudeM: null }), {
      isMilitary: civil, isMilitaryReady: ready,
    }),
    true,
  );
});

test('a military aircraft is rejected whatever its position and altitude', () => {
  assert.equal(acceptRegionAircraft(at(), { isMilitary: mil, isMilitaryReady: ready }), false);
  assert.equal(
    acceptRegionAircraft(at({ onGround: true }), { isMilitary: mil, isMilitaryReady: ready }),
    false,
  );
});

test('the military test receives the ICAO address', () => {
  const seen = [];
  acceptRegionAircraft(at({ id: 'XYZ789' }), {
    isMilitary: (id) => (seen.push(id), false),
    isMilitaryReady: ready,
  });
  assert.deepEqual(seen, ['XYZ789']);
});

test('a missing military predicate rejects rather than assuming civil', () => {
  assert.throws(() => acceptRegionAircraft(at(), {}), TypeError);
});

test('until the military classification is ready, every aircraft is hidden (fail closed)', () => {
  const notReady = () => false;
  assert.equal(
    acceptRegionAircraft(at(), { isMilitary: civil, isMilitaryReady: notReady }),
    false,
  );
  assert.equal(
    acceptRegionAircraft(at({ onGround: true }), { isMilitary: civil, isMilitaryReady: notReady }),
    false,
  );
});

test('the readiness check is required, so it cannot be forgotten', () => {
  assert.throws(() => acceptRegionAircraft(at(), { isMilitary: civil }), TypeError);
});

test('a ready classifier that says military still hides the aircraft', () => {
  assert.equal(
    acceptRegionAircraft(at(), { isMilitary: mil, isMilitaryReady: ready }),
    false,
  );
});
