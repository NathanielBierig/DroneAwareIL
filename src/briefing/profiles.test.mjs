import assert from 'node:assert/strict';
import test from 'node:test';
import {
  AIRCRAFT_PROFILES,
  DEFAULT_AIRCRAFT_ID,
  profileById,
} from './profiles.js';

test('there are five civil classes, in a fixed order', () => {
  assert.deepEqual(
    AIRCRAFT_PROFILES.map((p) => p.id),
    ['fpv', 'small-quad', 'large-multirotor', 'small-fixed-wing', 'large-uav'],
  );
});

test('each class has a name, and caution limits sit below no-go limits', () => {
  for (const p of AIRCRAFT_PROFILES) {
    assert.ok(p.name.length > 0, p.id);
    assert.ok(p.windCautionKt < p.windNoGoKt, `${p.id} wind`);
    assert.ok(p.gustCautionKt < p.gustNoGoKt, `${p.id} gust`);
    assert.ok(p.gustCautionKt >= p.windCautionKt, `${p.id} gust >= wind`);
  }
});

test('the limits match the approved table', () => {
  const row = (id) => {
    const p = profileById(id);
    return [p.windCautionKt, p.windNoGoKt, p.gustCautionKt, p.gustNoGoKt];
  };
  assert.deepEqual(row('fpv'), [12, 18, 15, 20]);
  assert.deepEqual(row('small-quad'), [14, 20, 17, 23]);
  assert.deepEqual(row('large-multirotor'), [14, 22, 17, 23]);
  assert.deepEqual(row('small-fixed-wing'), [15, 22, 18, 24]);
  assert.deepEqual(row('large-uav'), [14, 21, 17, 24]);
});

test('FPV can fly without GNSS so high interference is only CAUTION; the others are NO-GO', () => {
  assert.equal(profileById('fpv').gnssHigh, 'caution');
  for (const id of ['small-quad', 'large-multirotor', 'small-fixed-wing', 'large-uav'])
    assert.equal(profileById(id).gnssHigh, 'no-go', id);
});

test('every class explains its GNSS rule in plain words', () => {
  for (const p of AIRCRAFT_PROFILES) assert.match(p.gnssNote, /GNSS/, p.id);
});

test('an unknown or missing id is null, never a throw', () => {
  assert.equal(profileById('mystery'), null);
  assert.equal(profileById(undefined), null);
  assert.equal(profileById(null), null);
  assert.equal(profileById('__proto__'), null);
});

test('the default class exists', () => {
  assert.equal(DEFAULT_AIRCRAFT_ID, 'small-quad');
  assert.ok(profileById(DEFAULT_AIRCRAFT_ID));
});

test('the data cannot be changed at run time', () => {
  assert.throws(() => {
    'use strict';
    AIRCRAFT_PROFILES.push({});
  }, TypeError);
  assert.throws(() => {
    'use strict';
    AIRCRAFT_PROFILES[0].windNoGoKt = 99;
  }, TypeError);
});

test('each class has its own planned altitudes, wide apart, with a default among them', () => {
  for (const p of AIRCRAFT_PROFILES) {
    assert.ok(Array.isArray(p.altitudesM) && p.altitudesM.length >= 3, p.id);
    assert.ok(p.altitudesM.includes(p.defaultAltitudeM), p.id);
    for (let i = 1; i < p.altitudesM.length; i += 1)
      assert.ok(p.altitudesM[i] >= p.altitudesM[i - 1] * 1.5, `${p.id} spacing`);
    // The wind data reaches about 3,140 m above ground; no choice goes past it.
    assert.ok(Math.max(...p.altitudesM) <= 3000, p.id);
  }
});

test('large fixed-wing and UAV classes can plan far above 180 m, small ones cannot', () => {
  assert.ok(Math.max(...profileById('large-uav').altitudesM) >= 2000);
  assert.ok(Math.max(...profileById('small-fixed-wing').altitudesM) >= 600);
  assert.ok(Math.max(...profileById('fpv').altitudesM) <= 180);
});
