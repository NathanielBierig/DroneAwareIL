import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LOW_ALTITUDE_CEILING_M,
  acceptRegionAircraft,
  createCivilRegionPolicy,
} from './regionFilter.js';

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
  assert.equal(acceptRegionAircraft(at(), { militaryFiltered: true }), true);
});

test('an aircraft exactly on the region edge is accepted', () => {
  assert.equal(
    acceptRegionAircraft(at({ latitude: 29.3, longitude: 33 }), { militaryFiltered: true }),
    true,
  );
});

test('an aircraft outside the region is rejected', () => {
  assert.equal(
    acceptRegionAircraft(at({ latitude: 40 }), { militaryFiltered: true }),
    false,
  );
});

test('missing or non-finite coordinates are rejected, never a crash', () => {
  for (const bad of [{ latitude: undefined }, { longitude: NaN }, { latitude: null }])
    assert.equal(acceptRegionAircraft(at(bad), { militaryFiltered: true }), false);
});

test('above the ceiling is rejected, at the ceiling is accepted', () => {
  assert.equal(
    acceptRegionAircraft(at({ baroAltitudeM: 3048.1 }), { militaryFiltered: true }),
    false,
  );
  assert.equal(
    acceptRegionAircraft(at({ baroAltitudeM: 3048 }), { militaryFiltered: true }),
    true,
  );
});

test('unknown altitude is rejected, not treated as ground level', () => {
  assert.equal(
    acceptRegionAircraft(at({ baroAltitudeM: null }), { militaryFiltered: true }),
    false,
  );
  assert.equal(
    acceptRegionAircraft(at({ baroAltitudeM: undefined }), { militaryFiltered: true }),
    false,
  );
});

test('ellipsoid altitude is used when baro altitude is absent', () => {
  assert.equal(
    acceptRegionAircraft(
      at({ baroAltitudeM: null, ellipsoidAltitudeM: 500 }),
      { militaryFiltered: true },
    ),
    true,
  );
});

test('an aircraft on the ground is accepted even without an altitude', () => {
  assert.equal(
    acceptRegionAircraft(at({ onGround: true, baroAltitudeM: null }), { militaryFiltered: true }),
    true,
  );
});

test('without the statement that military aircraft were taken out, every aircraft is hidden (fail closed)', () => {
  for (const militaryFiltered of [undefined, null, false, 'true', 1])
    for (const observation of [
      at(),
      at({ onGround: true }),
      at({ onGround: true, baroAltitudeM: null }),
    ])
      assert.equal(
        acceptRegionAircraft(observation, { militaryFiltered }),
        false,
        String(militaryFiltered),
      );
  assert.equal(acceptRegionAircraft(at()), false, 'nor with no options');
});

test('the policy refuses a snapshot without the statement, and each aircraft in it', () => {
  const { acceptSnapshot, acceptObservation } = createCivilRegionPolicy();
  for (const snapshot of [undefined, null, {}, { militaryFiltered: false }]) {
    assert.equal(acceptSnapshot(snapshot), false);
    assert.equal(acceptObservation(at(), snapshot), false);
  }
  const filtered = { militaryFiltered: true };
  assert.equal(acceptSnapshot(filtered), true);
  assert.equal(acceptObservation(at(), filtered), true);
  assert.equal(acceptObservation(at({ latitude: 40 }), filtered), false);
});
